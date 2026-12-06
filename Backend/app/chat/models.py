from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, Text, func

from app.utils.db import Base


class ChatMessage(Base):
    """A durable room-chat message. Sender name/color are snapshots at send time."""

    __tablename__ = "chat_messages"

    id = Column(String(32), primary_key=True)
    room_id = Column(
        String(10),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sender_id = Column(
        Integer,
        ForeignKey("user_table.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    sender_name = Column(String(100), nullable=False)
    sender_color = Column(String(7), nullable=False, default="#64748B")
    content = Column(Text, nullable=False)
    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    __table_args__ = (
        Index("ix_chat_messages_room_created_id", "room_id", "created_at", "id"),
    )
