from fastapi import APIRouter , Depends , status ,Request , BackgroundTasks
from app.utils.db import get_db
from sqlalchemy.orm import Session
from app.user.dtos import UserSchema , UserResponseSchema , LoginSchema , ProfileNameUpdateSchema
from app.user import controller
from app.utils.helpers import is_authenticated

user_routes = APIRouter(prefix="/user")

@user_routes.post("/register", response_model=UserResponseSchema ,status_code=status.HTTP_201_CREATED)
async def register(body : UserSchema ,db : Session = Depends(get_db)):
    return await controller.register(body,db)


@user_routes.post("/login",status_code=status.HTTP_200_OK)
def login_user(body : LoginSchema , db : Session = Depends(get_db)):
    return controller.login_user(body , db)

@user_routes.get("/is_auth",response_model=UserResponseSchema,status_code=status.HTTP_200_OK)
def is_auth( current_user = Depends(is_authenticated) ):
    return current_user

@user_routes.patch("/profile", response_model=UserResponseSchema)
def update_profile(
    body: ProfileNameUpdateSchema,
    current_user=Depends(is_authenticated),
    db: Session = Depends(get_db),
):
    return controller.update_profile_name(body, current_user, db)