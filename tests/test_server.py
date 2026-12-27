from __future__ import annotations

import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

from server.main import create_app


def make_client(tmp_path: Path) -> TestClient:
    app = create_app(db_path=tmp_path / "tracker.db", dist_dir=tmp_path / "dist", cookie_secure=False)
    return TestClient(app)


def test_health_and_security_headers(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    health = client.get("/api/health")
    assert health.json() == {"status": "ok"}
    assert health.headers["cache-control"] == "no-store"
    assert "frame-ancestors 'none'" in health.headers["content-security-policy"]
    assert health.headers["x-content-type-options"] == "nosniff"

    robots = client.get("/robots.txt")
    assert robots.status_code == 200
    assert "Disallow: /" in robots.text
    assert robots.headers["x-robots-tag"] == "noindex, nofollow"


def test_setup_owner_invites_and_isolated_state(tmp_path: Path) -> None:
    app = create_app(db_path=tmp_path / "tracker.db", dist_dir=tmp_path / "dist", cookie_secure=False)
    owner = TestClient(app)
    friend = TestClient(app)

    # 1. Изначально пользователей нет -> needsSetup == True
    st = owner.get("/api/auth/status").json()
    assert st["needsSetup"] is True
    assert st["user"] is None

    # 2. Создаём владельца -> сразу выдаётся резервный код
    res = owner.post("/api/auth/setup", json={"username": "admin_hsr", "password": "password123"})
    assert res.status_code == 201
    assert res.json()["user"]["isAdmin"] is True
    owner_recovery = res.json()["recoveryCode"]
    assert owner_recovery.startswith("REC-")

    # Владелец может посмотреть свой резервный код в аккаунте
    rec_view = owner.get("/api/auth/recovery-code")
    assert rec_view.status_code == 200
    assert rec_view.headers["cache-control"] == "no-store"
    assert rec_view.json() == {"recoveryCode": owner_recovery, "decryptable": True}

    # Повторный setup запрещён
    dup = friend.post("/api/auth/setup", json={"username": "hacker", "password": "password123"})
    assert dup.status_code == 403

    # 3. Сохраняем прогресс владельца
    owner_state = {
        "version": 1,
        "activeSeasonId": "s2-voyage-into-the-canvas",
        "locale": "ru",
        "completedTasks": {"s2-voyage-into-the-canvas": {"7300301": True}},
        "plannedBonds": {},
        "plannedSquad": {},
        "plannedEmblems": {},
    }
    put_res = owner.put("/api/state", json={"state": owner_state})
    assert put_res.status_code == 200
    assert owner.get("/api/state").json()["state"] == owner_state

    # 4. Владелец создаёт одноразовый инвайт-код для друга
    inv_res = owner.post("/api/admin/invites", json={"maxUses": 1, "expiresInDays": 7, "note": "Для друга"})
    assert inv_res.status_code == 201
    code = inv_res.json()["invite"]["code"]
    assert code.startswith("HSR-")

    # Неверный инвайт не работает
    bad_reg = friend.post(
        "/api/auth/register",
        json={"username": "friend1", "password": "friendpass1", "inviteCode": "HSR-0000-0000"},
    )
    assert bad_reg.status_code == 400

    # Рабочий инвайт регистрирует друга и возвращает резервный код
    ok_reg = friend.post(
        "/api/auth/register",
        json={"username": "friend1", "password": "friendpass1", "inviteCode": code},
    )
    assert ok_reg.status_code == 201
    assert ok_reg.json()["user"]["isAdmin"] is False
    friend_recovery = ok_reg.json()["recoveryCode"]
    assert friend_recovery.startswith("REC-")

    # Повторное использование одноразового инвайта запрещено
    third = TestClient(app)
    reuse = third.post(
        "/api/auth/register",
        json={"username": "friend2", "password": "friendpass2", "inviteCode": code},
    )
    assert reuse.status_code == 400

    # 5. Прогресс друга полностью изолирован и у него нет доступа к админке
    assert friend.get("/api/state").json()["state"] is None
    assert friend.get("/api/admin/invites").status_code == 403

    # 6. Смена пароля и повторный вход
    pw_res = friend.post(
        "/api/auth/password",
        json={"currentPassword": "friendpass1", "newPassword": "newfriendpass2"},
    )
    assert pw_res.status_code == 200
    friend.post("/api/auth/logout")
    assert friend.get("/api/state").status_code == 401

    assert (
        friend.post("/api/auth/login", json={"username": "friend1", "password": "friendpass1"}).status_code
        == 401
    )
    assert (
        friend.post("/api/auth/login", json={"username": "friend1", "password": "newfriendpass2"}).status_code
        == 200
    )

    # 7. Владелец видит список пользователей и может удалить обычного пользователя
    users = owner.get("/api/admin/users").json()["users"]
    assert len(users) == 2
    friend_id = next(u["id"] for u in users if u["username"] == "friend1")
    assert owner.delete(f"/api/admin/users/{friend_id}").status_code == 200
    assert len(owner.get("/api/admin/users").json()["users"]) == 1


def test_recovery_code_view_regenerate_and_password_reset(tmp_path: Path) -> None:
    app = create_app(db_path=tmp_path / "tracker.db", dist_dir=tmp_path / "dist", cookie_secure=False)
    device_a = TestClient(app)
    device_b = TestClient(app)

    setup = device_a.post("/api/auth/setup", json={"username": "kafka", "password": "oldpassword"})
    assert setup.status_code == 201
    code_v1 = setup.json()["recoveryCode"]

    # Перегенерация резервного кода в аккаунте
    regen = device_a.post("/api/auth/recovery-code/regenerate")
    assert regen.status_code == 200
    code_v2 = regen.json()["recoveryCode"]
    assert code_v2 != code_v1
    assert device_a.get("/api/auth/recovery-code").json()["recoveryCode"] == code_v2

    # Старый код v1 больше не подходит
    bad_reset = device_b.post(
        "/api/auth/reset-password",
        json={"username": "kafka", "recoveryCode": code_v1, "newPassword": "brandnewpassword"},
    )
    assert bad_reset.status_code == 400

    # Актуальный код v2 срабатывает даже в нижнем регистре и без дефисов
    normalized_input = code_v2.lower().replace("-", "")
    ok_reset = device_b.post(
        "/api/auth/reset-password",
        json={"username": "kafka", "recoveryCode": normalized_input, "newPassword": "brandnewpassword"},
    )
    assert ok_reset.status_code == 200
    code_v3 = ok_reset.json()["recoveryCode"]
    assert code_v3.startswith("REC-")
    assert code_v3 != code_v2

    # Старая сессия на device_a должна быть сброшена
    assert device_a.get("/api/state").status_code == 401
    # Новая сессия на device_b уже активна и видит обновлённый код v3
    assert device_b.get("/api/auth/recovery-code").json()["recoveryCode"] == code_v3

    # Использованный код v2 больше не работает
    reuse_v2 = device_a.post(
        "/api/auth/reset-password",
        json={"username": "kafka", "recoveryCode": code_v2, "newPassword": "anotherpassword"},
    )
    assert reuse_v2.status_code == 400

    # Вход с новым паролем работает, со старым — нет
    assert (
        device_a.post("/api/auth/login", json={"username": "kafka", "password": "oldpassword"}).status_code
        == 401
    )
    assert (
        device_a.post("/api/auth/login", json={"username": "kafka", "password": "brandnewpassword"}).status_code
        == 200
    )


def test_migration_from_v110_schema_auto_issues_recovery_code(tmp_path: Path) -> None:
    """Проверяет мягкую миграцию старой БД v1.1.0 без колонок recovery_code_*."""
    from server.security import hash_password

    db_path = tmp_path / "legacy.db"
    conn = sqlite3.connect(db_path)
    conn.executescript(
        """
        CREATE TABLE users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            is_admin INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        """
    )
    conn.execute(
        "INSERT INTO users (username, password_hash, is_admin, created_at) VALUES (?, ?, 1, '2026-01-01T00:00:00Z')",
        ("legacy_owner", hash_password("legacypass")),
    )
    conn.commit()
    conn.close()

    app = create_app(db_path=db_path, dist_dir=tmp_path / "dist", cookie_secure=False)
    client = TestClient(app)

    login = client.post("/api/auth/login", json={"username": "legacy_owner", "password": "legacypass"})
    assert login.status_code == 200

    rec = client.get("/api/auth/recovery-code")
    assert rec.status_code == 200
    body = rec.json()
    assert body["decryptable"] is True
    assert body["recoveryCode"].startswith("REC-")
