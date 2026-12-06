from contextlib import asynccontextmanager

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware

from app.utils.db import Base, engine1
from app.rooms.models import Room  # noqa: F401 - register model with Base.metadata
from app.chat.models import ChatMessage  # noqa: F401 - register model with Base.metadata
from app.websockets.models import YjsUpdate  # noqa: F401 - register model with Base.metadata

from app.websockets.server import websocket_server
from app.rooms.router import room_router
from app.chat.router import chat_router
from app.user.router import user_routes
from app.execution.router import router as execution_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with websocket_server:
        yield


app = FastAPI(title="Collaborative Editor API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", status_code=status.HTTP_200_OK)
async def home():
    return {"message": "Collaborative Editor API"}


@app.get("/health", status_code=status.HTTP_200_OK)
async def health():
    return {"status": "healthy"}


# Register all SQLAlchemy models before creating missing tables.
# This does not drop or alter existing data.
Base.metadata.create_all(engine1)

# Register API routes before mounting the Yjs-only /ws ASGI application.
app.include_router(room_router)
app.include_router(chat_router)
app.include_router(user_routes)
app.include_router(execution_router)

from app.websockets.room_validation import room_validation_app

app.mount("/ws", room_validation_app)
