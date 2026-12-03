
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.rooms.models import Room, RoomMember
from app.utils.db import LocalSession


def _serialize_room(db: Session, room: Room, user_id=None):
    """Convert a Room model into a JSON-friendly dictionary."""

    member_count = (
        db.query(RoomMember)
        .filter(RoomMember.room_id == room.id)
        .count()
    )

    return {
        "room_id": room.id,
        "name": room.name,
        "created_by": room.created_by,
        "created_at": room.created_at.isoformat(),
        "member_count": member_count,
        "role": (
            "owner"
            if str(room.created_by) == str(user_id)
            else "member"
        ),
    }


def room_exists(room_id: str) -> bool:
    """Check whether a room exists."""

    db = LocalSession()

    try:
        return (
            db.query(Room)
            .filter(Room.id == room_id)
            .first()
            is not None
        )
    finally:
        db.close()


def create_room(db: Session, owner_id: int, name: str):
    """Create a room and add its creator as the owner."""

    clean_name = name.strip()

    if not clean_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Room name cannot be empty.",
        )

    if len(clean_name) > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Room name cannot exceed 100 characters.",
        )

    # Room.created_by is VARCHAR, so store the ID as a string.
    owner_id_str = str(owner_id)

    room = Room(
        id=uuid4().hex[:10],
        name=clean_name,
        created_by=owner_id_str,
    )

    try:
        db.add(room)
        db.flush()

        # RoomMember.user_id is INTEGER.
        owner_membership = RoomMember(
            room_id=room.id,
            user_id=owner_id,
            role="owner",
        )

        db.add(owner_membership)
        db.commit()
        db.refresh(room)

    except Exception:
        db.rollback()
        raise

    return _serialize_room(db, room, owner_id)


def list_created_rooms(db: Session, owner_id: int):
    """Return all rooms created by the authenticated user."""

    rooms = (
        db.query(Room)
        .filter(Room.created_by == str(owner_id))
        .order_by(Room.created_at.desc())
        .all()
    )

    return [
        _serialize_room(db, room, owner_id)
        for room in rooms
    ]


def list_saved_rooms(db: Session, user_id: int):
    """Return rooms the user has joined, excluding their own rooms."""

    rooms = (
        db.query(Room)
        .join(RoomMember, Room.id == RoomMember.room_id)
        .filter(
            RoomMember.user_id == user_id,
            Room.created_by != str(user_id),
        )
        .order_by(Room.created_at.desc())
        .all()
    )

    return [
        _serialize_room(db, room, user_id)
        for room in rooms
    ]


def get_room(db: Session, room_id: str):
    """Return details of a room."""

    room = (
        db.query(Room)
        .filter(Room.id == room_id)
        .first()
    )

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found.",
        )

    return _serialize_room(db, room, room.created_by)


def join_room(db: Session, room_id: str, user_id: int):
    """Add a user to a room if they are not already a member."""

    room = (
        db.query(Room)
        .filter(Room.id == room_id)
        .first()
    )

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found.",
        )

    membership = (
        db.query(RoomMember)
        .filter(
            RoomMember.room_id == room_id,
            RoomMember.user_id == user_id,
        )
        .first()
    )

    if membership is None:
        role = (
            "owner"
            if str(room.created_by) == str(user_id)
            else "member"
        )

        membership = RoomMember(
            room_id=room_id,
            user_id=user_id,
            role=role,
        )

        try:
            db.add(membership)
            db.commit()

        except Exception:
            db.rollback()
            raise

    return _serialize_room(db, room, user_id)


def remove_saved_room(db: Session, room_id: str, user_id: int):
    """Remove a joined room from the user's saved rooms."""

    room = (
        db.query(Room)
        .filter(Room.id == room_id)
        .first()
    )

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found.",
        )

    if str(room.created_by) == str(user_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove a room you own from Saved Rooms.",
        )

    membership = (
        db.query(RoomMember)
        .filter(
            RoomMember.room_id == room_id,
            RoomMember.user_id == user_id,
        )
        .first()
    )

    if membership is not None:
        db.delete(membership)
        db.commit()

    return {"message": "Room removed from Saved Rooms."}


def delete_room(db: Session, room_id: str, requester_id: int):
    """Delete a room. Only its creator can delete it."""

    room = (
        db.query(Room)
        .filter(Room.id == room_id)
        .first()
    )

    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found.",
        )

    if str(room.created_by) != str(requester_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the room owner can delete this room.",
        )

    try:
        # Remove membership records first.
        db.query(RoomMember).filter(
            RoomMember.room_id == room_id
        ).delete(synchronize_session=False)

        db.delete(room)
        db.commit()

    except Exception:
        db.rollback()
        raise

    return {"message": "Room deleted successfully."}


def is_room_member(room_id: str, user_id) -> bool:
    """
    Check room membership.

    Supports numeric database user IDs and legacy creator IDs.
    """

    db = LocalSession()

    try:
        room = (
            db.query(Room)
            .filter(Room.id == room_id)
            .first()
        )

        if room is None:
            return False

        # Allow the creator to access their room.
        if str(room.created_by) == str(user_id):
            return True

        # RoomMember.user_id is an integer.
        try:
            numeric_user_id = int(user_id)
        except (TypeError, ValueError):
            return False

        membership = (
            db.query(RoomMember)
            .filter(
                RoomMember.room_id == room_id,
                RoomMember.user_id == numeric_user_id,
            )
            .first()
        )

        return membership is not None

    finally:
        db.close()

