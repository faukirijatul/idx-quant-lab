"""Auth endpoints: login, register (admin-only), current user."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.api import deps
from app.db.repositories import UserRepository, verify_password
from app.models.schemas import UserCreate, UserLogin

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=dict)
def login(body: UserLogin, user_repo: UserRepository = Depends(deps.get_user_repo)) -> dict:
    user = user_repo.find_by_email(body.email)
    if not user or not verify_password(body.password, user["salt"], user["password_hash"]):
        raise HTTPException(status_code=401, detail="Email atau password salah")
    token = user_repo.create_token(user["email"])
    return {"token": token, "user": user_repo.to_out(user)}


@router.post("/register", response_model=dict)
def register(
    body: UserCreate,
    current: dict = Depends(deps.get_current_user),
    user_repo: UserRepository = Depends(deps.get_user_repo),
) -> dict:
    if current["role"] != "admin":
        raise HTTPException(status_code=403, detail="Hanya admin yang bisa mendaftarkan user")
    if user_repo.find_by_email(body.email):
        raise HTTPException(status_code=409, detail="Email sudah terdaftar")
    user = user_repo.create(body.email, body.password, name=body.name, role="user")
    return {"user": user}


@router.get("/me", response_model=dict)
def me(current: dict = Depends(deps.get_current_user)) -> dict:
    return current