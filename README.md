<div align="center">

<img src="docs/assets/logo-kafka.png" alt="HSR Currency Wars Tracker" width="88" height="88" />

# HSR Currency Wars Tracker

**Персональный оффлайн-трекер «Соединений связи» и планировщик забегов для режима «Валютные войны» в Honkai: Star Rail**

*Все 23 связи Сезона 2 («Путешествие в картину»), 61 персонаж с локальными портретами, умный каскад чекбоксов и подбор пересечений — без таблиц в Excel и лишних вкладок.*

<p align="center"><img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" /> <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" /> <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" /> <img src="https://img.shields.io/badge/Vitest-3-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" /> <img src="https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.12" /> <img src="https://img.shields.io/badge/Season%202-Voyage%20Into%20the%20Canvas-E6C27A?style=flat-square" alt="Season 2" /> <img src="https://img.shields.io/badge/Offline-61%20Avatars-A855F7?style=flat-square" alt="Offline Ready" /></p>

<img src="docs/screenshots/tracker.png" alt="Главный экран трекера «Соединений связи»" width="100%" />

</div>

---

## Зачем нужен этот трекер

В режиме **«Валютные войны»** раздел **«Соединения связи» (Bond Link)** требует активировать десятки порогов связей и отдельно закрывать их на ранге **«Мастер инвестиций и выше»**. В игре неудобно одновременно держать в голове, какие связи ещё не закрыты, какие персонажи принадлежат каждой связи, кто стоит 1–2 монеты на раннем этапе и какие две связи пересекаются по героям.

**HSR Currency Wars Tracker** собирает всё на одном экране: можно открыть рядом с игрой (или на втором мониторе), в один клик отмечать закрытые пороги и сразу подбирать оптимальные связки на следующий забег.

---

## Интерфейс

<table>
  <tr>
    <td width="63%" valign="top">
      <img src="docs/screenshots/planner.png" alt="Планировщик забега и пересечения связей" />
      <p align="center"><sub><b>Планировщик забега:</b> топ пересечений незакрытых связей, общие персонажи с бейджами <code>×2</code>, пробный отряд до 10 слотов и учёт Эмблем</sub></p>
    </td>
    <td width="37%" valign="top">
      <img src="docs/screenshots/narrow.png" alt="Узкий режим для второго монитора" />
      <p align="center"><sub><b>Узкий режим (720px):</b> адаптивная сетка для второго монитора или половины экрана рядом с игрой</sub></p>
    </td>
  </tr>
</table>

---

## Ключевые возможности

### Учёт «Соединений связи»
* **Все 23 официальные связи Сезона 2:** 11 **Направлений** и 12 **Фракций** (67 внутриигровых заданий).
* **Точные чекбоксы:** отдельные галочки для каждого требуемого порога (например, `Комбо-4`, `Комбо-6`, `Гильдия Звездограда 3★-2 / 3★-4`) и выделенный чекбокс ранга **«Мастер инвестиций+»**.
* **Умный каскад галочек:** отметка старшего порога или ранга автоматически подхватывает младшие пороги; повторный клик при миссклике сразу откатывает связанные отметки.
* **Цветовые статусы прогресса:** кнопка `✓ X/3` наглядно показывает состояние связи — нейтральный (`0/3`), янтарный (в процессе), аметистовый (все пороги готовы, остался только ранг) и изумрудно-зелёный (закрыто полностью).

### Персонажи, Эмблемы и поиск
* **61 локальный портрет:** аватарки хранятся прямо в `public/images/characters/` — интерфейс открывается мгновенно и работает полностью оффлайн.
* **Вся информация на карточке:** стоимость в монетах (`1–5` с цветовой рамкой редкости), позиция (`Поле` / `Вне поля` / `Поле / Вне`) и кликабельные теги остальных связей героя.
* **Подсветка требований с Эмблемами:** помечает пороги, недостижимые без Эмблемы (`8✦`, `10✦`), и предупреждает, если для закрытия нужен полный состав пула или Эмблема.
* **Двуязычный поиск и фильтры:** поиск понимает одновременно официальные русские и английские названия связей и персонажей; есть переключатель `RU / EN`, фильтр **«Без ранга»** и **«Скрыть закрытые»**.

### Планировщик забега и бэкап
* **Топ пересечений:** автоматически находит пары незакрытых связей с максимальным числом общих героев, чтобы закрывать сразу несколько наград за один забег.
* **Пробный отряд:** интерактивный набор до 10 слотов + счётчики Эмблем с мгновенным расчётом закрываемых порогов.
* **Автосохранение и бэкап:** прогресс хранится в `localStorage` с привязкой к сезону (архитектура готова под будущие сезоны), доступны экспорт/импорт JSON и безопасный сброс.

---

## Быстрый старт

Требуется **Node.js 20+** (проверено на Node.js 26 / npm 11).

| ОС / Оболочка | Установка и запуск |
| :--- | :--- |
| **Windows (PowerShell)** *(если заблокирован `npm.ps1`)* | `npm.cmd install` → `npm.cmd run dev` |
| **macOS / Linux / Git Bash** | `npm install` → `npm run dev` |

После запуска откройте в браузере `http://localhost:5173/`.

### Основные команды

| Команда | Что делает |
| :--- | :--- |
| `npm run dev` | Запуск локального сервера Vite с HMR |
| `npm run test` | Запуск юнит-тестов Vitest (целостность данных, каскад, эмблемы, пересечения) |
| `npm run build` | Проверка типов (`tsc -b`) и сборка статики в `dist/` (`base: './'` — готово под GitHub Pages) |
| `npm run preview` | Предпросмотр собранного production-бандла |
| `npm run sync-data` | Обновление `season2.json` и аватарок через Python 3.12+ (только stdlib) |

---

## Структура проекта

```text
hsr-currency-wars/
├── docs/
│   ├── assets/logo-kafka.png     # Мини-логотип проекта
│   └── screenshots/              # Скриншоты интерфейса для README
├── public/
│   ├── favicon.png               # Иконка вкладки браузера
│   └── images/characters/        # 61 локальный портрет персонажей (*.png)
├── scripts/
│   └── sync_game_data.py         # Синхронизация данных и аватарок (Python stdlib)
├── src/
│   ├── components/               # Header, FilterBar, BondCard, CharacterTile, RunPlanner, BackupDialog
│   ├── data/seasons/             # season2.json + реестр сезонов index.ts
│   ├── hooks/                    # useTrackerState.ts (localStorage + export/import)
│   ├── styles/                   # tokens.css, global.css (тёмная космическая тема HSR)
│   ├── types/                    # tracker.ts
│   └── utils/                    # bondMetrics.ts + bondMetrics.test.ts
├── index.html
├── package.json
└── vite.config.ts
```

---

## Источники игровых данных

Скрипт [`scripts/sync_game_data.py`](scripts/sync_game_data.py) при необходимости обновляет таблицы и портреты из открытых баз сообщества:
* [DimbreathBot/TurnBasedGameData](https://github.com/DimbreathBot/TurnBasedGameData) — таблицы `GridFight*` и официальные локализации `TextMapRU` / `TextMapEN`.
* [Mar-7th/StarRailRes](https://github.com/Mar-7th/StarRailRes) — иконки и портреты персонажей.

---

*Неофициальный фанатский инструмент для личного использования. Honkai: Star Rail и все игровые материалы принадлежат HoYoverse / COGNOSPHERE.*
