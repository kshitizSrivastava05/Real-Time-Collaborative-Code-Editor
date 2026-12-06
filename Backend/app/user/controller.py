from datetime import datetime, timedelta, timezone

import jwt
from jwt.exceptions import InvalidTokenError

from pwdlib import PasswordHash

from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from fastapi import HTTPException, status, Request

from app.user.models import UserModel
from app.user.dtos import (
    UserSchema,
    LoginSchema,
    UserResponseSchema,
    TokenResponseSchema
)

from app.utils.setting import settings


# Initialize password hashing.
password_hash = PasswordHash.recommended()

# Used when a username does not exist, to make login timing
# less useful for identifying registered usernames.
DUMMY_HASH = password_hash.hash("dummy-password")


# Hash a plain password.
def get_password_hash(password: str) -> str:
    return password_hash.hash(password)


# Verify a plain password against its stored hash.
def verify_password(plain_password: str, hashed_password: str) -> bool:
    return password_hash.verify(plain_password, hashed_password)


# Register a new user.
async def register(body: UserSchema, db: Session):

    name = body.name.strip()
    username = body.username.strip().lower()
    email = str(body.email).strip().lower()

    if not name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Name cannot be empty."
        )

    # Check whether username already exists.
    existing_username = db.query(UserModel).filter(
        UserModel.username == username
    ).first()

    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username already exists."
        )

    # Check whether email already exists.
    existing_email = db.query(UserModel).filter(
        UserModel.email == email
    ).first()

    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered."
        )

    # Hash the user's password.
    hashed_password = get_password_hash(body.password)

    # Create a new user object.
    new_user = UserModel(
        name=name,
        username=username,
        email=email,
        hash_password=hashed_password
    )

    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)

        return {
    "id": new_user.id,
    "name": new_user.name,
    "username": new_user.username,
    "email": new_user.email
}

    except IntegrityError:
        db.rollback()

        # Handles duplicate username/email if another registration
        # happens at the same time.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email is already registered."
        )

    except Exception:
        db.rollback()
        raise


# Generate a JWT access token.
def create_access_token(user_id: int) -> str:

    expiry_time = datetime.now(timezone.utc) + timedelta(
        days=settings.EXP_TIME
    )

    payload = {
        "sub": str(user_id),
        "exp": expiry_time
    }

    token = jwt.encode(
        payload,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )

    return token


# Login an existing user.
def login_user(body: LoginSchema, db: Session):

    username = body.username.strip().lower()

    user = db.query(UserModel).filter(
        UserModel.username == username
    ).first()

    # Verify the password against a dummy hash if username doesn't exist.
    if user is None:
        verify_password(body.password, DUMMY_HASH)

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password."
        )

    # Verify the supplied password.
    if not verify_password(body.password, user.hash_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password."
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is inactive."
        )

    # Generate access token.
    token = create_access_token(user.id)

    return TokenResponseSchema(
        access_token=token,
        token_type="bearer"
    )


def update_profile_name(
    body: ProfileNameUpdateSchema,
    current_user: UserModel,
    db: Session,
):
    clean_name = body.name.strip()

    if len(clean_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Name must contain at least 2 non-space characters.",
        )

    current_user.name = clean_name
    db.commit()
    db.refresh(current_user)
    return current_user