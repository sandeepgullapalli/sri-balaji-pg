from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    APP_NAME: str = "Sri Balaji PG Management System"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "sqlite:///./pg_management.db"

    SECRET_KEY: str = "dev-insecure-change-me-in-production-pg-management-key-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    INITIAL_ADMIN_USERNAME: str = ""
    INITIAL_ADMIN_PASSWORD: str = ""
    INITIAL_ADMIN_FULL_NAME: str = "PG Administrator"
    INITIAL_ADMIN_EMAIL: str = ""

    UPLOAD_DIR: str = "uploads"
    MAX_UPLOAD_SIZE_MB: int = 5

    PG_NAME: str = "Sri Balaji PG"
    PG_ADDRESS: str = "123 Residency Road, Bengaluru, India"
    PG_PHONE: str = "+91 98765 43210"
    PG_EMAIL: str = "admin@sribalajipg.example"
    CURRENCY_SYMBOL: str = "₹"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        base = Path(self.UPLOAD_DIR)
        base.mkdir(parents=True, exist_ok=True)
        (base / "photos").mkdir(parents=True, exist_ok=True)
        (base / "certificates").mkdir(parents=True, exist_ok=True)
        return base

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def db_dialect(self) -> str:
        if self.DATABASE_URL.startswith("mysql"):
            return "MySQL"
        if self.DATABASE_URL.startswith("sqlite"):
            return "SQLite"
        return self.DATABASE_URL.split(":")[0]


@lru_cache()
def get_settings() -> Settings:
    return Settings()
