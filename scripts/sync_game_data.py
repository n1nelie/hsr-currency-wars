#!/usr/bin/env python3
"""
Синхронизация официальных данных Honkai: Star Rail — «Валютные войны» (Сезон 2: «Путешествие в картину»)
из репозиториев DimbreathBot/TurnBasedGameData и Mar-7th/StarRailRes.

Использует только стандартную библиотеку Python 3.12+.
Результат:
  - src/data/seasons/season2.json
  - public/images/characters/{avatarId}.png
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import gzip
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT_DIR / "src" / "data" / "seasons" / "season2.json"
AVATAR_DIR = ROOT_DIR / "public" / "images" / "characters"

TBGD_BASE = "https://raw.githubusercontent.com/DimbreathBot/TurnBasedGameData/main/"
SRRES_BASE = "https://raw.githubusercontent.com/Mar-7th/StarRailRes/master/"

SEASON_NUMBER = 2
SEASON_ID = "s2-voyage-into-the-canvas"

# Запасные названия для особых юнитов, которых нет в стандартном AvatarConfig.json
SPECIAL_AVATAR_NAMES: dict[int, dict[str, str]] = {
    6042: {"ru": "Пом-Пом", "en": "Pom-Pom"},
}

# Запасной путь к иконке для особых юнитов в StarRailRes (например, Пом-Пом)
SPECIAL_AVATAR_ICONS: dict[int, list[str]] = {
    6042: [
        "icon/avatar/UI_Message_Contacts_Pam.png",
        "icon/character/6042.png",
    ],
}

TAG_RE = re.compile(r"</?(?:unbreak|color[^>]*|i|b|size[^>]*)>", re.IGNORECASE)


def fetch_bytes(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "hsr-currency-wars-tracker-sync/1.0",
            "Accept-Encoding": "gzip",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        if resp.headers.get("Content-Encoding") == "gzip":
            raw = gzip.decompress(raw)
        return raw


def fetch_json(url: str, timeout: int = 60) -> Any:
    return json.loads(fetch_bytes(url, timeout=timeout).decode("utf-8"))


def clean_text(text: str) -> str:
    return TAG_RE.sub("", text).replace("\\n", " ").strip()


def resolve_text(hash_obj: Any, tm: dict[str, str]) -> str:
    if isinstance(hash_obj, dict):
        h = hash_obj.get("Hash")
    else:
        h = hash_obj
    if h is None:
        return ""
    return clean_text(tm.get(str(h), ""))


def map_position(raw_pos: str | None) -> str:
    if raw_pos == "Front":
        return "front"
    if raw_pos == "Back":
        return "back"
    # В ExcelOutput отсутствие FrontBackType означает универсальную позицию (Поле и вне поля)
    return "flex"


def parse_threshold(ru_title: str, en_title: str, is_star_rule: bool) -> int:
    if is_star_rule:
        m = re.search(r"3★-(\d+)", ru_title)
        if m:
            return int(m.group(1))
        m_en = re.search(r"(\d+)\s+3-Star", en_title, re.IGNORECASE)
        if m_en:
            return int(m_en.group(1))
    m_ru = re.search(r"-(\d+)(?:\s|$)", ru_title)
    if m_ru:
        return int(m_ru.group(1))
    m_en = re.search(r"Activate[s]?\s+(\d+)\b", en_title, re.IGNORECASE)
    if m_en:
        return int(m_en.group(1))
    return 0


def build_short_label(
    kind: str,
    threshold: int,
    bond_name: dict[str, str],
    is_star_rule: bool,
) -> dict[str, str]:
    if is_star_rule:
        tier_ru = f"3★-{threshold}"
        tier_en = f"{threshold}× 3★"
    else:
        tier_ru = f"{bond_name['ru']}-{threshold}"
        tier_en = f"{threshold} {bond_name['en']}"

    if kind == "rank":
        suffix_ru = f"3★-{threshold}" if is_star_rule else str(threshold)
        suffix_en = f"{threshold}× 3★" if is_star_rule else str(threshold)
        return {
            "ru": f"Мастер инвестиций+ ({suffix_ru})",
            "en": f"Inv. Master+ ({suffix_en})",
        }
    return {"ru": tier_ru, "en": tier_en}


def download_avatar(avatar_id: int) -> tuple[int, bool]:
    target = AVATAR_DIR / f"{avatar_id}.png"
    if target.exists() and target.stat().st_size > 0:
        return avatar_id, True

    candidate_paths = SPECIAL_AVATAR_ICONS.get(avatar_id, [f"icon/character/{avatar_id}.png"])
    for rel_path in candidate_paths:
        url = SRRES_BASE + rel_path
        try:
            data = fetch_bytes(url, timeout=30)
            if data[:8] == b"\x89PNG\r\n\x1a\n":
                target.write_bytes(data)
                return avatar_id, True
        except urllib.error.HTTPError:
            continue
        except Exception:
            continue
    return avatar_id, False


def main() -> int:
    print("[1/4] Загрузка таблиц TurnBasedGameData (Сезон 2)...")
    shows_all = fetch_json(TBGD_BASE + "ExcelOutput/GridFightSeasonTraitShow.json")
    traits_all = fetch_json(TBGD_BASE + "ExcelOutput/GridFightTraitBasicInfo.json")
    layers_all = fetch_json(TBGD_BASE + "ExcelOutput/GridFightTraitLayer.json")
    roles_all = fetch_json(TBGD_BASE + "ExcelOutput/GridFightRoleBasicInfo.json")
    equip_all = fetch_json(TBGD_BASE + "ExcelOutput/GridFightEquipment.json")
    quests_all = fetch_json(TBGD_BASE + "ExcelOutput/QuestData.json")
    avatars_all = fetch_json(TBGD_BASE + "ExcelOutput/AvatarConfig.json")

    print("[2/4] Загрузка словарей TextMap (RU + EN)...")
    tm_ru: dict[str, str] = fetch_json(TBGD_BASE + "TextMap/TextMapRU_0.json")
    tm_ru.update(fetch_json(TBGD_BASE + "TextMap/TextMapRU_1.json"))
    tm_en: dict[str, str] = fetch_json(TBGD_BASE + "TextMap/TextMapEN.json")

    # Загружаем StarRailRes персонажей для аккуратного фоллбэка имён
    sr_ru = fetch_json(SRRES_BASE + "index_new/ru/characters.json")
    sr_en = fetch_json(SRRES_BASE + "index_new/en/characters.json")

    traits_by_id = {t["ID"]: t for t in traits_all}
    quests_by_id = {q["QuestID"]: q for q in quests_all}
    avatars_by_id = {a["AvatarID"]: a for a in avatars_all}

    layers_by_trait: dict[int, list[int]] = {}
    for layer in layers_all:
        layers_by_trait.setdefault(layer["TraitID"], []).append(layer["Layer"])
    for tid in layers_by_trait:
        layers_by_trait[tid] = sorted(set(layers_by_trait[tid]))

    # Определяем, для каких связей Сезона 2 существуют Эмблемы (OriginEmblem / ClassEmblem / AddTraitLayer)
    emblem_trait_ids: set[int] = set()
    for eq in equip_all:
        if eq.get("EquipCategory") == "Emblem" or eq.get("EquipFunc") in (
            "OriginEmblem",
            "ClassEmblem",
            "AddTraitLayer",
        ):
            for param in eq.get("EquipFuncParamList", []):
                if isinstance(param, int):
                    emblem_trait_ids.add(param)
                elif isinstance(param, str) and param.isdigit():
                    emblem_trait_ids.add(int(param))

    s2_shows = [s for s in shows_all if s.get("SeasonID") == SEASON_NUMBER]
    show_trait_ids = {s["TraitID"] for s in s2_shows}

    # Собираем и дедуплицируем персонажей Сезона 2 по AvatarID (например, 3 формы Ахи 1511)
    s2_roles = [r for r in roles_all if r.get("SeasonID") == SEASON_NUMBER and r.get("IsInPool", True)]
    grouped_roles: dict[int, list[dict[str, Any]]] = {}
    for r in s2_roles:
        grouped_roles.setdefault(r["AvatarID"], []).append(r)

    characters: dict[str, dict[str, Any]] = {}
    for avatar_id, entries in sorted(grouped_roles.items()):
        costs = sorted({int(e.get("Rarity", 1)) for e in entries})
        base_cost = costs[-1]  # берём максимальную (финальную) стоимость для сортировки, а диапазон пишем в costLabel
        cost_label = f"{costs[0]}–{costs[-1]}" if len(costs) > 1 else None

        positions = {map_position(e.get("FrontBackType")) for e in entries}
        position = "flex" if len(positions) > 1 or "flex" in positions else next(iter(positions))

        all_trait_ids: list[int] = []
        for e in entries:
            for tid in e.get("TraitList", []):
                if tid not in all_trait_ids:
                    all_trait_ids.append(tid)

        bond_ids = [tid for tid in all_trait_ids if tid in show_trait_ids]
        extra_bond_names: list[dict[str, str]] = []
        for tid in all_trait_ids:
            if tid not in show_trait_ids and tid in traits_by_id:
                t = traits_by_id[tid]
                ru_n = resolve_text(t.get("TraitName"), tm_ru)
                en_n = resolve_text(t.get("TraitName"), tm_en)
                if ru_n or en_n:
                    extra_bond_names.append({"ru": ru_n or en_n, "en": en_n or ru_n})

        # Определяем имя персонажа (RU + EN)
        if avatar_id in SPECIAL_AVATAR_NAMES:
            name_ru = SPECIAL_AVATAR_NAMES[avatar_id]["ru"]
            name_en = SPECIAL_AVATAR_NAMES[avatar_id]["en"]
        else:
            av = avatars_by_id.get(avatar_id, {})
            name_ru = resolve_text(av.get("AvatarName"), tm_ru)
            name_en = resolve_text(av.get("AvatarName"), tm_en)
            if not name_ru or "{NICKNAME}" in name_ru:
                sr_name_ru = sr_ru.get(str(avatar_id), {}).get("name", "")
                name_ru = "Первопроходец" if ("{NICKNAME}" in sr_name_ru or not sr_name_ru) else sr_name_ru
            if not name_en or "{NICKNAME}" in name_en:
                sr_name_en = sr_en.get(str(avatar_id), {}).get("name", "")
                name_en = "Trailblazer" if ("{NICKNAME}" in sr_name_en or not sr_name_en) else sr_name_en

        characters[str(avatar_id)] = {
            "avatarId": avatar_id,
            "name": {"ru": name_ru, "en": name_en},
            "cost": base_cost,
            **({"costLabel": cost_label} if cost_label else {}),
            "position": position,
            "bondIds": bond_ids,
            "extraBondNames": extra_bond_names,
            "hasLocalImage": False,
        }

    print(f"[3/4] Скачивание локальных аватарок ({len(characters)} персонажей)...")
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    downloaded_count = 0
    missing_avatars: list[int] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(download_avatar, int(aid)) for aid in characters.keys()]
        for fut in concurrent.futures.as_completed(futures):
            aid, ok = fut.result()
            characters[str(aid)]["hasLocalImage"] = ok
            if ok:
                downloaded_count += 1
            else:
                missing_avatars.append(aid)

    print("[4/4] Сборка итогового season2.json...")
    bonds: list[dict[str, Any]] = []
    for show in sorted(
        s2_shows,
        key=lambda x: (
            0 if traits_by_id[x["TraitID"]].get("TraitType") == "Class" else 1,
            x.get("Priority", 999),
        ),
    ):
        tid = show["TraitID"]
        trait = traits_by_id[tid]
        category = "school" if trait.get("TraitType") == "Class" else "faction"
        bond_name = {
            "ru": resolve_text(trait.get("TraitName"), tm_ru),
            "en": resolve_text(trait.get("TraitName"), tm_en),
        }

        tasks: list[dict[str, Any]] = []
        is_star_rule = False

        for kind, qids in [
            ("tier", show.get("QuestList", [])),
            ("rank", show.get("StandardQuestList", [])),
        ]:
            for qid in qids:
                q = quests_by_id.get(qid, {})
                ru_title = resolve_text(q.get("QuestTitle"), tm_ru)
                en_title = resolve_text(q.get("QuestTitle"), tm_en)
                if "3★" in ru_title or "3-Star" in en_title:
                    is_star_rule = True
                threshold = parse_threshold(ru_title, en_title, is_star_rule)
                tasks.append(
                    {
                        "id": str(qid),
                        "kind": kind,
                        "threshold": threshold,
                        "shortLabel": build_short_label(kind, threshold, bond_name, is_star_rule),
                        "fullTitle": {"ru": ru_title, "en": en_title},
                    }
                )

        # Персонажи этой связи, отсортированные по стоимости (1 -> 5), затем по имени RU
        member_ids = [
            int(aid)
            for aid, c in characters.items()
            if tid in c["bondIds"]
        ]
        member_ids.sort(key=lambda aid: (characters[str(aid)]["cost"], characters[str(aid)]["name"]["ru"]))

        all_tiers = layers_by_trait.get(tid, [])
        if is_star_rule:
            # Для Гильдии Звездограда пороги в UI считаются по числу 3★-юнитов (2 / 4 / 6)
            all_tiers = sorted({*all_tiers, *(t["threshold"] for t in tasks if t["threshold"] > 0)})

        bonds.append(
            {
                "id": tid,
                "category": category,
                "priority": show.get("Priority", 0),
                "name": bond_name,
                "allTiers": all_tiers,
                "hasEmblem": tid in emblem_trait_ids,
                **({"isSpecialStarRule": True} if is_star_rule else {}),
                "tasks": tasks,
                "characterIds": member_ids,
            }
        )

    payload = {
        "seasonId": SEASON_ID,
        "seasonNumber": SEASON_NUMBER,
        "name": {
            "ru": "Путешествие в картину",
            "en": "Voyage Into the Canvas",
        },
        "rankRequirementName": {
            "ru": "Мастер инвестиций",
            "en": "Investment Master",
        },
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "bonds": bonds,
        "characters": characters,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    total_tasks = sum(len(b["tasks"]) for b in bonds)
    emblem_count = sum(1 for b in bonds if b["hasEmblem"])
    print("\n=== Синхронизация завершена ===")
    print(f"Файл данных: {OUT_JSON}")
    print(f"Связей: {len(bonds)} (Школ: {sum(1 for b in bonds if b['category'] == 'school')}, Фракций: {sum(1 for b in bonds if b['category'] == 'faction')})")
    print(f"Всего чекбоксов-заданий: {total_tasks}")
    print(f"Связей с Эмблемой: {emblem_count}")
    print(f"Уникальных персонажей: {len(characters)}")
    print(f"Скачано аватарок: {downloaded_count}/{len(characters)} (отсутствуют: {missing_avatars})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
