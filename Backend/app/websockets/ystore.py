import asyncio
import logging
import time
from collections.abc import AsyncIterator, Callable
from typing import Awaitable

from pycrdt import Doc
from pycrdt.store import BaseYStore, YDocNotFound

from app.utils.db import LocalSession
from app.websockets.models import YjsUpdate


class PostgresYStore(BaseYStore):
    """Persist one append-only stream of Yjs updates per room in PostgreSQL."""

    def __init__(
        self,
        path: str,
        metadata_callback: Callable[[], Awaitable[bytes] | bytes] | None = None,
        log=None,
    ) -> None:
        # BaseYStore defines the lifecycle properties used by YRoom. Its
        # constructor is abstract in the installed pycrdt-store API, so set
        # the concrete store fields here.
        self.path = path
        self.metadata_callback = metadata_callback
        self.log = log or logging.getLogger(__name__)
        self.lock = asyncio.Lock()

    @staticmethod
    def _insert_update(
        room_id: str,
        update_data: bytes,
        metadata_bytes: bytes,
        timestamp: float,
    ) -> None:
        db = LocalSession()
        try:
            db.add(
                YjsUpdate(
                    room_id=room_id,
                    update_data=update_data,
                    metadata_bytes=metadata_bytes,
                    timestamp=timestamp,
                )
            )
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    @staticmethod
    def _fetch_updates(room_id: str) -> list[tuple[bytes, bytes, float]]:
        db = LocalSession()
        try:
            rows = (
                db.query(
                    YjsUpdate.update_data,
                    YjsUpdate.metadata_bytes,
                    YjsUpdate.timestamp,
                )
                .filter(YjsUpdate.room_id == room_id)
                .order_by(YjsUpdate.id.asc())
                .all()
            )

            return [
                (
                    bytes(update_data),
                    bytes(metadata_bytes or b""),
                    float(timestamp),
                )
                for update_data, metadata_bytes, timestamp in rows
            ]
        finally:
            db.close()

    async def write(self, data: bytes) -> None:
        """Save one Yjs update. SQLAlchemy runs in a worker thread."""
        metadata = await self.get_metadata()

        async with self.lock:
            await asyncio.to_thread(
                self._insert_update,
                self.path,
                bytes(data),
                bytes(metadata or b""),
                time.time(),
            )

    async def read(self) -> AsyncIterator[tuple[bytes, bytes, float]]:
        """Yield updates in insertion order for BaseYStore compatibility."""
        async with self.lock:
            rows = await asyncio.to_thread(self._fetch_updates, self.path)

        if not rows:
            raise YDocNotFound

        for row in rows:
            yield row

    async def restore(self, ydoc: Doc) -> bool:
        """Replay saved updates before the room begins accepting clients."""
        try:
            await self.apply_updates(ydoc)
            self.log.info("Restored persisted Yjs document for room %s", self.path)
            return True
        except YDocNotFound:
            self.log.info("No persisted Yjs document found for room %s", self.path)
            return False
