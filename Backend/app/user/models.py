from sqlalchemy import Column, Integer, String, Boolean, DateTime, func, text

from app.utils.db import Base


class UserModel(Base):
    __tablename__ = "user_table"

    id = Column(Integer, primary_key=True, index=True)

    name = Column(String(100), nullable=False)

    # Every username must be unique.
    username = Column(String(50), unique=True, nullable=False, index=True)

    # Store the hashed password, never the original password.
    hash_password = Column(String(255), nullable=False)

    # Every email must be unique.
    email = Column(String(254), unique=True, nullable=False, index=True)

    # Indicates whether the account is active.
    is_active = Column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true")
    )

    # Automatically record account creation time.
    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now()
    )