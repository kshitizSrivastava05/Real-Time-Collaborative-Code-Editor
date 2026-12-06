from pydantic import BaseModel, Field, EmailStr


# Data received during registration.
class UserSchema(BaseModel):

    name: str = Field(min_length=2, max_length=100)

    username: str = Field(
        min_length=3,
        max_length=50,
        pattern=r"^[a-zA-Z0-9_.-]+$"
    )

    password: str = Field(min_length=8, max_length=128)

    email: EmailStr


# Data received during login.
class LoginSchema(BaseModel):

    username: str
    password: str


# User details returned to the frontend.
# Password hash is deliberately excluded.
class UserResponseSchema(BaseModel):

    id: int
    name: str
    username: str
    email: EmailStr


# Response returned after successful login.
class TokenResponseSchema(BaseModel):

    access_token: str
    token_type: str = "bearer"

class ProfileNameUpdateSchema(BaseModel):
    name: str = Field(min_length=2, max_length=100)    