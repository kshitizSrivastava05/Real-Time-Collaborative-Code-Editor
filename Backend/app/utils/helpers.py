from fastapi import Request, HTTPException, status, Depends
from sqlalchemy.orm import Session
import jwt
from jwt.exceptions import InvalidTokenError

from app.utils.db import get_db
from app.utils.setting import settings
from app.user.models import UserModel


# Extract and validate the legacy guest ID from request headers.
# Keep this only for any remaining guest-specific endpoints; authenticated
# room endpoints should use is_authenticated instead.
def get_guest_id(request: Request) -> str:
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


def get_user_and_token_data(token: str, db: Session) -> tuple[UserModel, dict]:
    """Validate a raw JWT and return the active user plus verified claims."""
    try:
        data = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
    except InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token."
        )

    user_id = data.get("sub")
    if not isinstance(user_id, str) or not user_id.isdigit():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token."
        )

    # This application expects every access token to have an expiry claim.
    if not isinstance(data.get("exp"), (int, float)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has no valid expiry."
        )

    user = db.query(UserModel).filter(
        UserModel.id == int(user_id)
    ).first()

    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive."
        )

    return user, data


def get_current_user_from_token(token: str, db: Session) -> UserModel:
    """Validate a raw JWT and return its active UserModel."""
    user, _ = get_user_and_token_data(token, db)
    return user

# Verify the Authorization header and identify the authenticated user.
def is_authenticated(
    request: Request,
    db: Session = Depends(get_db)
) -> UserModel:
    authorization = request.headers.get("Authorization")

    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="You are not authenticated."
        )

    scheme, separator, token = authorization.partition(" ")

    if not separator or scheme.lower() != "bearer" or not token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication header."
        )

    user, _ = get_user_and_token_data(token.strip(), db)
    return user
