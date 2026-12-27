from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel, Field

from .config import Settings, load_settings
from .db import Database
from .security import (
    RateLimiter,
    decrypt_secret,
    encrypt_secret,
    generate_recovery_code,
    generate_session_token,
    hash_password,
    normalize_recovery_code,
    sign_session_cookie,
    verify_dummy_secret,
    verify_password,
    verify_session_cookie,
)

USERNAME_RE = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")
MAX_STATE_BYTES = 512 * 1024  # 512 КБ с огромным запасом для JSON трекера


class SetupOrLoginPayload(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=6, max_length=128)


class RegisterPayload(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=6, max_length=128)
    inviteCode: str = Field(min_length=4, max_length=32)


class ChangePasswordPayload(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=128)
    newPassword: str = Field(min_length=6, max_length=128)


class ResetPasswordPayload(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    recoveryCode: str = Field(min_length=8, max_length=64)
    newPassword: str = Field(min_length=6, max_length=128)


class CreateInvitePayload(BaseModel):
    maxUses: int = Field(default=1, ge=1, le=50)
    expiresInDays: int | None = Field(default=7, ge=1, le=365)
    note: str = Field(default="", max_length=80)


class SaveStatePayload(BaseModel):
    state: dict[str, Any]


def _validate_username(username: str) -> str:
    clean = username.strip()
    if not USERNAME_RE.match(clean):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Логин должен содержать 3–32 символа (латиница, цифры, ., _, -).",
        )
    return clean


def _client_ip(request: Request) -> str:
    # X-Real-IP выставляется локальным Nginx; иначе берём правый элемент X-Forwarded-For,
    # который добавляет доверенный reverse-proxy (защита от подмены заголовка клиентом)
    real_ip = request.headers.get("x-real-ip")
    if real_ip and real_ip.strip():
        return real_ip.strip()
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        parts = [p.strip() for p in forwarded.split(",") if p.strip()]
        if parts:
            return parts[-1]
    return request.client.host if request.client else "unknown"


def create_app(
    db_path: Path | None = None,
    dist_dir: Path | None = None,
    cookie_secure: bool | None = None,
) -> FastAPI:
    settings: Settings = load_settings(
        db_path=db_path, dist_dir=dist_dir, cookie_secure=cookie_secure
    )
    db = Database(settings.db_path)
    limiter = RateLimiter(max_attempts=12, window_seconds=300)

    app = FastAPI(title=settings.app_name, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.db = db
    app.state.limiter = limiter

    @app.middleware("http")
    async def security_headers_middleware(request: Request, call_next):
        response: Response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        response.headers.setdefault("X-Robots-Tag", "noindex, nofollow")
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; "
            "script-src 'self'; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; "
            "img-src 'self' data:; "
            "connect-src 'self'; "
            "manifest-src 'self'; "
            "worker-src 'self'; "
            "base-uri 'self'; "
            "form-action 'self'; "
            "frame-ancestors 'none'",
        )
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    def _issue_recovery_code() -> tuple[str, str, str]:
        plain = generate_recovery_code()
        code_hash = hash_password(normalize_recovery_code(plain))
        code_enc = encrypt_secret(plain, settings.secret_key)
        return plain, code_hash, code_enc

    def _set_session_cookie(response: Response, user_id: int) -> None:
        raw_token, token_hash = generate_session_token()
        db.create_session(user_id, token_hash, settings.session_ttl_days)
        signed = sign_session_cookie(raw_token, settings.secret_key)
        response.set_cookie(
            key=settings.cookie_name,
            value=signed,
            httponly=True,
            secure=settings.cookie_secure,
            samesite="lax",
            max_age=settings.session_ttl_days * 86400,
            path="/",
        )

    def get_optional_user(request: Request) -> tuple[dict[str, Any] | None, str | None]:
        cookie_val = request.cookies.get(settings.cookie_name)
        token_hash = verify_session_cookie(cookie_val, settings.secret_key)
        if not token_hash:
            return None, None
        return db.get_user_by_session(token_hash), token_hash

    def require_user(request: Request) -> tuple[dict[str, Any], str]:
        user, token_hash = get_optional_user(request)
        if not user or not token_hash:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Требуется авторизация.",
            )
        return user, token_hash

    def require_admin(user_and_token: tuple[dict[str, Any], str] = Depends(require_user)) -> dict[str, Any]:
        user, _ = user_and_token
        if not user["isAdmin"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Доступ разрешён только владельцу сервера.",
            )
        return user

    # ==================== HEALTH & AUTH ====================
    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/api/auth/status")
    def auth_status(request: Request) -> dict[str, Any]:
        user, _ = get_optional_user(request)
        needs_setup = db.count_users() == 0
        return {
            "mode": "server",
            "needsSetup": needs_setup,
            "user": user,
        }

    @app.post("/api/auth/setup", status_code=status.HTTP_201_CREATED)
    def setup_owner(payload: SetupOrLoginPayload, response: Response) -> dict[str, Any]:
        username = _validate_username(payload.username)
        pw_hash = hash_password(payload.password)
        recovery_code, rec_hash, rec_enc = _issue_recovery_code()
        user = db.create_first_admin(username, pw_hash, rec_hash, rec_enc)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Владелец уже создан. Войдите в аккаунт или используйте инвайт-код.",
            )
        _set_session_cookie(response, user["id"])
        return {"user": user, "recoveryCode": recovery_code}

    @app.post("/api/auth/login")
    def login(payload: SetupOrLoginPayload, request: Request, response: Response) -> dict[str, Any]:
        ip = _client_ip(request)
        clean_user = payload.username.strip()
        if not limiter.check_and_record(f"login:{ip}") or not limiter.check_and_record(
            f"login_user:{clean_user.lower()}"
        ):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Слишком много попыток входа. Попробуйте через 5 минут.",
            )
        row = db.get_user_by_username(clean_user)
        if not row:
            verify_dummy_secret(payload.password)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Неверный логин или пароль.",
            )
        if not verify_password(payload.password, row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Неверный логин или пароль.",
            )
        user = {
            "id": row["id"],
            "username": row["username"],
            "isAdmin": bool(row["is_admin"]),
            "createdAt": row["created_at"],
        }
        _set_session_cookie(response, user["id"])
        return {"user": user}

    @app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
    def register(payload: RegisterPayload, request: Request, response: Response) -> dict[str, Any]:
        ip = _client_ip(request)
        if not limiter.check_and_record(f"register:{ip}"):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Слишком много попыток регистрации. Попробуйте позже.",
            )
        username = _validate_username(payload.username)
        pw_hash = hash_password(payload.password)
        recovery_code, rec_hash, rec_enc = _issue_recovery_code()
        user, error = db.register_with_invite(
            username, pw_hash, payload.inviteCode, rec_hash, rec_enc
        )
        if error or not user:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=error or "Ошибка регистрации.")
        _set_session_cookie(response, user["id"])
        return {"user": user, "recoveryCode": recovery_code}

    @app.post("/api/auth/logout")
    def logout(request: Request, response: Response) -> dict[str, bool]:
        _, token_hash = get_optional_user(request)
        if token_hash:
            db.delete_session(token_hash)
        response.delete_cookie(key=settings.cookie_name, path="/")
        return {"ok": True}

    @app.post("/api/auth/password")
    def change_password(
        payload: ChangePasswordPayload,
        user_and_token: tuple[dict[str, Any], str] = Depends(require_user),
    ) -> dict[str, bool]:
        user, token_hash = user_and_token
        row = db.get_user_by_id(user["id"])
        if not row or not verify_password(payload.currentPassword, row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Текущий пароль указан неверно.",
            )
        db.update_password(user["id"], hash_password(payload.newPassword), keep_token_hash=token_hash)
        return {"ok": True}

    @app.get("/api/auth/recovery-code")
    def get_recovery_code(
        user_and_token: tuple[dict[str, Any], str] = Depends(require_user),
    ) -> dict[str, Any]:
        user, _ = user_and_token
        row = db.get_user_by_id(user["id"])
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Пользователь не найден.")

        # Для аккаунтов, созданных до v1.1.1, выпускаем резервный код при первом обращении
        if not row["recovery_code_hash"]:
            plain, rec_hash, rec_enc = _issue_recovery_code()
            db.set_recovery_code(user["id"], rec_hash, rec_enc)
            return {"recoveryCode": plain, "decryptable": True}

        decrypted = decrypt_secret(row["recovery_code_enc"], settings.secret_key)
        if decrypted is None:
            return {"recoveryCode": None, "decryptable": False}
        return {"recoveryCode": decrypted, "decryptable": True}

    @app.post("/api/auth/recovery-code/regenerate")
    def regenerate_recovery_code(
        user_and_token: tuple[dict[str, Any], str] = Depends(require_user),
    ) -> dict[str, Any]:
        user, _ = user_and_token
        plain, rec_hash, rec_enc = _issue_recovery_code()
        db.set_recovery_code(user["id"], rec_hash, rec_enc)
        return {"recoveryCode": plain, "decryptable": True}

    @app.post("/api/auth/reset-password")
    def reset_password(
        payload: ResetPasswordPayload, request: Request, response: Response
    ) -> dict[str, Any]:
        ip = _client_ip(request)
        clean_user = payload.username.strip()
        if not limiter.check_and_record(f"reset:{ip}") or not limiter.check_and_record(
            f"reset_user:{clean_user.lower()}"
        ):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Слишком много попыток восстановления. Попробуйте через 5 минут.",
            )

        normalized = normalize_recovery_code(payload.recoveryCode)
        row = db.get_user_by_username(clean_user)
        if not row or not row["recovery_code_hash"]:
            verify_dummy_secret(normalized)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Неверный логин или резервный код.",
            )

        if not verify_password(normalized, row["recovery_code_hash"]):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Неверный логин или резервный код.",
            )

        new_pw_hash = hash_password(payload.newPassword)
        new_recovery_code, new_rec_hash, new_rec_enc = _issue_recovery_code()
        db.reset_password_with_recovery(row["id"], new_pw_hash, new_rec_hash, new_rec_enc)

        user = {
            "id": row["id"],
            "username": row["username"],
            "isAdmin": bool(row["is_admin"]),
            "createdAt": row["created_at"],
        }
        _set_session_cookie(response, user["id"])
        return {"user": user, "recoveryCode": new_recovery_code}

    # ==================== USER TRACKER STATE ====================
    @app.get("/api/state")
    def get_state(
        user_and_token: tuple[dict[str, Any], str] = Depends(require_user),
    ) -> dict[str, Any]:
        user, _ = user_and_token
        state_obj, updated_at = db.get_user_state(user["id"])
        return {"state": state_obj, "updatedAt": updated_at}

    @app.put("/api/state")
    def put_state(
        payload: SaveStatePayload,
        user_and_token: tuple[dict[str, Any], str] = Depends(require_user),
    ) -> dict[str, Any]:
        user, _ = user_and_token
        if payload.state.get("version") != 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Неподдерживаемая версия формата прогресса.",
            )
        raw_bytes = json.dumps(payload.state, ensure_ascii=False).encode("utf-8")
        if len(raw_bytes) > MAX_STATE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Размер состояния превышает допустимый лимит.",
            )
        updated_at = db.save_user_state(user["id"], payload.state)
        return {"ok": True, "updatedAt": updated_at}

    # ==================== ADMIN: INVITES & USERS ====================
    @app.get("/api/admin/invites")
    def list_invites(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
        return {"invites": db.list_invites()}

    @app.post("/api/admin/invites", status_code=status.HTTP_201_CREATED)
    def create_invite(
        payload: CreateInvitePayload,
        admin: dict[str, Any] = Depends(require_admin),
    ) -> dict[str, Any]:
        invite = db.create_invite(
            created_by=admin["id"],
            max_uses=payload.maxUses,
            expires_in_days=payload.expiresInDays,
            note=payload.note,
        )
        return {"invite": invite}

    @app.delete("/api/admin/invites/{code}")
    def revoke_invite(code: str, _admin: dict[str, Any] = Depends(require_admin)) -> dict[str, bool]:
        if not db.revoke_invite(code):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Инвайт-код не найден.")
        return {"ok": True}

    @app.get("/api/admin/users")
    def list_users(_admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
        return {"users": db.list_users()}

    @app.delete("/api/admin/users/{user_id}")
    def delete_user(user_id: int, admin: dict[str, Any] = Depends(require_admin)) -> dict[str, bool]:
        if user_id == admin["id"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Нельзя удалить аккаунт владельца.",
            )
        if not db.delete_user(user_id):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Пользователь не найден или является администратором.",
            )
        return {"ok": True}

    # ==================== ROBOTS & STATIC FRONTEND ====================
    @app.get("/robots.txt", response_class=PlainTextResponse)
    def robots_txt() -> str:
        return "User-agent: *\nDisallow: /\n"

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")

        dist_root = settings.dist_dir
        if not dist_root.exists():
            return PlainTextResponse(
                "Фронтенд не собран. Выполните `npm run build` или запустите через Docker.",
                status_code=503,
            )

        requested = (dist_root / full_path).resolve()
        # Защита от path traversal
        if full_path and requested.is_relative_to(dist_root) and requested.is_file():
            # Service Worker и manifest не кэшируем надолго
            headers: dict[str, str] = {}
            if full_path in {"sw.js", "manifest.webmanifest"}:
                headers["Cache-Control"] = "no-cache"
            elif full_path.startswith("assets/") or full_path.startswith("images/"):
                headers["Cache-Control"] = "public, max-age=604800, immutable"
            return FileResponse(requested, headers=headers)

        index_file = dist_root / "index.html"
        if index_file.is_file():
            return FileResponse(index_file, headers={"Cache-Control": "no-cache"})
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="index.html not found")

    return app


app = create_app()
