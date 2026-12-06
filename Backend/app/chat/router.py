import asyncio
import re
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.chat.manager import chat_manager, serialize_message
from app.chat.models import ChatMessage
from app.rooms import controller
from app.utils.db import LocalSession, get_db
from app.utils.helpers import get_user_and_token_data, is_authenticated


chat_router = APIRouter(tags=["Room Chat"])

SAFE_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_MESSAGE_LENGTH = 2000
AUTH_TIMEOUT_SECONDS = 10


@chat_router.get("/rooms/{room_id}/messages")
def get_room_messages(
    room_id: str,
    limit: int = Query(default=50, ge=1, le=100),
    before_created_at: datetime | None = Query(default=None),
    before_id: str | None = Query(default=None, min_length=32, max_length=32),
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db),
):
    """Return a page of persisted messages, newest first within each page."""
    if (before_created_at is None) != (before_id is None):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="before_created_at and before_id must be provided together.",
        )

    if not controller.is_room_member(room_id, current_user.id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this room.",
        )

    query = db.query(ChatMessage).filter(ChatMessage.room_id == room_id)
    if before_created_at is not None and before_id is not None:
        query = query.filter(
            or_(
                ChatMessage.created_at < before_created_at,
                and_(
                    ChatMessage.created_at == before_created_at,
                    ChatMessage.id < before_id,
                ),
            )
        )

    rows = (
        query.order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
        .limit(limit + 1)
        .all()
    )
    has_more = len(rows) > limit
    rows = rows[:limit]
    rows.reverse()
    messages = [serialize_message(row) for row in rows]

    next_cursor = None
    if has_more and rows:
        oldest = rows[0]
        created_at = oldest.created_at
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        next_cursor = {
            "before_created_at": created_at.isoformat(),
            "before_id": oldest.id,
        }

    return {"messages": messages, "next_cursor": next_cursor}


@chat_router.websocket("/ws/chat/{room_id}")
async def room_chat(websocket: WebSocket, room_id: str):
    # Accept first so the browser can send the JWT as the first WebSocket
    # message. This keeps the token out of the URL and query-string logs.
    await websocket.accept()

    connected_to_manager = False
    current_user = None
    token_expiry = None

    try:
        try:
            auth_payload = await asyncio.wait_for(
                websocket.receive_json(),
                timeout=AUTH_TIMEOUT_SECONDS,
            )
        except asyncio.TimeoutError:
            await websocket.send_json({
                "type": "error",
                "message": "Authentication timed out. Please reconnect.",
            })
            await websocket.close(code=1008, reason="Authentication timeout")
            return

        if not isinstance(auth_payload, dict) or auth_payload.get("type") != "authenticate":
            await websocket.send_json({
                "type": "error",
                "message": "Authentication is required before using room chat.",
            })
            await websocket.close(code=1008, reason="Authentication required")
            return

        token = auth_payload.get("token")
        if not isinstance(token, str) or not token.strip():
            await websocket.send_json({
                "type": "error",
                "message": "A valid access token is required.",
            })
            await websocket.close(code=1008, reason="Invalid access token")
            return

        db = LocalSession()
        try:
            try:
                current_user, token_data = get_user_and_token_data(token.strip(), db)
                token_expiry = datetime.fromtimestamp(
                    float(token_data["exp"]),
                    tz=timezone.utc,
                )
            except HTTPException as exc:
                await websocket.send_json({
                    "type": "error",
                    "message": exc.detail,
                })
                await websocket.close(code=1008, reason="Authentication failed")
                return
        finally:
            db.close()

        # Authorize this authenticated database user against the room.
        if not controller.is_room_member(room_id, current_user.id):
            await websocket.send_json({
                "type": "error",
                "message": "You are not a member of this room. Join the room before opening room chat.",
            })
            await websocket.close(code=1008, reason="Room membership required")
            return

        display_color = auth_payload.get("display_color", "#64748B")
        clean_color = (
            display_color
            if isinstance(display_color, str) and SAFE_COLOR.fullmatch(display_color)
            else "#64748B"
        )

        # The socket was accepted above, so tell the manager not to accept it again.
        connected_to_manager = True
        await chat_manager.connect(room_id, websocket, accept_socket=False)

        while True:
            # Explicitly enforce JWT expiry while the WebSocket remains open.
            remaining_seconds = (
                token_expiry - datetime.now(timezone.utc)
            ).total_seconds()
            if remaining_seconds <= 0:
                await websocket.send_json({
                    "type": "error",
                    "message": "Your login session has expired. Please sign in again.",
                })
                await websocket.close(code=1008, reason="Access token expired")
                return

            try:
                payload = await asyncio.wait_for(
                    websocket.receive_json(),
                    timeout=remaining_seconds,
                )
            except asyncio.TimeoutError:
                await websocket.send_json({
                    "type": "error",
                    "message": "Your login session has expired. Please sign in again.",
                })
                await websocket.close(code=1008, reason="Access token expired")
                return

            if not isinstance(payload, dict):
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid chat payload.",
                })
                continue

            if payload.get("type") != "message":
                continue

            content = payload.get("content")
            if not isinstance(content, str):
                await websocket.send_json({
                    "type": "error",
                    "message": "Message must be text.",
                })
                continue

            content = content.strip()
            if not content:
                continue

            if len(content) > MAX_MESSAGE_LENGTH:
                await websocket.send_json({
                    "type": "error",
                    "message": f"Messages must be {MAX_MESSAGE_LENGTH} characters or fewer.",
                })
                continue

            # Re-check membership before each message so removed members cannot
            # continue chatting on an already-open connection.
            if not controller.is_room_member(room_id, current_user.id):
                await websocket.send_json({
                    "type": "error",
                    "message": "You are no longer a member of this room.",
                })
                await websocket.close(code=1008, reason="Room membership revoked")
                return

            message = {
                "id": uuid4().hex,
                "room_id": room_id,
                "sender_id": current_user.id,
                "sender_name": current_user.name,
                "sender_color": clean_color,
                "content": content,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }

            try:
                await chat_manager.broadcast_message(room_id, message)
            except Exception:
                # Do not acknowledge/broadcast an unsaved message as successful.
                await websocket.send_json({
                    "type": "error",
                    "message": "Message could not be saved. Please try again.",
                })

    except WebSocketDisconnect:
        pass
    finally:
        if connected_to_manager:
            await chat_manager.disconnect(room_id, websocket)
