
from uuid import uuid4
from threading import RLock

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.rooms.models import Room
from app.utils.db import LocalSession


# Temporary storage for room members and saved rooms.
# We will replace this with database tables later.
active_rooms: dict[str, dict] = {}

_rooms_lock = RLock()


# Initialize temporary membership data for a room.
def _initialize_room_state(room: Room):

    with _rooms_lock:

        if room.id not in active_rooms:
            active_rooms[room.id] = {
                "room_id": room.id,
                "name": room.name,
                "created_by": room.created_by,
                "members": {room.created_by},
                "saved_by": set()
            }


# Convert SQLAlchemy Room object into a dictionary.
def _serialize_room(room: Room, user_id: str) -> dict:

    _initialize_room_state(room)

    with _rooms_lock:
        member_count = len(active_rooms[room.id]["members"])

    return {
        "room_id": room.id,
        "name": room.name,
        "created_by": room.created_by,
        "created_at": room.created_at.isoformat(),
        "member_count": member_count,
        "role": "owner" if room.created_by == user_id else "member"
    }


# Create a new room.
def create_room(db: Session, owner_id: str, name: str) -> dict:

    clean_name = name.strip()

    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Room name cannot be empty."
        )

    # Generate a unique 10-character room ID.
    room_id = uuid4().hex[:10]

    new_room = Room(
        id=room_id,
        name=clean_name,
        created_by=owner_id
    )

    try:
        # Add the room to the database session.
        db.add(new_room)

        # Save the room in PostgreSQL.
        db.commit()

        # Retrieve database-generated values.
        db.refresh(new_room)

        # Initialize temporary member information.
        _initialize_room_state(new_room)

        return _serialize_room(new_room, owner_id)

    except Exception:
        db.rollback()
        raise


# Check whether a room exists.
# Uses a separate session because this function is also used by WebSocket code.
def room_exists(room_id: str) -> bool:

    db = LocalSession()

    try:
        room = db.query(Room).filter(
            Room.id == room_id
        ).first()

        return room is not None

    finally:
        db.close()


# Get details of a particular room.
def get_room(db: Session, room_id: str) -> dict:

    room = db.query(Room).filter(
        Room.id == room_id
    ).first()

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found."
        )

    return _serialize_room(room, room.created_by)


# Get all rooms created by a particular user.
def list_created_rooms(db: Session, owner_id: str) -> list[dict]:

    rooms = db.query(Room).filter(
        Room.created_by == owner_id
    ).order_by(
        Room.created_at.desc()
    ).all()

    return [
        _serialize_room(room, owner_id)
        for room in rooms
    ]


# Get all rooms saved by a particular user.
def list_saved_rooms(db: Session, user_id: str) -> list[dict]:

    # Find room IDs saved by this user.
    with _rooms_lock:
        saved_room_ids = [
            room_id
            for room_id, room_data in active_rooms.items()
            if user_id in room_data["saved_by"]
        ]

    if not saved_room_ids:
        return []

    # Fetch those rooms from PostgreSQL.
    rooms = db.query(Room).filter(
        Room.id.in_(saved_room_ids)
    ).order_by(
        Room.created_at.desc()
    ).all()

    return [
        _serialize_room(room, user_id)
        for room in rooms
    ]


# Join an existing room.
def join_room(db: Session, room_id: str, user_id: str) -> dict:

    room = db.query(Room).filter(
        Room.id == room_id
    ).first()

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found."
        )

    _initialize_room_state(room)

    with _rooms_lock:

        # Add the user to the room members.
        active_rooms[room_id]["members"].add(user_id)

        # Save the room in the user's Saved Rooms list.
        if room.created_by != user_id:
            active_rooms[room_id]["saved_by"].add(user_id)

    return _serialize_room(room, user_id)


# Remove a room from the user's Saved Rooms list.
def remove_saved_room(db: Session, room_id: str, user_id: str):

    room = db.query(Room).filter(
        Room.id == room_id
    ).first()

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found."
        )

    with _rooms_lock:

        if room_id not in active_rooms or user_id not in active_rooms[room_id]["saved_by"]:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Room not found in Saved Rooms."
            )

        active_rooms[room_id]["saved_by"].discard(user_id)


# Delete a room (only its creator can delete it).
def delete_room(db: Session, room_id: str, requester_id: str):

    room = db.query(Room).filter(
        Room.id == room_id
    ).first()

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found."
        )

    if room.created_by != requester_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the room creator can delete this room."
        )

    try:
        db.delete(room)
        db.commit()

        # Remove temporary membership information.
        with _rooms_lock:
            active_rooms.pop(room_id, None)

    except Exception:
        db.rollback()
        raise


# Check whether a user is a member of a room.
# This is also used by the WebSocket chat functionality.
def is_room_member(room_id: str, user_id: str) -> bool:

    db = LocalSession()

    try:
        room = db.query(Room).filter(
            Room.id == room_id
        ).first()

        if room is None:
            return False

        # The room creator is automatically a member.
        if room.created_by == user_id:
            return True

        with _rooms_lock:
            if room_id not in active_rooms:
                return False

            return user_id in active_rooms[room_id]["members"]

    finally:
        db.close()
