from sqlalchemy import (
    Column,
    String,
    DateTime,
    Integer,
    ForeignKey,
    UniqueConstraint,
    func,
    text
)

from app.utils.db import Base


class Room(Base):
    __tablename__ = "rooms"

    id = Column(String(10), primary_key=True)

    name = Column(String(100), nullable=False)

    created_by = Column(
        String(64),
        nullable=False,
        index=True
    )

    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )


class RoomMember(Base):
    __tablename__ = "room_members"

    # Unique membership record ID.
    id = Column(Integer, primary_key=True, index=True)

    # Reference to the room.
    room_id = Column(
        String(10),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    # Reference to the user.
    user_id = Column(
        Integer,
        ForeignKey("user_table.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    # User's role in the room.
    role = Column(
        String(20),
        nullable=False,
        default="member",
        server_default=text("'member'")
    )

    # When the user joined the room.
    joined_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )

    # Prevent duplicate membership records.
    __table_args__ = (
        UniqueConstraint(
            "room_id",
            "user_id",
            name="unique_room_member"
        ),
    )