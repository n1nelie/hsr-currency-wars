import {
  Award,
  CheckCircle2,
  Compass,
  DatabaseBackup,
  Languages,
  LayoutGrid,
  Sparkles,
} from 'lucide-react';
import type { ActiveTab, Locale, SeasonData, SeasonStats } from '../types/tracker';

interface HeaderProps {
  season: SeasonData;
  seasons: SeasonData[];
  locale: Locale;
  stats: SeasonStats;
  activeTab: ActiveTab;
  plannedCount: number;
  onSeasonChange: (seasonId: string) => void;
  onLocaleChange: (locale: Locale) => void;
  onTabChange: (tab: ActiveTab) => void;
  onOpenBackup: () => void;
}

export function Header({
  season,
  seasons,
  locale,
  stats,
  activeTab,
  plannedCount,
  onSeasonChange,
  onLocaleChange,
  onTabChange,
  onOpenBackup,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="header-top">
        <div className="brand-block">
          <div className="brand-emblem" aria-hidden="true">
            <Sparkles size={20} />
          </div>
          <div>
            <h1 className="brand-title">Валютные войны — Трекер «Соединений связи»</h1>
            <p className="brand-subtitle">
              <span>Honkai: Star Rail</span>
              {seasons.length > 1 ? (
                <select
                  aria-label="Выбор сезона"
                  className="season-badge"
                  value={season.seasonId}
                  onChange={(e) => onSeasonChange(e.target.value)}
                >
                  {seasons.map((s) => (
                    <option key={s.seasonId} value={s.seasonId}>
                      Сезон {s.seasonNumber}: {s.name[locale]}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="season-badge">
                  Сезон {season.seasonNumber}: {season.name[locale]}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="header-actions">
          <nav className="segmented-control" aria-label="Разделы трекера">
            <button
              type="button"
              className={`seg-btn ${activeTab === 'tracker' ? 'active' : ''}`}
              aria-pressed={activeTab === 'tracker'}
              onClick={() => onTabChange('tracker')}
            >
              <LayoutGrid size={15} />
              <span>Трекер связей</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${activeTab === 'planner' ? 'active' : ''}`}
              aria-pressed={activeTab === 'planner'}
              onClick={() => onTabChange('planner')}
            >
              <Compass size={15} />
              <span>Планировщик</span>
              {plannedCount > 0 && <span className="pill-count">{plannedCount}</span>}
            </button>
          </nav>

          <div className="segmented-control" role="group" aria-label="Язык названий игры">
            <button
              type="button"
              className={`seg-btn ${locale === 'ru' ? 'active' : ''}`}
              aria-pressed={locale === 'ru'}
              title="Официальные русские названия HSR"
              onClick={() => onLocaleChange('ru')}
            >
              <Languages size={14} />
              <span>RU</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${locale === 'en' ? 'active' : ''}`}
              aria-pressed={locale === 'en'}
              title="Официальные английские названия HSR"
              onClick={() => onLocaleChange('en')}
            >
              <span>EN</span>
            </button>
          </div>

          <button type="button" className="icon-btn" onClick={onOpenBackup}>
            <DatabaseBackup size={15} />
            <span>Бэкап</span>
          </button>
        </div>
      </div>

      <div className="stats-strip">
        <div className="stats-metrics">
          <span className="stat-item done">
            <CheckCircle2 size={15} />
            Связи закрыты: <strong>{stats.completedBonds} / {stats.totalBonds}</strong>
          </span>
          <span className="stat-item gold">
            Пороги: <strong>{stats.completedTierTasks} / {stats.totalTierTasks}</strong>
          </span>
          <span className="stat-item rank">
            <Award size={15} />
            {season.rankRequirementName[locale]}+:{' '}
            <strong>{stats.completedRankTasks} / {stats.totalRankTasks}</strong>
          </span>
          <span className="stat-percent">{stats.percent}%</span>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-valuenow={stats.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Общий прогресс Соединений связи"
        >
          <div className="progress-fill" style={{ inlineSize: `${stats.percent}%` }} />
        </div>
      </div>
    </header>
  );
}
