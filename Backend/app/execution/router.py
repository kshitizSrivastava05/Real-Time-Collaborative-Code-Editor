from __future__ import annotations

import asyncio
import logging
import os
import re
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, ValidationError

from app.utils.db import LocalSession
from app.utils.helpers import get_user_and_token_data

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Code Execution"])

# Request, input, output, and concurrency limits protect the API/WebSocket.
# Program runtime has no fixed wall-clock timeout; Docker resource limits remain.
MAX_CODE_LENGTH = 50_000
MAX_INPUT_LENGTH = 8_000
MAX_OUTPUT_BYTES_PER_STREAM = 40_000
AUTH_TIMEOUT_SECONDS = 10
MAX_EXECUTIONS_PER_USER = 2
MAX_TOTAL_EXECUTIONS = 6


def get_execution_workspace() -> Path:
    """Return one persistent host directory for all Docker bind mounts.

    On Windows, use LocalAppData rather than the system Temp directory. Docker
    Desktop can retain file-sharing entries for bind-mounted paths; mounting
    one stable parent avoids creating a new shared-folder entry on every run.
    """
    if os.name == "nt":
        local_app_data = Path(
            os.environ.get("LOCALAPPDATA")
            or (Path.home() / "AppData" / "Local")
        )
        workspace = local_app_data / "co-lab-docker-workspace"
    else:
        workspace = Path(tempfile.gettempdir()) / "co-lab-docker-workspace"

    workspace.mkdir(parents=True, exist_ok=True)
    return workspace.resolve()


# This parent directory stays present between executions and is the ONLY host
# directory bind-mounted into Docker. Each run gets a temporary child folder.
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

_active_by_user: dict[int, int] = {}
_active_lock = asyncio.Lock()
_execution_slots = asyncio.Semaphore(MAX_TOTAL_EXECUTIONS)


class ExecuteRequest(BaseModel):
    language: Literal["python", "java", "cpp", "c"]
    filename: str = Field(min_length=1, max_length=80)
    code: str = Field(min_length=1, max_length=MAX_CODE_LENGTH)


def validate_filename(language: str, filename: str) -> str:
    if language not in LANGUAGE_CONFIG:
        raise ValueError("Unsupported language.")

    if not SAFE_FILENAME.fullmatch(filename):
        raise ValueError("Invalid source filename.")

    expected_extension = LANGUAGE_CONFIG[language]["extension"]
    if Path(filename).suffix.lower() != expected_extension:
        raise ValueError(
            f"{language} files must use the {expected_extension} extension."
        )

    if language == "java" and not JAVA_CLASS_NAME.fullmatch(Path(filename).stem):
        raise ValueError("Java filename must match the public class name.")

    return filename


def authenticate_access_token(token: str) -> int:
    """Validate the bearer token using the same DB-backed auth helper as the API."""
    db = LocalSession()
    try:
        user, _claims = get_user_and_token_data(token, db)
        return int(user.id)
    finally:
        db.close()


async def acquire_user_slot(user_id: int) -> bool:
    async with _active_lock:
        active = _active_by_user.get(user_id, 0)
        if active >= MAX_EXECUTIONS_PER_USER:
            return False
        _active_by_user[user_id] = active + 1
        return True


async def release_user_slot(user_id: int) -> None:
    async with _active_lock:
        active = _active_by_user.get(user_id, 0)
        if active <= 1:
            _active_by_user.pop(user_id, None)
        else:
            _active_by_user[user_id] = active - 1


def build_docker_command(
    language: str,
    filename: str,
    workspace_directory: str,
    run_directory_name: str,
    container_name: str,
) -> list[str]:
    """Build a restricted Docker command using the persistent workspace mount."""
    image = LANGUAGE_CONFIG[language]["image"]
    source_path = f"/workspace/{run_directory_name}/{filename}"
    memory_limit = "512m" if language == "java" else "256m"

    command = [
        "docker", "run", "--rm", "-i",
        "--name", container_name,
        "--network=none",
        f"--memory={memory_limit}",
        f"--memory-swap={memory_limit}",
        "--cpus=0.75",
        "--pids-limit=64",
        "--ulimit=nofile=64:64",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges:true",
        "--user=65534:65534",
        "--tmpfs", "/tmp:rw,exec,nosuid,nodev,size=128m,mode=1777",
        "--mount", f"type=bind,source={workspace_directory},target=/workspace,readonly",
        "--workdir", "/tmp",
        "--env", "HOME=/tmp",
        "--env", "PYTHONDONTWRITEBYTECODE=1",
        "--env", "PYTHONUNBUFFERED=1",
        "--env", "LANG=C.UTF-8",
        "--entrypoint", "sh",
        image,
        "-lc",
    ]

    if language == "python":
        run_command = f"exec python -I -u {source_path}"
    elif language == "java":
        class_name = Path(filename).stem
        run_command = (
            f"javac -encoding UTF-8 -d /tmp {source_path} "
            f"&& exec java -Dfile.encoding=UTF-8 -cp /tmp {class_name}"
        )
    elif language == "cpp":
        run_command = (
            f"g++ -std=c++20 -O2 -pipe -Wall -Wextra "
            f"-o /tmp/co_lab_program {source_path} "
            f"&& exec stdbuf -o0 -e0 /tmp/co_lab_program"
        )
    else:
        run_command = (
            f"gcc -std=c17 -O2 -pipe -Wall -Wextra "
            f"-o /tmp/co_lab_program {source_path} "
            f"&& exec stdbuf -o0 -e0 /tmp/co_lab_program"
        )

    command.append(run_command)
    return command


async def stop_container(container_name: str) -> None:
    """Stop a running container without blocking the event loop."""
    try:
        killer = await asyncio.create_subprocess_exec(
            "docker", "kill", container_name,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        await asyncio.wait_for(killer.wait(), timeout=5)
    except (OSError, asyncio.TimeoutError):
        pass


async def write_source_file(temp_dir: str, filename: str, source: str) -> None:
    source_path = Path(temp_dir) / filename
    source_path.write_text(source, encoding="utf-8")
    # Docker Desktop on Windows applies host permissions differently; on Linux,
    # this allows the unprivileged container UID to traverse/read the mount.
    try:
        os.chmod(temp_dir, 0o755)
        os.chmod(source_path, 0o644)
    except OSError:
        pass


async def stream_execution(
    websocket: WebSocket,
    payload: ExecuteRequest,
    send_json,
) -> None:
    filename = validate_filename(payload.language, payload.filename)

    with tempfile.TemporaryDirectory(
        prefix="run-",
        dir=str(EXECUTION_WORKSPACE),
    ) as temp_dir:
        await write_source_file(temp_dir, filename, payload.code)

        container_name = f"colab-run-{uuid.uuid4().hex[:12]}"
        command = build_docker_command(
            payload.language,
            filename,
            str(EXECUTION_WORKSPACE),
            Path(temp_dir).name,
            container_name,
        )

        started_at = time.perf_counter()
        try:
            process = await asyncio.create_subprocess_exec(
                *command,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
        except FileNotFoundError:
            await send_json({
                "type": "error",
                "message": "Docker CLI was not found. Install Docker Desktop and make sure it is running.",
            })
            return
        except OSError:
            await send_json({
                "type": "error",
                "message": "Could not start Docker. Check that Docker Desktop is running and accessible.",
            })
            return

        await send_json({"type": "started", "message": "Program started."})

        async def stream_output(reader, stream_name: str) -> None:
            sent_bytes = 0
            limit_notice_sent = False
            while True:
                chunk = await reader.read(2048)
                if not chunk:
                    break

                remaining = MAX_OUTPUT_BYTES_PER_STREAM - sent_bytes
                if remaining > 0:
                    visible_chunk = chunk[:remaining]
                    sent_bytes += len(visible_chunk)
                    await send_json({
                        "type": "output",
                        "stream": stream_name,
                        "data": visible_chunk.decode("utf-8", errors="replace"),
                    })

                if len(chunk) > remaining and not limit_notice_sent:
                    limit_notice_sent = True
                    await send_json({
                        "type": "output",
                        "stream": stream_name,
                        "data": "\n[Output limit reached; further output was discarded.]\n",
                    })

        async def receive_stdin() -> str:
            try:
                while True:
                    message = await websocket.receive_json()
                    if not isinstance(message, dict):
                        await send_json({"type": "error", "message": "Invalid terminal message."})
                        continue

                    message_type = message.get("type")
                    if message_type == "stdin":
                        data = message.get("data", "")
                        if not isinstance(data, str):
                            await send_json({"type": "error", "message": "Terminal input must be text."})
                            continue
                        if len(data) > MAX_INPUT_LENGTH:
                            await send_json({"type": "error", "message": "Input is too long."})
                            continue

                        if process.stdin and not process.stdin.is_closing():
                            try:
                                process.stdin.write(data.encode("utf-8"))
                                await process.stdin.drain()
                            except (BrokenPipeError, ConnectionResetError):
                                await send_json({
                                    "type": "status",
                                    "message": "The program is no longer accepting input.",
                                })

                    elif message_type == "stdin_eof":
                        if process.stdin and not process.stdin.is_closing():
                            process.stdin.close()

                    elif message_type == "stop":
                        await stop_container(container_name)
                        return "stopped"

            except WebSocketDisconnect:
                await stop_container(container_name)
                return "disconnected"

        stdout_task = asyncio.create_task(stream_output(process.stdout, "stdout"))
        stderr_task = asyncio.create_task(stream_output(process.stderr, "stderr"))
        input_task = asyncio.create_task(receive_stdin())
        process_task = asyncio.create_task(process.wait())
        stopped = False
        disconnected = False

        try:
            # There is deliberately no wall-clock execution timeout here.
            # The run continues until the program exits, the user sends Stop,
            # or the WebSocket disconnects.
            done, _pending = await asyncio.wait(
                {input_task, process_task},
                return_when=asyncio.FIRST_COMPLETED,
            )

            if input_task in done and process_task not in done:
                input_result = await input_task
                stopped = input_result == "stopped"
                disconnected = input_result == "disconnected"

                if stopped or disconnected:
                    try:
                        await asyncio.wait_for(process_task, timeout=5)
                    except asyncio.TimeoutError:
                        process.kill()
                        await process.wait()
            else:
                # Program ended naturally; no more terminal input is needed.
                if not input_task.done():
                    input_task.cancel()

            if not input_task.done():
                input_task.cancel()

            await asyncio.gather(
                input_task, stdout_task, stderr_task, return_exceptions=True
            )

            execution_time_ms = int((time.perf_counter() - started_at) * 1000)

            if stopped:
                await send_json({"type": "stopped", "message": "Execution stopped."})
            elif not disconnected:
                await send_json({
                    "type": "exit",
                    "exit_code": process.returncode if process.returncode is not None else 1,
                    "execution_time_ms": execution_time_ms,
                })

        finally:
            if process.returncode is None:
                await stop_container(container_name)
                try:
                    await asyncio.wait_for(process.wait(), timeout=5)
                except asyncio.TimeoutError:
                    process.kill()
                    await process.wait()

            for task in (input_task, stdout_task, stderr_task, process_task):
                if not task.done():
                    task.cancel()
            await asyncio.gather(
                input_task, stdout_task, stderr_task, process_task,
                return_exceptions=True,
            )


@router.websocket("/execute/ws")
async def execute_interactive(websocket: WebSocket) -> None:
    await websocket.accept()
    logger.info("Execution WebSocket connected from %s", websocket.client)
    send_lock = asyncio.Lock()

    async def safe_send_json(message: dict[str, Any]) -> None:
        async with send_lock:
            await websocket.send_json(message)

    user_id: int | None = None
    user_slot_acquired = False
    global_slot_acquired = False

    try:
        try:
            first_message = await asyncio.wait_for(
                websocket.receive_json(), timeout=AUTH_TIMEOUT_SECONDS
            )
        except asyncio.TimeoutError:
            await safe_send_json({
                "type": "error",
                "message": "Execution request timed out. Press Run again.",
            })
            await websocket.close(code=1008, reason="Execution request timeout")
            return

        if not isinstance(first_message, dict) or first_message.get("type") != "run":
            await safe_send_json({
                "type": "error",
                "message": "The first terminal message must start a program.",
            })
            await websocket.close(code=1008, reason="Invalid execution request")
            return

        token = first_message.get("token")
        if not isinstance(token, str) or not token.strip() or len(token) > 4096:
            await safe_send_json({
                "type": "error",
                "message": "A valid sign-in token is required to run code.",
            })
            await websocket.close(code=1008, reason="Authentication required")
            return

        try:
            payload = ExecuteRequest.model_validate({
                "language": first_message.get("language"),
                "filename": first_message.get("filename"),
                "code": first_message.get("code"),
            })
            validate_filename(payload.language, payload.filename)
            logger.info("Execution request received: language=%s filename=%s", payload.language, payload.filename)
        except (ValidationError, ValueError) as error:
            details = error.errors() if isinstance(error, ValidationError) else str(error)
            await safe_send_json({
                "type": "error",
                "message": f"Invalid execution request: {details}",
            })
            await websocket.close(code=1008, reason="Invalid execution request")
            return

        try:
            user_id = await asyncio.to_thread(authenticate_access_token, token.strip())
        except HTTPException as error:
            await safe_send_json({
                "type": "error",
                "message": error.detail if isinstance(error.detail, str) else "Authentication failed.",
            })
            await websocket.close(code=1008, reason="Authentication failed")
            return
        except Exception:
            await safe_send_json({
                "type": "error",
                "message": "Could not verify your account. Please try again.",
            })
            await websocket.close(code=1011, reason="Authentication service unavailable")
            return

        user_slot_acquired = await acquire_user_slot(user_id)
        if not user_slot_acquired:
            await safe_send_json({
                "type": "error",
                "message": f"You can run at most {MAX_EXECUTIONS_PER_USER} programs at a time.",
            })
            await websocket.close(code=1013, reason="Too many active executions")
            return

        try:
            await asyncio.wait_for(_execution_slots.acquire(), timeout=2)
            global_slot_acquired = True
        except asyncio.TimeoutError:
            await safe_send_json({
                "type": "error",
                "message": "The execution service is busy. Please try again shortly.",
            })
            await websocket.close(code=1013, reason="Execution capacity reached")
            return

        await stream_execution(websocket, payload, safe_send_json)

    except WebSocketDisconnect:
        return
    except Exception:
        logger.exception("Unhandled error in /execute/ws")
        try:
            await safe_send_json({
                "type": "error",
                "message": "Unexpected execution service error. Check backend logs.",
            })
        except Exception:
            pass
    finally:
        if global_slot_acquired:
            _execution_slots.release()
        if user_slot_acquired and user_id is not None:
            await release_user_slot(user_id)
        try:
            await websocket.close()
        except Exception:
            pass
