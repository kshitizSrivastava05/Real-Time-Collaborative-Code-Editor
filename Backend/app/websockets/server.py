import asyncio

from pycrdt import Doc
from pycrdt.websocket import YRoom
from pycrdt.websocket.websocket_server import WebsocketServer
from pycrdt.websocket.asgi_server import ASGIServer

from app.websockets.ystore import PostgresYStore


class PersistentWebsocketServer(WebsocketServer):
    """WebSocket server that restores and persists one Yjs document per room."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._room_creation_lock = asyncio.Lock()

    @staticmethod
    def normalize_room_id(name: str) -> str:
        """Convert an ASGI path such as '/e22fefac93' to its room ID."""
        room_id = str(name).strip().rstrip("/").rsplit("/", 1)[-1]
        if not room_id:
            raise ValueError("The WebSocket path does not contain a room ID.")
        return room_id

    async def get_room(self, name: str) -> YRoom:
        # ASGIServer may pass a mount-relative path with a leading slash.
        # PostgreSQL stores the actual room ID, not the WebSocket path.
        room_id = self.normalize_room_id(name)

        # Serialize first-time loading so simultaneous clients do not create
        # multiple YDocs or stores for the same room.
        async with self._room_creation_lock:
            room = self.rooms.get(room_id)

            if room is None:
                ydoc = Doc()
                ystore = PostgresYStore(path=room_id, log=self.log)

                # Restore before accepting/synchronizing the room with clients.
                await ystore.restore(ydoc)

                room = YRoom(
                    ready=self.rooms_ready,
                    ystore=ystore,
                    log=self.log,
                    ydoc=ydoc,
                )
                self.rooms[room_id] = room

            await self.start_room(room)
            return room


# Keep these exported names unchanged for main.py and room_validation.py.
websocket_server = PersistentWebsocketServer()
websocket_asgi_app = ASGIServer(websocket_server)
