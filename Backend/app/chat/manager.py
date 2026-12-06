import asyncio
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

from app.chat.models import ChatMessage
from app.utils.db import LocalSession


def serialize_message(row: ChatMessage) -> dict[str, Any]:
    created_at = row.created_at
    if created_at.tzinfo is None:
        # PostgreSQL normally returns an aware timestamp for TIMESTAMPTZ.
        # Treat a legacy naive value as UTC rather than emitting local time.
        from datetime import timezone

        created_at = created_at.replace(tzinfo=timezone.utc)

    return {
        "id": row.id,
        "room_id": row.room_id,
        "sender_id": row.sender_id,
        "sender_name": row.sender_name,
        "sender_color": row.sender_color,
        "content": row.content,
        "created_at": created_at.isoformat(),
    }


class RoomChatManager:
    def __init__(self, history_limit: int = 200):
        self.connections: dict[str, set[WebSocket]] = defaultdict(set)
        # This is only a bounded in-process cache. PostgreSQL is the source of truth.
        self.history: dict[str, list[dict[str, Any]]] = defaultdict(list)
        self.history_limit = history_limit
        self._lock = asyncio.Lock()

    @staticmethod
    def _load_history(room_id: str, limit: int) -> list[dict[str, Any]]:
        db = LocalSession()
        try:
            rows = (
                db.query(ChatMessage)
                .filter(ChatMessage.room_id == room_id)
                .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
                .limit(limit)
                .all()
            )
            rows.reverse()
            return [serialize_message(row) for row in rows]
        finally:
            db.close()

    @staticmethod
    def _save_message(message: dict[str, Any]) -> dict[str, Any]:
        db = LocalSession()
        try:
            row = ChatMessage(
                id=message["id"],
                room_id=message["room_id"],
                sender_id=message["sender_id"],
                sender_name=message["sender_name"],
                sender_color=message["sender_color"],
                content=message["content"],
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            return serialize_message(row)
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    async def connect(
        self,
        room_id: str,
        websocket: WebSocket,
        *,
        accept_socket: bool = True,
    ) -> None:
        # Normal callers let the manager accept the connection. The JWT chat
        # router accepts earlier to receive its first-message auth handshake.
        if accept_socket:
            await websocket.accept()

        # Keep the history snapshot and connection registration in one critical
        # section. broadcast_message uses the same lock to prevent missed messages.
        async with self._lock:
            history = await asyncio.to_thread(
                self._load_history, room_id, self.history_limit
            )
            self.history[room_id] = list(history)
            self.connections[room_id].add(websocket)
            await websocket.send_json({
                "type": "history",
                "messages": history,
            })

    async def disconnect(self, room_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            room_connections = self.connections.get(room_id)
            if room_connections is not None:
                room_connections.discard(websocket)
                if not room_connections:
                    self.connections.pop(room_id, None)

    async def broadcast_message(
        self,
        room_id: str,
        message: dict[str, Any],
    ) -> None:
        # Persist before broadcasting. If PostgreSQL fails, callers receive an
        # error and the message is not shown as successfully sent to other users.
        async with self._lock:
            saved_message = await asyncio.to_thread(self._save_message, message)
            payload = {"type": "message", "message": saved_message}

            history = self.history[room_id]
            history.append(saved_message)
            if len(history) > self.history_limit:
                del history[:-self.history_limit]

            recipients = list(self.connections.get(room_id, set()))

        stale_connections = []
        for connection in recipients:
            try:
                await connection.send_json(payload)
            except Exception:
                stale_connections.append(connection)

        for connection in stale_connections:
            await self.disconnect(room_id, connection)

    async def room_connection_count(self, room_id: str) -> int:
        async with self._lock:
            return len(self.connections.get(room_id, set()))


chat_manager = RoomChatManager(history_limit=200)
