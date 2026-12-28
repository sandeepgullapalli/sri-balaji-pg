from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Admin, RevokedToken
from app.schemas import AdminOut, AuthResponse, ChangePasswordRequest, LoginRequest, SetupAdminRequest
from app.security import (
    bearer_scheme,
    create_access_token,
    get_current_admin,
    get_token_jti_and_exp,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get("/status")
def auth_status(db: Session = Depends(get_db)):
    """Check whether initial admin setup is required."""
    admin_count = db.query(Admin).count()
    return {"setup_required": admin_count == 0, "admin_count": admin_count}


@router.post("/setup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def setup_initial_admin(payload: SetupAdminRequest, db: Session = Depends(get_db)):
    """One-time endpoint to create the first administrator account."""
    if db.query(Admin).count() > 0:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin account already exists. Please sign in.",
        )
    admin = Admin(
        username=payload.username,
        full_name=payload.full_name.strip(),
        email=payload.email.strip() if payload.email else None,
        password_hash=hash_password(payload.password),
        role="admin",
        is_active=True,
        last_login_at=datetime.utcnow(),
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)

    token, _jti, exp = create_access_token(admin.id, admin.username)
    return AuthResponse(access_token=token, expires_at=exp, admin=AdminOut.model_validate(admin))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    username = payload.username.strip().lower()
    admin = db.query(Admin).filter(Admin.username == username, Admin.is_active == True).first()
    if not admin or not verify_password(payload.password, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    admin.last_login_at = datetime.utcnow()
    db.commit()
    db.refresh(admin)

    token, _jti, exp = create_access_token(admin.id, admin.username)
    return AuthResponse(access_token=token, expires_at=exp, admin=AdminOut.model_validate(admin))


@router.post("/logout")
def logout(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    jti, exp_dt = get_token_jti_and_exp(credentials)
    if jti:
        exists = db.query(RevokedToken).filter(RevokedToken.jti == jti).first()
        if not exists:
            db.add(RevokedToken(jti=jti, expires_at=exp_dt))
            db.commit()
    # Cleanup expired revoked tokens opportunistically
    db.query(RevokedToken).filter(RevokedToken.expires_at < datetime.utcnow()).delete()
    db.commit()
    return {"message": "Logged out successfully."}


@router.get("/me", response_model=AdminOut)
def get_me(admin: Admin = Depends(get_current_admin)):
    return AdminOut.model_validate(admin)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password.",
        )
    admin.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully."}
