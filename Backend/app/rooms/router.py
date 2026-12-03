
from datetime import datetime, timedelta, timezone

import jwt

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.rooms import controller
from app.rooms.dtos import RoomCreate
from app.utils.helpers import is_authenticated
from app.utils.db import get_db
from app.utils.setting import settings


room_router = APIRouter(prefix="/rooms", tags=["Rooms"])


# Create a new room.
@room_router.post("/", status_code=status.HTTP_201_CREATED)
def create_room(
    payload: RoomCreate,
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db)
):
    room = controller.create_room(
        db,
        current_user.id,
        payload.name
    )

    return {
        "message": "Room created successfully",
        **room
    }


# Get rooms created by the current user.
@room_router.get("/created")
def get_created_rooms(
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db)
):
    return {
        "rooms": controller.list_created_rooms(
            db,
            current_user.id
        )
    }


# Get rooms saved by the current user.
@room_router.get("/saved")
def get_saved_rooms(
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db)
):
    return {
        "rooms": controller.list_saved_rooms(
            db,
            current_user.id
        )
    }


# Join an existing room.
@room_router.post("/{room_id}/join")
def join_room(
    room_id: str,
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db)
):
    room = controller.join_room(
        db,
        room_id,
        current_user.id
    )

    return {
        "message": "Room joined successfully",
        **room
    }


# Generate a short-lived JWT ticket for Yjs WebSocket authentication.
@room_router.post("/{room_id}/yjs-ticket")
def create_yjs_ticket(
    room_id: str,
    current_user=Depends(is_authenticated)
):
    # Check whether the room exists.
    if not controller.room_exists(room_id):
        from fastapi import HTTPException

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found."
        )

    # Verify that the authenticated user is a room member.
    if not controller.is_room_member(room_id, current_user.id):
        from fastapi import HTTPException

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this room."
        )

    # Generate a ticket that expires after 60 seconds.
    expiry = datetime.now(timezone.utc) + timedelta(seconds=60)

    payload = {
        "sub": str(current_user.id),
        "room_id": room_id,
        "purpose": "yjs",
        "exp": int(expiry.timestamp()),
        "iat": int(datetime.now(timezone.utc).timestamp())
    }

    ticket = jwt.encode(
        payload,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )

    return {
        "ticket": ticket,
        "expires_in": 60
    }


# Remove a room from Saved Rooms.
@room_router.delete("/{room_id}/saved")
def remove_saved_room(
    room_id: str,
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db)
):
    controller.remove_saved_room(
        db,
        room_id,
        current_user.id
    )

    return {
        "message": "Room removed from Saved Rooms."
    }


# Get room details.
@room_router.get("/{room_id}")
def get_room(
    room_id: str,
    db: Session = Depends(get_db)
):
    return controller.get_room(db, room_id)


# Delete a room (only its creator can delete it).
@room_router.delete("/{room_id}")
def delete_room(
    room_id: str,
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db)
):
    controller.delete_room(
        db,
        room_id,
        current_user.id
    )

    return {
        "message": "Room deleted successfully."
    }
