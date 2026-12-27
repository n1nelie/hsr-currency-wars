import { Search, X } from 'lucide-react';
import type { CategoryFilter, StatusFilter } from '../types/tracker';

interface FilterBarProps {
  searchQuery: string;
  categoryFilter: CategoryFilter;
  statusFilter: StatusFilter;
  hideCompleted: boolean;
  shownCount: number;
  totalCount: number;
  onSearchChange: (val: string) => void;
  onCategoryChange: (cat: CategoryFilter) => void;
  onStatusChange: (status: StatusFilter) => void;
  onHideCompletedChange: (hide: boolean) => void;
}

export function FilterBar({
  searchQuery,
  categoryFilter,
  statusFilter,
  hideCompleted,
  shownCount,
  totalCount,
  onSearchChange,
  onCategoryChange,
  onStatusChange,
  onHideCompletedChange,
}: FilterBarProps) {
  return (
    <section className="filter-bar" aria-label="Фильтры и поиск связей">
      <div className="search-wrap">
        <Search size={16} className="search-icon" aria-hidden="true" />
        <input
          type="search"
          className="search-input"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Поиск связи или персонажа (RU / EN)..."
          aria-label="Поиск по названию связи или персонажа на русском и английском"
        />
        {searchQuery && (
          <button
            type="button"
            className="search-clear"
            onClick={() => onSearchChange('')}
            aria-label="Очистить поиск"
          >
            <X size={15} />
          </button>
        )}
      </div>

      <div className="filter-pills" role="group" aria-label="Категория связей">
        {(
          [
            ['all', 'Все'],
            ['school', 'Направления'],
            ['faction', 'Фракции'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            className={`pill-btn ${categoryFilter === val ? 'active' : ''}`}
            aria-pressed={categoryFilter === val}
            onClick={() => onCategoryChange(val)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="filter-pills" role="group" aria-label="Статус выполнения">
        <button
          type="button"
          className={`pill-btn ${statusFilter === 'all' ? 'active' : ''}`}
          aria-pressed={statusFilter === 'all'}
          onClick={() => onStatusChange('all')}
        >
          Любой статус
        </button>
        <button
          type="button"
          className={`pill-btn ${statusFilter === 'incomplete' ? 'active' : ''}`}
          aria-pressed={statusFilter === 'incomplete'}
          onClick={() => onStatusChange('incomplete')}
        >
          Незавершённые
        </button>
        <button
          type="button"
          className={`pill-btn ${statusFilter === 'missing_rank' ? 'active-rank' : ''}`}
          aria-pressed={statusFilter === 'missing_rank'}
          onClick={() => onStatusChange('missing_rank')}
        >
          Без ранга
        </button>
        <button
          type="button"
          className={`pill-btn ${statusFilter === 'completed' ? 'active' : ''}`}
          aria-pressed={statusFilter === 'completed'}
          onClick={() => onStatusChange('completed')}
        >
          Закрытые
        </button>
      </div>

      <label className="hide-done-label">
        <input
          type="checkbox"
          className="cw-checkbox done-cb"
          checked={hideCompleted}
          onChange={(e) => onHideCompletedChange(e.target.checked)}
        />
        <span>
          Скрыть закрытые ({shownCount}/{totalCount})
        </span>
      </label>
    </section>
  );
}
