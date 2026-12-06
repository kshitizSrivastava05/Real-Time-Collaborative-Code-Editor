from sqlalchemy import (
    BigInteger,
    Column,
    Float,
    ForeignKey,
    Index,
    LargeBinary,
    String,
)

from app.utils.db import Base


class YjsUpdate(Base):
    """Append-only storage for Yjs updates belonging to a room."""

    __tablename__ = "yjs_updates"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    room_id = Column(
        String(10),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    update_data = Column(LargeBinary, nullable=False)
    # `metadata` is reserved by SQLAlchemy's Declarative API, so use a Python
    # attribute with a different name while keeping the database column name.
    metadata_bytes = Column("metadata", LargeBinary, nullable=False, default=b"")
    timestamp = Column(Float, nullable=False)

    __table_args__ = (
        Index("ix_yjs_updates_room_id_id", "room_id", "id"),
    )
