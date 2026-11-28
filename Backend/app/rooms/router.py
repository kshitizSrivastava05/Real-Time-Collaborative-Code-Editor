
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.rooms import controller
from app.rooms.dtos import RoomCreate
from app.utils.helpers import get_guest_id
from app.utils.db import get_db


room_router = APIRouter(prefix="/rooms", tags=["Rooms"])


# Create a new room.
@room_router.post("/", status_code=status.HTTP_201_CREATED)
def create_room(
    payload: RoomCreate,
    guest_id: str = Depends(get_guest_id),
    db: Session = Depends(get_db)
):
    room = controller.create_room(db, guest_id, payload.name)

    return {
        "message": "Room created successfully",
        **room
    }


# Get rooms created by the user.
@room_router.get("/created")
def get_created_rooms(
    guest_id: str = Depends(get_guest_id),
    db: Session = Depends(get_db)
):
    return {
        "rooms": controller.list_created_rooms(db, guest_id)
    }


# Get rooms saved by the user.
@room_router.get("/saved")
def get_saved_rooms(
    guest_id: str = Depends(get_guest_id),
    db: Session = Depends(get_db)
):
    return {
        "rooms": controller.list_saved_rooms(db, guest_id)
    }


# Join an existing room.
@room_router.post("/{room_id}/join")
def join_room(
    room_id: str,
    guest_id: str = Depends(get_guest_id),
    db: Session = Depends(get_db)
):
    room = controller.join_room(db, room_id, guest_id)

    return {
        "message": "Room joined successfully",
        **room
    }


# Remove a room from Saved Rooms.
@room_router.delete("/{room_id}/saved")
def remove_saved_room(
    room_id: str,
    guest_id: str = Depends(get_guest_id),
    db: Session = Depends(get_db)
):
    controller.remove_saved_room(db, room_id, guest_id)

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
    guest_id: str = Depends(get_guest_id),
    db: Session = Depends(get_db)
):
    controller.delete_room(db, room_id, guest_id)

    return {
        "message": "Room deleted successfully."
    }
