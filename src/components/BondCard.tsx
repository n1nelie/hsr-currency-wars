import { Award, Check, Compass, ShieldAlert, Sparkles, Star } from 'lucide-react';
import type { BondInfo, CharacterInfo, Locale } from '../types/tracker';
import { getBondCompletion, getEmblemAnalysis } from '../utils/bondMetrics';
import { CharacterTile } from './CharacterTile';

interface BondCardProps {
  bond: BondInfo;
  locale: Locale;
  characters: Record<string, CharacterInfo>;
  bondsById: Record<number, BondInfo>;
  completedMap: Record<string, boolean>;
  isPlanned: boolean;
  isHighlighted: boolean;
  onToggleTask: (bond: BondInfo, taskId: string) => void;
  onToggleAllBondTasks: (taskIds: string[], nextDone: boolean) => void;
  onTogglePlanned: (bondId: number) => void;
  onJumpToBond: (bondId: number) => void;
}

export function BondCard({
  bond,
  locale,
  characters,
  bondsById,
  completedMap,
  isPlanned,
  isHighlighted,
  onToggleTask,
  onToggleAllBondTasks,
  onTogglePlanned,
  onJumpToBond,
}: BondCardProps) {
  const completion = getBondCompletion(bond, completedMap);
  const emblem = getEmblemAnalysis(bond);
  const allDone = completion.status === 'completed';

  // Визуальное состояние кнопки прогресса: пусто / в процессе / все пороги (остался ранг) / полностью закрыто
  const progressState = allDone
    ? 'state-done'
    : completion.completedCount === 0
      ? 'state-empty'
      : completion.tierCompletedCount === completion.tierTotalCount && !completion.isRankCompleted
        ? 'state-rank-left'
        : 'state-partial';
  const progressPct =
    completion.totalCount > 0
      ? Math.round((completion.completedCount / completion.totalCount) * 100)
      : 0;

  const primaryName = bond.name[locale];
  const secondaryName = locale === 'ru' ? bond.name.en : bond.name.ru;

  return (
    <article
      id={`bond-${bond.id}`}
      className={`bond-card ${allDone ? 'is-completed' : ''} ${isHighlighted ? 'is-highlighted' : ''}`}
    >
      <header className="bond-card-head">
        <div className="bond-title-group">
          <div className="bond-title-row">
            <span className={`cat-badge ${bond.category}`}>
              {bond.category === 'school' ? 'Направление' : 'Фракция'}
            </span>
            <h2 className="bond-name">{primaryName}</h2>
            {secondaryName && secondaryName !== primaryName && (
              <span className="bond-alt-name">{secondaryName}</span>
            )}
          </div>

          <div className="bond-meta-row">
            <span>{bond.characterIds.length} перс.</span>

            {bond.allTiers.length > 0 && (
              <span className="tier-ladder" title="Пороги активации связи (жёлтым отмечены пороги с Эмблемой)">
                {bond.allTiers.map((tier, idx) => {
                  const needsEmblem = emblem.tiersRequiringEmblem.includes(tier);
                  return (
                    <span key={tier}>
                      {idx > 0 && ' / '}
                      <span className={`tier-pip ${needsEmblem ? 'needs-emblem' : ''}`}>
                        {bond.isSpecialStarRule ? `3★-${tier}` : tier}
                        {needsEmblem ? '✦' : ''}
                      </span>
                    </span>
                  );
                })}
              </span>
            )}

            {bond.isSpecialStarRule && (
              <span className="emblem-badge" title="Для активации требуются 3★-персонажи этой фракции">
                <Star size={12} aria-hidden="true" />
                Нужны 3★ юниты
              </span>
            )}

            {emblem.questRequiresEmblem && (
              <span
                className="emblem-badge"
                title="В пуле меньше персонажей, чем требует порог — без Эмблемы не закрыть"
              >
                <ShieldAlert size={12} aria-hidden="true" />
                Обязательна Эмблема
              </span>
            )}

            {!emblem.questRequiresEmblem && emblem.questRequiresFullRoster && (
              <span
                className="emblem-badge"
                title={`Для порога ${emblem.highestQuestTier} нужны все ${emblem.charCount} персонажей (или Эмблема)`}
              >
                <Sparkles size={12} aria-hidden="true" />
                {emblem.hasEmblem
                  ? `Все ${emblem.charCount} перс. или Эмблема`
                  : `Нужны все ${emblem.charCount} перс.`}
              </span>
            )}

            {!emblem.questRequiresEmblem &&
              !emblem.questRequiresFullRoster &&
              emblem.tiersRequiringEmblem.length > 0 && (
                <span
                  className="emblem-badge subtle"
                  title={`Максимальные пороги (${emblem.tiersRequiringEmblem.join('/')}) требуют Эмблему`}
                >
                  <Sparkles size={12} aria-hidden="true" />
                  Эмблема для {emblem.tiersRequiringEmblem.join('/')}
                </span>
              )}
          </div>
        </div>

        <div className="bond-card-actions">
          <button
            type="button"
            className={`mini-action-btn ${isPlanned ? 'active' : ''}`}
            aria-pressed={isPlanned}
            onClick={() => onTogglePlanned(bond.id)}
            title="Добавить или убрать связь из Планировщика забега"
          >
            <Compass size={13} aria-hidden="true" />
            <span>{isPlanned ? 'В плане ✓' : '+ В план'}</span>
          </button>

          <button
            type="button"
            className={`mini-action-btn progress-btn ${progressState}`}
            style={{ '--btn-progress': `${progressPct}%` } as React.CSSProperties}
            onClick={() =>
              onToggleAllBondTasks(
                bond.tasks.map((t) => t.id),
                !allDone,
              )
            }
            title={
              allDone
                ? 'Снять все галочки этой связи'
                : progressState === 'state-rank-left'
                  ? 'Все пороги закрыты, остался ранг — нажмите, чтобы отметить всю связь'
                  : 'Отметить все галочки этой связи'
            }
          >
            <Check size={13} aria-hidden="true" />
            <span>
              {completion.completedCount}/{completion.totalCount}
            </span>
          </button>
        </div>
      </header>

      <div className="tasks-row" role="group" aria-label={`Задания связи ${primaryName}`}>
        {bond.tasks.map((task) => {
          const checked = Boolean(completedMap[task.id]);
          const isRank = task.kind === 'rank';
          return (
            <label
              key={task.id}
              className={`task-chip ${isRank ? 'is-rank' : ''}`}
              title={task.fullTitle[locale]}
            >
              <input
                type="checkbox"
                className={`cw-checkbox ${isRank ? 'rank-cb' : 'done-cb'}`}
                checked={checked}
                onChange={() => onToggleTask(bond, task.id)}
              />
              <span className="task-chip-text">
                {isRank && <Award size={14} aria-hidden="true" />}
                {task.shortLabel[locale]}
              </span>
            </label>
          );
        })}
      </div>

      <div className="char-grid">
        {bond.characterIds.map((aid) => {
          const ch = characters[String(aid)];
          if (!ch) return null;
          return (
            <CharacterTile
              key={aid}
              character={ch}
              locale={locale}
              currentBondId={bond.id}
              bondsById={bondsById}
              onJumpToBond={onJumpToBond}
            />
          );
        })}
      </div>
    </article>
  );
}
