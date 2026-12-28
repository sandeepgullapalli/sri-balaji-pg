from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.models import Admin
from app.routers import (
    auth,
    customers,
    dashboard,
    demo,
    notifications,
    payments,
    reports,
    rooms,
    vaccinations,
)
from app.security import hash_password

settings = get_settings()


def _bootstrap_admin_from_env() -> None:
    """Optionally create initial admin from environment variables if DB has no admins."""
    if not settings.INITIAL_ADMIN_USERNAME or not settings.INITIAL_ADMIN_PASSWORD:
        return
    db = SessionLocal()
    try:
        if db.query(Admin).count() == 0:
            db.add(
                Admin(
                    username=settings.INITIAL_ADMIN_USERNAME.strip().lower(),
                    full_name=settings.INITIAL_ADMIN_FULL_NAME.strip() or "PG Administrator",
                    email=settings.INITIAL_ADMIN_EMAIL.strip() or None,
                    password_hash=hash_password(settings.INITIAL_ADMIN_PASSWORD),
                    role="admin",
                    is_active=True,
                )
            )
            db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.upload_path  # Ensure uploads/ directories exist
    Base.metadata.create_all(bind=engine)
    _bootstrap_admin_from_env()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description="Complete REST API for PG (Paying Guest) Management System.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(IntegrityError)
async def integrity_error_handler(_request: Request, exc: IntegrityError):
    return JSONResponse(
        status_code=409,
        content={"detail": "A database constraint conflict occurred (duplicate value or invalid reference).", "error": str(exc.orig)},
    )


@app.get("/api/health")
def health_check():
    db_connected = False
    db_error = None
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_connected = True
    except Exception as exc:
        db_error = str(exc)
    return {
        "status": "ok" if db_connected else "degraded",
        "app": settings.APP_NAME,
        "database": settings.db_dialect,
        "db_connected": db_connected,
        "error": db_error,
    }


app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(rooms.router)
app.include_router(customers.router)
app.include_router(payments.router)
app.include_router(vaccinations.router)
app.include_router(reports.router)
app.include_router(notifications.router)
app.include_router(demo.router)
