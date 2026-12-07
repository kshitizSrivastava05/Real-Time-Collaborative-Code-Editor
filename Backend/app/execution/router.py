from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import re
import tempfile
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, ValidationError

from app.rooms import controller
from app.utils.db import LocalSession
from app.utils.helpers import get_user_and_token_data

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Code Execution"])

MAX_CODE_LENGTH = 50_000
MAX_INPUT_LENGTH = 8_000
MAX_OUTPUT_BYTES_PER_STREAM = 40_000
MAX_REPLAY_MESSAGES = 250
AUTH_TIMEOUT_SECONDS = 10
MAX_TOTAL_EXECUTIONS = 6


def get_execution_workspace() -> Path:
    if os.name == "nt":
        local_app_data = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
        workspace = local_app_data / "co-lab-docker-workspace"
    else:
        workspace = Path(tempfile.gettempdir()) / "co-lab-docker-workspace"
    workspace.mkdir(parents=True, exist_ok=True)
    return workspace.resolve()


EXECUTION_WORKSPACE = get_execution_workspace()
logger.info("Docker execution workspace: %s", EXECUTION_WORKSPACE)

LANGUAGE_CONFIG = {
    "python": {"image": "python:3.12-slim", "extension": ".py"},
    "java": {"image": "eclipse-temurin:21-jdk", "extension": ".java"},
    "cpp": {"image": "gcc:14", "extension": ".cpp"},
    "c": {"image": "gcc:14", "extension": ".c"},
}
SAFE_FILENAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_.-]{0,79}$")
JAVA_CLASS_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_execution_slots = asyncio.Semaphore(MAX_TOTAL_EXECUTIONS)
_manager_lock = asyncio.Lock()


class ExecuteRequest(BaseModel):
    language: Literal["python", "java", "cpp", "c"]
    filename: str = Field(min_length=1, max_length=80)
    code: str = Field(min_length=1, max_length=MAX_CODE_LENGTH)


def validate_filename(language: str, filename: str) -> str:
    if language not in LANGUAGE_CONFIG or not SAFE_FILENAME.fullmatch(filename):
        raise ValueError("Invalid language or source filename.")
    expected = LANGUAGE_CONFIG[language]["extension"]
    if Path(filename).suffix.lower() != expected:
        raise ValueError(f"{language} files must use the {expected} extension.")
    if language == "java" and not JAVA_CLASS_NAME.fullmatch(Path(filename).stem):
        raise ValueError("Java filename must match the public class name.")
    return filename


def authenticate_access_token(token: str) -> tuple[int, float]:
    db = LocalSession()
    try:
        user, claims = get_user_and_token_data(token, db)
        return int(user.id), float(claims["exp"])
    finally:
        db.close()


def build_docker_command(language: str, filename: str, workspace_directory: str,
                         run_directory_name: str, container_name: str) -> list[str]:
    image = LANGUAGE_CONFIG[language]["image"]
    source_path = f"/workspace/{run_directory_name}/{filename}"
    memory_limit = "512m" if language == "java" else "256m"
    command = [
        "docker", "run", "--rm", "-i", "--name", container_name,
        "--network=none", f"--memory={memory_limit}", f"--memory-swap={memory_limit}",
        "--cpus=0.75", "--pids-limit=64", "--ulimit=nofile=64:64", "--read-only",
        "--cap-drop=ALL", "--security-opt=no-new-privileges:true", "--user=65534:65534",
        "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=128m,mode=1777",
        "--mount", f"type=bind,source={workspace_directory},target=/workspace,readonly",
        "--workdir", "/tmp", "--env", "HOME=/tmp", "--env", "PYTHONDONTWRITEBYTECODE=1",
        "--env", "PYTHONUNBUFFERED=1", "--env", "LANG=C.UTF-8", "--entrypoint", "sh", image, "-lc",
    ]
    if language == "python":
        run_command = f"exec python -I -u {source_path}"
    elif language == "java":
        class_name = Path(filename).stem
        run_command = f"javac -encoding UTF-8 -d /tmp {source_path} && exec java -Dfile.encoding=UTF-8 -cp /tmp {class_name}"
    elif language == "cpp":
        run_command = f"g++ -std=c++20 -O2 -pipe -Wall -Wextra -o /tmp/co_lab_program {source_path} && exec stdbuf -o0 -e0 /tmp/co_lab_program"
    else:
        run_command = f"gcc -std=c17 -O2 -pipe -Wall -Wextra -o /tmp/co_lab_program {source_path} && exec stdbuf -o0 -e0 /tmp/co_lab_program"
    command.append(run_command)
    return command


async def stop_container(container_name: str) -> None:
    try:
        killer = await asyncio.create_subprocess_exec(
            "docker", "kill", container_name,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
        )
        await asyncio.wait_for(killer.wait(), timeout=5)
    except (OSError, asyncio.TimeoutError):
        pass


async def write_source_file(temp_dir: str, filename: str, source: str) -> None:
    source_path = Path(temp_dir) / filename
    source_path.write_text(source, encoding="utf-8")
    try:
        os.chmod(temp_dir, 0o755)
        os.chmod(source_path, 0o644)
    except OSError:
        pass


@dataclass
class RoomExecution:
    room_id: str
    run_id: str
    payload: ExecuteRequest
    source_hash: str
    subscribers: dict[WebSocket, int] = field(default_factory=dict)
    history: deque[dict[str, Any]] = field(default_factory=lambda: deque(maxlen=MAX_REPLAY_MESSAGES))
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    stdin_lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    stop_event: asyncio.Event = field(default_factory=asyncio.Event)
    process: asyncio.subprocess.Process | None = None
    container_name: str = ""
    status: str = "starting"
    task: asyncio.Task | None = None
    started_at: float = field(default_factory=time.perf_counter)
    output_bytes: dict[str, int] = field(default_factory=lambda: {"stdout": 0, "stderr": 0})
    output_limit_notices: set[str] = field(default_factory=set)


_sessions: dict[str, RoomExecution] = {}


async def send_to_socket(websocket: WebSocket, message: dict[str, Any]) -> bool:
    try:
        await websocket.send_json(message)
        return True
    except Exception:
        return False


async def broadcast(session: RoomExecution, message: dict[str, Any], *, remember: bool = True) -> None:
    if remember:
        session.history.append(message)
    async with session.send_lock:
        sockets = list(session.subscribers)
        if sockets:
            results = await asyncio.gather(*(send_to_socket(ws, message) for ws in sockets))
            for ws, ok in zip(sockets, results):
                if not ok:
                    session.subscribers.pop(ws, None)


async def run_room_process(session: RoomExecution) -> None:
    slot_acquired = False
    process = None
    try:
        await asyncio.wait_for(_execution_slots.acquire(), timeout=2)
        slot_acquired = True
        with tempfile.TemporaryDirectory(prefix="run-", dir=str(EXECUTION_WORKSPACE)) as temp_dir:
            await write_source_file(temp_dir, session.payload.filename, session.payload.code)
            session.container_name = f"colab-run-{uuid.uuid4().hex[:12]}"
            command = build_docker_command(
                session.payload.language, session.payload.filename, str(EXECUTION_WORKSPACE),
                Path(temp_dir).name, session.container_name,
            )
            try:
                process = await asyncio.create_subprocess_exec(
                    *command, stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
                )
            except FileNotFoundError:
                await broadcast(session, {"type": "error", "message": "Docker CLI was not found. Install Docker Desktop and make sure it is running."})
                session.status = "error"
                return
            except OSError:
                await broadcast(session, {"type": "error", "message": "Could not start Docker. Check that Docker Desktop is running and accessible."})
                session.status = "error"
                return

            session.process = process
            session.status = "running"
            await broadcast(session, {"type": "started", "run_id": session.run_id, "message": "Program started."})

            async def stream(reader: asyncio.StreamReader, stream_name: str) -> None:
                while True:
                    chunk = await reader.read(2048)
                    if not chunk:
                        break
                    remaining = MAX_OUTPUT_BYTES_PER_STREAM - session.output_bytes[stream_name]
                    if remaining > 0:
                        visible = chunk[:remaining]
                        session.output_bytes[stream_name] += len(visible)
                        await broadcast(session, {"type": "output", "run_id": session.run_id,
                                                  "stream": stream_name,
                                                  "data": visible.decode("utf-8", errors="replace")})
                    if len(chunk) > remaining and stream_name not in session.output_limit_notices:
                        session.output_limit_notices.add(stream_name)
                        await broadcast(session, {"type": "output", "run_id": session.run_id,
                                                  "stream": stream_name,
                                                  "data": "\n[Output limit reached; further output was discarded.]\n"})

            stdout_task = asyncio.create_task(stream(process.stdout, "stdout"))
            stderr_task = asyncio.create_task(stream(process.stderr, "stderr"))
            wait_task = asyncio.create_task(process.wait())
            stop_task = asyncio.create_task(session.stop_event.wait())
            done, _ = await asyncio.wait({wait_task, stop_task}, return_when=asyncio.FIRST_COMPLETED)
            stopped = stop_task in done and session.stop_event.is_set() and not wait_task.done()
            if stopped:
                await stop_container(session.container_name)
                try:
                    await asyncio.wait_for(wait_task, timeout=5)
                except asyncio.TimeoutError:
                    process.kill()
                    await process.wait()
            else:
                await wait_task
            await asyncio.gather(stdout_task, stderr_task, return_exceptions=True)
            elapsed = int((time.perf_counter() - session.started_at) * 1000)
            if stopped:
                session.status = "stopped"
                await broadcast(session, {"type": "stopped", "run_id": session.run_id, "message": "Execution stopped."})
            else:
                session.status = "finished" if process.returncode == 0 else "error"
                await broadcast(session, {"type": "exit", "run_id": session.run_id,
                                          "exit_code": process.returncode if process.returncode is not None else 1,
                                          "execution_time_ms": elapsed})
    except asyncio.TimeoutError:
        session.status = "error"
        await broadcast(session, {"type": "error", "message": "The execution service is busy. Please try again shortly."})
    except asyncio.CancelledError:
        session.status = "stopped"
        if session.container_name:
            await stop_container(session.container_name)
        raise
    except Exception:
        logger.exception("Room execution failed for room %s", session.room_id)
        session.status = "error"
        await broadcast(session, {"type": "error", "message": "Unexpected execution service error. Check backend logs."})
    finally:
        if process is not None and process.returncode is None:
            if session.container_name:
                await stop_container(session.container_name)
            try:
                await asyncio.wait_for(process.wait(), timeout=5)
            except asyncio.TimeoutError:
                process.kill()
                await process.wait()
        if slot_acquired:
            _execution_slots.release()
        async with _manager_lock:
            if _sessions.get(session.room_id) is session:
                # Keep completed sessions briefly only while subscribers are attached;
                # the final disconnect removes the room entry.
                if not session.subscribers:
                    _sessions.pop(session.room_id, None)


async def attach_to_session(session: RoomExecution, websocket: WebSocket, user_id: int) -> None:
    async with _manager_lock:
        session.subscribers[websocket] = user_id
    await send_to_socket(websocket, {
        "type": "attached", "run_id": session.run_id, "status": session.status,
        "source_hash": session.source_hash,
    })
    for message in list(session.history):
        await send_to_socket(websocket, message)


async def detach_from_session(session: RoomExecution, websocket: WebSocket) -> None:
    should_stop = False
    async with _manager_lock:
        session.subscribers.pop(websocket, None)
        if _sessions.get(session.room_id) is session and not session.subscribers:
            if session.status in {"starting", "running"}:
                should_stop = True
            _sessions.pop(session.room_id, None)
    if should_stop:
        session.stop_event.set()


@router.websocket("/execute/ws")
async def execute_interactive(websocket: WebSocket) -> None:
    await websocket.accept()
    session: RoomExecution | None = None
    user_id: int | None = None
    room_id: str | None = None
    token_expiry: float | None = None
    try:
        try:
            first = await asyncio.wait_for(websocket.receive_json(), timeout=AUTH_TIMEOUT_SECONDS)
        except asyncio.TimeoutError:
            await send_to_socket(websocket, {"type": "error", "message": "Authentication timed out. Please reconnect."})
            await websocket.close(code=1008, reason="Authentication timeout")
            return
        if not isinstance(first, dict) or first.get("type") != "run":
            await send_to_socket(websocket, {"type": "error", "message": "The first message must start or join a room execution."})
            await websocket.close(code=1008, reason="Invalid execution request")
            return
        token = first.get("token")
        room_id = first.get("room_id")
        if not isinstance(token, str) or not token.strip() or len(token) > 4096:
            await send_to_socket(websocket, {"type": "error", "message": "A valid sign-in token is required."})
            await websocket.close(code=1008, reason="Authentication required")
            return
        if not isinstance(room_id, str) or not room_id.strip() or len(room_id) > 128:
            await send_to_socket(websocket, {"type": "error", "message": "A valid room ID is required."})
            await websocket.close(code=1008, reason="Room required")
            return
        try:
            user_id, token_expiry = await asyncio.to_thread(authenticate_access_token, token.strip())
        except HTTPException as exc:
            await send_to_socket(websocket, {"type": "error", "message": exc.detail if isinstance(exc.detail, str) else "Authentication failed."})
            await websocket.close(code=1008, reason="Authentication failed")
            return
        except Exception:
            logger.exception("Execution authentication failed")
            await send_to_socket(websocket, {"type": "error", "message": "Could not verify your account. Please try again."})
            await websocket.close(code=1011, reason="Authentication service unavailable")
            return
        if not controller.is_room_member(room_id, user_id):
            await send_to_socket(websocket, {"type": "error", "message": "You are not a member of this room."})
            await websocket.close(code=1008, reason="Room membership required")
            return

        try:
            payload = ExecuteRequest.model_validate({"language": first.get("language"),
                                                     "filename": first.get("filename"),
                                                     "code": first.get("code")})
            validate_filename(payload.language, payload.filename)
        except (ValidationError, ValueError) as exc:
            detail = exc.errors() if isinstance(exc, ValidationError) else str(exc)
            await send_to_socket(websocket, {"type": "error", "message": f"Invalid execution request: {detail}"})
            await websocket.close(code=1008, reason="Invalid execution request")
            return

        source_hash = hashlib.sha256(f"{payload.language}\0{payload.filename}\0{payload.code}".encode()).hexdigest()
        async with _manager_lock:
            session = _sessions.get(room_id)
            if session and session.status in {"starting", "running"}:
                is_new = False
            else:
                session = RoomExecution(room_id=room_id, run_id=uuid.uuid4().hex,
                                        payload=payload, source_hash=source_hash)
                _sessions[room_id] = session
                session.task = asyncio.create_task(run_room_process(session))
                is_new = True
            session.subscribers[websocket] = user_id
        await send_to_socket(websocket, {
            "type": "attached", "run_id": session.run_id, "status": session.status,
            "source_hash": session.source_hash,
            "message": "Execution started." if is_new else "Joined the room's active execution. The first Run request determines the code snapshot.",
        })
        if not is_new:
            for item in list(session.history):
                await send_to_socket(websocket, item)

        while True:
            remaining = token_expiry - time.time()
            if remaining <= 0:
                await send_to_socket(websocket, {"type": "error", "message": "Your login session has expired. Please sign in again."})
                await websocket.close(code=1008, reason="Access token expired")
                return
            try:
                message = await asyncio.wait_for(websocket.receive_json(), timeout=remaining)
            except asyncio.TimeoutError:
                await websocket.close(code=1008, reason="Access token expired")
                return
            if not isinstance(message, dict):
                await send_to_socket(websocket, {"type": "error", "message": "Invalid terminal message."})
                continue
            # Re-check membership for every privileged/shared operation.
            if not controller.is_room_member(room_id, user_id):
                await send_to_socket(websocket, {"type": "error", "message": "You are no longer a member of this room."})
                await websocket.close(code=1008, reason="Room membership revoked")
                return
            kind = message.get("type")
            if kind == "stdin":
                data = message.get("data", "")
                if not isinstance(data, str) or len(data) > MAX_INPUT_LENGTH:
                    await send_to_socket(websocket, {"type": "error", "message": "Terminal input must be text and within the input limit."})
                    continue
                if session.process and session.process.stdin and not session.process.stdin.is_closing():
                    async with session.stdin_lock:
                        try:
                            session.process.stdin.write(data.encode("utf-8"))
                            await session.process.stdin.drain()
                        except (BrokenPipeError, ConnectionResetError):
                            await send_to_socket(websocket, {"type": "status", "message": "The program is no longer accepting input."})
            elif kind == "stdin_eof":
                if session.process and session.process.stdin and not session.process.stdin.is_closing():
                    session.process.stdin.close()
            elif kind == "stop":
                # Any currently authorized room member may stop the shared process.
                session.stop_event.set()
            elif kind == "ping":
                await send_to_socket(websocket, {"type": "pong", "run_id": session.run_id})
    except WebSocketDisconnect:
        pass
    except Exception:
        logger.exception("Unhandled error in shared /execute/ws")
        await send_to_socket(websocket, {"type": "error", "message": "Unexpected execution service error. Check backend logs."})
    finally:
        if session is not None:
            await detach_from_session(session, websocket)
        try:
            await websocket.close()
        except Exception:
            pass
