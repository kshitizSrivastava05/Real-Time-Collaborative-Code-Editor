from fastapi import Request, HTTPException, status, Depends
from sqlalchemy.orm import Session
import jwt
from jwt.exceptions import InvalidTokenError

from app.utils.db import get_db
from app.utils.setting import settings
from app.user.models import UserModel


# Extract and validate guest ID from request headers.
def get_guest_id(request: Request):

    guest_id = request.headers.get("X-Guest-ID")

    if not guest_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Guest ID is missing."
        )

    guest_id = guest_id.strip()

    if not 8 <= len(guest_id) <= 128:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid guest profile."
        )

    return guest_id


# Verify JWT token and identify the authenticated user.
def is_authenticated(
    request: Request,
    db: Session = Depends(get_db)
):

    # Extract token from Authorization header.
    token = request.headers.get("Authorization")

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="You are not authenticated."
        )

    # Separate Bearer scheme and token.
    scheme, separator, token = token.partition(" ")

    if not separator or scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication header."
        )

    try:
        # Decode JWT and verify its signature and expiration.
        data = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )

        # Extract user ID from token.
        user_id = data.get("sub")

        if not isinstance(user_id, str) or not user_id.isdigit():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token."
            )

        # Find the user in PostgreSQL.
        user = db.query(UserModel).filter(
            UserModel.id == int(user_id)
        ).first()

        if user is None or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found or inactive."
            )

        # Return user information.
        return {
            "id": user.id,
            "name": user.name,
            "username": user.username,
            "email": user.email
        }

    except InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token."
        )