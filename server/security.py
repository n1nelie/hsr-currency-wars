from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import threading
import time
from collections import defaultdict

PBKDF2_ITERATIONS = 310_000
INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_DUMMY_PBKDF2_HASH = (
    f"pbkdf2_sha256${PBKDF2_ITERATIONS}$"
    "AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
)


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


def generate_recovery_code() -> str:
    """Генерирует криптостойкий резервный код восстановления (60 бит энтропии)."""
    parts = ["".join(secrets.choice(INVITE_ALPHABET) for _ in range(4)) for _ in range(3)]
    return f"REC-{'-'.join(parts)}"


def normalize_recovery_code(code: str) -> str:
    """Нормализует резервный код (убирает пробелы и дефисы, приводит к верхнему регистру)."""
    return re.sub(r"[\s-]+", "", code.strip().upper())


def verify_dummy_secret(secret: str) -> None:
    """Выполняет фиктивную проверку PBKDF2 для сглаживания времени ответа при несуществующем логине."""
    verify_password(secret, _DUMMY_PBKDF2_HASH)


def _derive_cipher_keys(secret_key: str) -> tuple[bytes, bytes]:
    raw_key = secret_key.encode("utf-8")
    enc_key = hmac.new(raw_key, b"hsr-cw-recovery-enc-v1", hashlib.sha256).digest()
    mac_key = hmac.new(raw_key, b"hsr-cw-recovery-mac-v1", hashlib.sha256).digest()
    return enc_key, mac_key


def _hmac_ctr_keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    chunks: list[bytes] = []
    counter = 0
    produced = 0
    while produced < length:
        block = hmac.new(
            enc_key, nonce + counter.to_bytes(4, "big"), hashlib.sha256
        ).digest()
        chunks.append(block)
        produced += len(block)
        counter += 1
    return b"".join(chunks)[:length]


def encrypt_secret(plaintext: str, secret_key: str) -> str:
    """Шифрует резервный код (HMAC-SHA256-CTR + Encrypt-then-MAC) только средствами stdlib."""
    enc_key, mac_key = _derive_cipher_keys(secret_key)
    nonce = secrets.token_bytes(16)
    data = plaintext.encode("utf-8")
    stream = _hmac_ctr_keystream(enc_key, nonce, len(data))
    ciphertext = bytes(a ^ b for a, b in zip(data, stream))
    tag = hmac.new(mac_key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    return (
        "v1$"
        f"{base64.urlsafe_b64encode(nonce).decode('ascii')}$"
        f"{base64.urlsafe_b64encode(ciphertext).decode('ascii')}$"
        f"{base64.urlsafe_b64encode(tag).decode('ascii')}"
    )


def decrypt_secret(token: str | None, secret_key: str) -> str | None:
    """Расшифровывает резервный код; возвращает None при повреждении или смене SECRET_KEY."""
    if not token:
        return None
    try:
        version, nonce_b64, ct_b64, tag_b64 = token.split("$", 3)
        if version != "v1":
            return None
        nonce = base64.urlsafe_b64decode(nonce_b64.encode("ascii"))
        ciphertext = base64.urlsafe_b64decode(ct_b64.encode("ascii"))
        tag = base64.urlsafe_b64decode(tag_b64.encode("ascii"))
    except (ValueError, TypeError):
        return None

    enc_key, mac_key = _derive_cipher_keys(secret_key)
    expected_tag = hmac.new(mac_key, b"v1" + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        return None

    stream = _hmac_ctr_keystream(enc_key, nonce, len(ciphertext))
    plaintext = bytes(a ^ b for a, b in zip(ciphertext, stream))
    try:
        return plaintext.decode("utf-8")
    except UnicodeDecodeError:
        return None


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
