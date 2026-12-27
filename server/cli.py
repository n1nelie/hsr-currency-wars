#!/usr/bin/env python3
"""
CLI-утилиты администрирования для VPS / Docker:
  docker exec -it hsr-currency-wars python -m server.cli list-users
  docker exec -it hsr-currency-wars python -m server.cli reset-password <логин>
"""

from __future__ import annotations

import argparse
import getpass
import sys

from .config import load_settings
from .db import Database
from .security import hash_password


def cmd_list_users(db: Database) -> int:
    users = db.list_users()
    if not users:
        print("Пользователей пока нет.")
        return 0
    for u in users:
        role = "owner" if u["isAdmin"] else "user"
        print(f"#{u['id']}  {u['username']:<24}  [{role}]  created={u['createdAt']}  sync={u['lastSyncAt'] or '-'}")
    return 0


def cmd_reset_password(db: Database, username: str, password: str | None) -> int:
    row = db.get_user_by_username(username.strip())
    if not row:
        print(f"Ошибка: пользователь '{username}' не найден.", file=sys.stderr)
        return 1

    new_pw = password
    if not new_pw:
        new_pw = getpass.getpass(f"Новый пароль для {row['username']} (мин. 6 символов): ")
        confirm = getpass.getpass("Повторите новый пароль: ")
        if new_pw != confirm:
            print("Ошибка: пароли не совпадают.", file=sys.stderr)
            return 1

    if len(new_pw) < 6:
        print("Ошибка: пароль должен быть не короче 6 символов.", file=sys.stderr)
        return 1

    db.update_password(row["id"], hash_password(new_pw))
    print(f"Пароль для '{row['username']}' успешно обновлён, все старые сессии сброшены.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Администрирование HSR Currency Wars Tracker")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("list-users", help="Показать список пользователей")

    p_reset = sub.add_parser("reset-password", help="Сбросить пароль пользователя")
    p_reset.add_argument("username", help="Логин пользователя")
    p_reset.add_argument("--password", default=None, help="Новый пароль (опционально, иначе запросит скрыто)")

    args = parser.parse_args()
    settings = load_settings()
    db = Database(settings.db_path)

    if args.command == "list-users":
        return cmd_list_users(db)
    if args.command == "reset-password":
        return cmd_reset_password(db, args.username, args.password)
    return 1


if __name__ == "__main__":
    sys.exit(main())
