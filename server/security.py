from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import threading
import time
from collections import defaultdict

PBKDF2_ITERATIONS = 310_000
INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def hash_password(password: str) -> str:
    """Хэширует пароль через PBKDF2-HMAC-SHA256 (310 000 итераций)."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    salt_b64 = base64.b64encode(salt).decode("ascii")
    digest_b64 = base64.b64encode(digest).decode("ascii")
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt_b64}${digest_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Безопасно проверяет пароль против сохранённого PBKDF2-хэша."""
    try:
        scheme, iter_str, salt_b64, digest_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = base64.b64decode(salt_b64.encode("ascii"))
        expected = base64.b64decode(digest_b64.encode("ascii"))
    except (ValueError, TypeError):
        return False

    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual, expected)


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def sign_session_cookie(raw_token: str, secret_key: str) -> str:
    sig = hmac.new(secret_key.encode("utf-8"), raw_token.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{raw_token}.{sig}"


def verify_session_cookie(cookie_value: str | None, secret_key: str) -> str | None:
    """Проверяет подпись cookie и возвращает SHA-256 хэш токена для поиска в SQLite."""
    if not cookie_value or "." not in cookie_value:
        return None
    raw_token, provided_sig = cookie_value.rsplit(".", 1)
    if not raw_token or not provided_sig:
        return None
    expected_sig = hmac.new(
        secret_key.encode("utf-8"), raw_token.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        return None
    return hash_session_token(raw_token)


def generate_session_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(32)
    return raw, hash_session_token(raw)


def generate_invite_code() -> str:
    part1 = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(4))
    part2 = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(4))
    return f"HSR-{part1}-{part2}"


class RateLimiter:
    """Простой потокобезопасный ограничитель попыток входа/регистрации по IP."""

    def __init__(self, max_attempts: int = 12, window_seconds: int = 300) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._lock = threading.Lock()
        self._hits: dict[str, list[float]] = defaultdict(list)

    def check_and_record(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            recent = [t for t in self._hits[key] if t > cutoff]
            if len(recent) >= self.max_attempts:
                self._hits[key] = recent
                return False
            recent.append(now)
            self._hits[key] = recent
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
