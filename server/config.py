from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent


def _parse_bool(value: str | None, default: bool) -> bool:
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _load_or_create_secret(data_dir: Path, env_secret: str) -> str:
    if env_secret.strip():
        return env_secret.strip()
    data_dir.mkdir(parents=True, exist_ok=True)
    secret_file = data_dir / ".secret_key"
    if secret_file.exists():
        saved = secret_file.read_text(encoding="utf-8").strip()
        if saved:
            return saved
    generated = secrets.token_urlsafe(48)
    secret_file.write_text(generated, encoding="utf-8")
    try:
        os.chmod(secret_file, 0o600)
    except OSError:
        # На Windows chmod ограничен — пропускаем
        pass
    return generated


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    db_path: Path
    dist_dir: Path
    secret_key: str
    cookie_name: str = "hsr_cw_session"
    cookie_secure: bool = True
    session_ttl_days: int = 30
    app_name: str = "HSR Currency Wars Tracker"


def load_settings(
    db_path: Path | None = None,
    dist_dir: Path | None = None,
    cookie_secure: bool | None = None,
) -> Settings:
    data_dir = Path(os.getenv("DATA_DIR", str(ROOT_DIR / "data"))).resolve()
    resolved_db = (db_path or (data_dir / "tracker.db")).resolve()
    resolved_data_dir = resolved_db.parent
    resolved_dist = (dist_dir or Path(os.getenv("DIST_DIR", str(ROOT_DIR / "dist")))).resolve()
    resolved_secure = (
        cookie_secure
        if cookie_secure is not None
        else _parse_bool(os.getenv("COOKIE_SECURE"), default=True)
    )
    secret_key = _load_or_create_secret(resolved_data_dir, os.getenv("SECRET_KEY", ""))

    return Settings(
        data_dir=resolved_data_dir,
        db_path=resolved_db,
        dist_dir=resolved_dist,
        secret_key=secret_key,
        cookie_secure=resolved_secure,
        app_name=os.getenv("APP_NAME", "HSR Currency Wars Tracker").strip() or "HSR Currency Wars Tracker",
    )
