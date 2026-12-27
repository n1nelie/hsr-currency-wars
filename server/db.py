from __future__ import annotations

import datetime as dt
import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from .security import generate_invite_code


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def utc_future_iso(days: int) -> str:
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=days)).isoformat()


class Database:
    """Обёртка над SQLite для пользователей, сессий, инвайт-кодов и прогресса."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=15.0, isolation_level=None)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            conn.execute("PRAGMA busy_timeout=5000;")
            yield conn
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    password_hash TEXT NOT NULL,
                    is_admin INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    recovery_code_hash TEXT,
                    recovery_code_enc TEXT
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS invites (
                    code TEXT PRIMARY KEY COLLATE NOCASE,
                    created_by INTEGER NOT NULL,
                    note TEXT NOT NULL DEFAULT '',
                    max_uses INTEGER NOT NULL DEFAULT 1,
                    uses_count INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    expires_at TEXT,
                    revoked INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS user_states (
                    user_id INTEGER PRIMARY KEY,
                    state_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
                CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
                """
            )
            # Мягкая миграция для баз, созданных на v1.1.0 без резервных кодов
            user_cols = {
                row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()
            }
            if "recovery_code_hash" not in user_cols:
                conn.execute("ALTER TABLE users ADD COLUMN recovery_code_hash TEXT")
            if "recovery_code_enc" not in user_cols:
                conn.execute("ALTER TABLE users ADD COLUMN recovery_code_enc TEXT")

    def count_users(self) -> int:
        with self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()
            return int(row["cnt"]) if row else 0

    def create_first_admin(
        self,
        username: str,
        password_hash: str,
        recovery_code_hash: str | None = None,
        recovery_code_enc: str | None = None,
    ) -> dict[str, Any] | None:
        """Атомарно создаёт первого владельца, только если пользователей ещё 0."""
        now = utc_now_iso()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                cnt = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
                if cnt > 0:
                    conn.execute("ROLLBACK")
                    return None
                cur = conn.execute(
                    """
                    INSERT INTO users (username, password_hash, is_admin, created_at, recovery_code_hash, recovery_code_enc)
                    VALUES (?, ?, 1, ?, ?, ?)
                    """,
                    (username, password_hash, now, recovery_code_hash, recovery_code_enc),
                )
                uid = cur.lastrowid
                conn.execute("COMMIT")
                return {
                    "id": uid,
                    "username": username,
                    "isAdmin": True,
                    "createdAt": now,
                }
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def register_with_invite(
        self,
        username: str,
        password_hash: str,
        invite_code: str,
        recovery_code_hash: str | None = None,
        recovery_code_enc: str | None = None,
    ) -> tuple[dict[str, Any] | None, str | None]:
        """Атомарно проверяет инвайт, увеличивает счётчик и создаёт пользователя."""
        now = utc_now_iso()
        clean_code = invite_code.strip().upper()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                inv = conn.execute(
                    "SELECT * FROM invites WHERE code = ?", (clean_code,)
                ).fetchone()
                if not inv:
                    conn.execute("ROLLBACK")
                    return None, "Инвайт-код не найден."
                if inv["revoked"]:
                    conn.execute("ROLLBACK")
                    return None, "Этот инвайт-код отозван."
                if inv["expires_at"] and inv["expires_at"] < now:
                    conn.execute("ROLLBACK")
                    return None, "Срок действия инвайт-кода истёк."
                if inv["uses_count"] >= inv["max_uses"]:
                    conn.execute("ROLLBACK")
                    return None, "Лимит использований инвайт-кода исчерпан."

                existing = conn.execute(
                    "SELECT id FROM users WHERE username = ?", (username,)
                ).fetchone()
                if existing:
                    conn.execute("ROLLBACK")
                    return None, "Пользователь с таким логином уже существует."

                cur = conn.execute(
                    """
                    INSERT INTO users (username, password_hash, is_admin, created_at, recovery_code_hash, recovery_code_enc)
                    VALUES (?, ?, 0, ?, ?, ?)
                    """,
                    (username, password_hash, now, recovery_code_hash, recovery_code_enc),
                )
                uid = cur.lastrowid
                conn.execute(
                    "UPDATE invites SET uses_count = uses_count + 1 WHERE code = ?",
                    (inv["code"],),
                )
                conn.execute("COMMIT")
                return (
                    {
                        "id": uid,
                        "username": username,
                        "isAdmin": False,
                        "createdAt": now,
                    },
                    None,
                )
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def get_user_by_username(self, username: str) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, username, password_hash, is_admin, created_at, recovery_code_hash, recovery_code_enc
                FROM users WHERE username = ?
                """,
                (username,),
            ).fetchone()
            return dict(row) if row else None

    def get_user_by_id(self, user_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT id, username, password_hash, is_admin, created_at, recovery_code_hash, recovery_code_enc
                FROM users WHERE id = ?
                """,
                (user_id,),
            ).fetchone()
            return dict(row) if row else None

    def list_users(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT u.id, u.username, u.is_admin, u.created_at, s.updated_at
                FROM users u
                LEFT JOIN user_states s ON s.user_id = u.id
                ORDER BY u.is_admin DESC, u.id ASC
                """
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "username": r["username"],
                    "isAdmin": bool(r["is_admin"]),
                    "createdAt": r["created_at"],
                    "lastSyncAt": r["updated_at"],
                }
                for r in rows
            ]

    def update_password(self, user_id: int, new_password_hash: str, keep_token_hash: str | None = None) -> None:
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                conn.execute(
                    "UPDATE users SET password_hash = ? WHERE id = ?",
                    (new_password_hash, user_id),
                )
                if keep_token_hash:
                    conn.execute(
                        "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
                        (user_id, keep_token_hash),
                    )
                else:
                    conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def set_recovery_code(
        self, user_id: int, recovery_code_hash: str, recovery_code_enc: str
    ) -> None:
        with self._connect() as conn:
            conn.execute(
                "UPDATE users SET recovery_code_hash = ?, recovery_code_enc = ? WHERE id = ?",
                (recovery_code_hash, recovery_code_enc, user_id),
            )

    def reset_password_with_recovery(
        self,
        user_id: int,
        new_password_hash: str,
        new_recovery_hash: str,
        new_recovery_enc: str,
    ) -> None:
        """Атомарно обновляет пароль, ротирует резервный код и сбрасывает все старые сессии."""
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            try:
                conn.execute(
                    """
                    UPDATE users
                    SET password_hash = ?, recovery_code_hash = ?, recovery_code_enc = ?
                    WHERE id = ?
                    """,
                    (new_password_hash, new_recovery_hash, new_recovery_enc, user_id),
                )
                conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise

    def delete_user(self, user_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM users WHERE id = ? AND is_admin = 0", (user_id,))
            return cur.rowcount > 0

    def create_session(self, user_id: int, token_hash: str, ttl_days: int) -> str:
        now = utc_now_iso()
        expires = utc_future_iso(ttl_days)
        with self._connect() as conn:
            # Чистим просроченные сессии попутно
            conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
            conn.execute(
                "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                (token_hash, user_id, now, expires),
            )
        return expires

    def get_user_by_session(self, token_hash: str) -> dict[str, Any] | None:
        now = utc_now_iso()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.username, u.is_admin, u.created_at
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ? AND s.expires_at >= ?
                """,
                (token_hash, now),
            ).fetchone()
            if not row:
                return None
            return {
                "id": row["id"],
                "username": row["username"],
                "isAdmin": bool(row["is_admin"]),
                "createdAt": row["created_at"],
            }

    def delete_session(self, token_hash: str) -> None:
        with self._connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))

    def create_invite(
        self,
        created_by: int,
        max_uses: int = 1,
        expires_in_days: int | None = 7,
        note: str = "",
    ) -> dict[str, Any]:
        now = utc_now_iso()
        expires_at = utc_future_iso(expires_in_days) if expires_in_days else None
        clean_note = note.strip()[:80]
        with self._connect() as conn:
            for _ in range(10):
                code = generate_invite_code()
                try:
                    conn.execute(
                        """
                        INSERT INTO invites (code, created_by, note, max_uses, uses_count, created_at, expires_at, revoked)
                        VALUES (?, ?, ?, ?, 0, ?, ?, 0)
                        """,
                        (code, created_by, clean_note, max_uses, now, expires_at),
                    )
                    return {
                        "code": code,
                        "note": clean_note,
                        "maxUses": max_uses,
                        "usesCount": 0,
                        "createdAt": now,
                        "expiresAt": expires_at,
                        "revoked": False,
                    }
                except sqlite3.IntegrityError:
                    continue
        raise RuntimeError("Не удалось сгенерировать уникальный инвайт-код.")

    def list_invites(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT code, note, max_uses, uses_count, created_at, expires_at, revoked
                FROM invites
                ORDER BY created_at DESC
                """
            ).fetchall()
            return [
                {
                    "code": r["code"],
                    "note": r["note"],
                    "maxUses": r["max_uses"],
                    "usesCount": r["uses_count"],
                    "createdAt": r["created_at"],
                    "expiresAt": r["expires_at"],
                    "revoked": bool(r["revoked"]),
                }
                for r in rows
            ]

    def revoke_invite(self, code: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "UPDATE invites SET revoked = 1 WHERE code = ?", (code.strip().upper(),)
            )
            return cur.rowcount > 0

    def get_user_state(self, user_id: int) -> tuple[dict[str, Any] | None, str | None]:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT state_json, updated_at FROM user_states WHERE user_id = ?",
                (user_id,),
            ).fetchone()
            if not row:
                return None, None
            return json.loads(row["state_json"]), row["updated_at"]

    def save_user_state(self, user_id: int, state: dict[str, Any]) -> str:
        now = utc_now_iso()
        serialized = json.dumps(state, ensure_ascii=False, separators=(",", ":"))
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO user_states (user_id, state_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    state_json = excluded.state_json,
                    updated_at = excluded.updated_at
                """,
                (user_id, serialized, now),
            )
        return now
