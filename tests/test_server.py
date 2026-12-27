from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from server.main import create_app


def make_client(tmp_path: Path) -> TestClient:
    app = create_app(db_path=tmp_path / "tracker.db", dist_dir=tmp_path / "dist", cookie_secure=False)
    return TestClient(app)


def test_health_and_robots(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    assert client.get("/api/health").json() == {"status": "ok"}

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

    # 2. Создаём владельца
    res = owner.post("/api/auth/setup", json={"username": "admin_hsr", "password": "password123"})
    assert res.status_code == 201
    assert res.json()["user"]["isAdmin"] is True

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

    # Рабочий инвайт регистрирует друга
    ok_reg = friend.post(
        "/api/auth/register",
        json={"username": "friend1", "password": "friendpass1", "inviteCode": code},
    )
    assert ok_reg.status_code == 201
    assert ok_reg.json()["user"]["isAdmin"] is False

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
