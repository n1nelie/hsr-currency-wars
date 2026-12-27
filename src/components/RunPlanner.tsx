import { Check, Compass, Sparkles, Trash2, Users } from 'lucide-react';
import type { BondInfo, Locale, SeasonData } from '../types/tracker';
import { computeRunPlan, findBestOverlaps, getBondCompletion } from '../utils/bondMetrics';
import { CharacterTile } from './CharacterTile';

interface RunPlannerProps {
  season: SeasonData;
  locale: Locale;
  bondsById: Record<number, BondInfo>;
  completedMap: Record<string, boolean>;
  selectedBondIds: number[];
  squadAvatarIds: number[];
  extraEmblems: Record<number, number>;
  onToggleBond: (bondId: number) => void;
  onSelectBonds: (bondIds: number[]) => void;
  onToggleSquadChar: (avatarId: number) => void;
  onSetSquad: (avatarIds: number[]) => void;
  onAdjustEmblem: (bondId: number, delta: number) => void;
  onClearPlanner: () => void;
  onJumpToBond: (bondId: number) => void;
}

export function RunPlanner({
  season,
  locale,
  bondsById,
  completedMap,
  selectedBondIds,
  squadAvatarIds,
  extraEmblems,
  onToggleBond,
  onSelectBonds,
  onToggleSquadChar,
  onSetSquad,
  onAdjustEmblem,
  onClearPlanner,
  onJumpToBond,
}: RunPlannerProps) {
  const plan = computeRunPlan(season, selectedBondIds, squadAvatarIds, extraEmblems);
  const suggestions = findBestOverlaps(season, completedMap, 6);
  const squadSet = new Set(squadAvatarIds);
  const selectedSet = new Set(selectedBondIds);

  const schools = season.bonds.filter((b) => b.category === 'school');
  const factions = season.bonds.filter((b) => b.category === 'faction');

  const applySuggestion = (bondIds: [number, number], sharedAvatarIds: number[]) => {
    onSelectBonds([...bondIds]);
    onSetSquad(sharedAvatarIds);
  };

  const selectAllShared = () => {
    const next = new Set(squadAvatarIds);
    for (const entry of plan.sharedCharacters) {
      if (next.size >= 10) break;
      next.add(entry.character.avatarId);
    }
    onSetSquad(Array.from(next));
  };

  return (
    <div className="planner-layout">
      {/* Рекомендуемые пересечения среди незакрытых связей */}
      {suggestions.length > 0 && (
        <section className="planner-panel">
          <div className="panel-heading-row">
            <h2 className="panel-title">
              <Sparkles size={17} color="var(--accent-gold-strong)" />
              Топ пересечений среди незакрытых связей
            </h2>
            <p className="panel-hint">
              Кликните по связке, чтобы выбрать обе связи и сразу добавить их общих героев в отряд
            </p>
          </div>

          <div className="suggestion-grid">
            {suggestions.map((sug) => {
              const b1 = bondsById[sug.bondIds[0]];
              const b2 = bondsById[sug.bondIds[1]];
              if (!b1 || !b2) return null;
              const sharedNames = sug.sharedAvatarIds
                .map((id) => season.characters[String(id)]?.name[locale])
                .filter(Boolean)
                .join(', ');
              return (
                <button
                  key={`${b1.id}-${b2.id}`}
                  type="button"
                  className="suggestion-card"
                  onClick={() => applySuggestion(sug.bondIds, sug.sharedAvatarIds)}
                >
                  <span className="suggestion-bonds">
                    {b1.name[locale]} + {b2.name[locale]}
                  </span>
                  <span className="suggestion-meta">
                    Общих персонажей: {sug.sharedAvatarIds.length} • Осталось галочек:{' '}
                    {sug.uncompletedTasksSum}
                  </span>
                  <span className="panel-hint">{sharedNames}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Выбор целевых связей */}
      <section className="planner-panel">
        <div className="panel-heading-row">
          <h2 className="panel-title">
            <Compass size={17} color="var(--accent-gold-strong)" />
            Выберите 2–4 целевые связи на забег
          </h2>
          {(selectedBondIds.length > 0 || squadAvatarIds.length > 0) && (
            <button type="button" className="icon-btn danger" onClick={onClearPlanner}>
              <Trash2 size={14} />
              <span>Очистить план</span>
            </button>
          )}
        </div>

        <div className="bond-picker-group">
          <span className="bond-picker-label">Направления</span>
          <div className="bond-picker-chips">
            {schools.map((b) => {
              const comp = getBondCompletion(b, completedMap);
              const isSelected = selectedSet.has(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`bond-pick-chip ${isSelected ? 'selected' : ''} ${comp.status === 'completed' ? 'completed-bond' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onToggleBond(b.id)}
                >
                  {comp.status === 'completed' && <Check size={12} />}
                  <span>{b.name[locale]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bond-picker-group">
          <span className="bond-picker-label">Фракции</span>
          <div className="bond-picker-chips">
            {factions.map((b) => {
              const comp = getBondCompletion(b, completedMap);
              const isSelected = selectedSet.has(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`bond-pick-chip ${isSelected ? 'selected' : ''} ${comp.status === 'completed' ? 'completed-bond' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => onToggleBond(b.id)}
                >
                  {comp.status === 'completed' && <Check size={12} />}
                  <span>{b.name[locale]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Покрытие порогов и пробный отряд */}
      {selectedBondIds.length === 0 ? (
        <div className="empty-state">
          <Compass size={28} />
          <div>Выберите хотя бы 2 связи выше (или одну из подсказок пересечений), чтобы увидеть общих персонажей.</div>
        </div>
      ) : (
        <>
          <section className="planner-panel">
            <div className="panel-heading-row">
              <h2 className="panel-title">
                <Users size={17} color="var(--accent-gold-strong)" />
                Пробный отряд: {plan.totalSquadSize} / 10 слотов
              </h2>
              <div className="dialog-row">
                {plan.sharedCharacters.length > 0 && (
                  <button type="button" className="icon-btn primary" onClick={selectAllShared}>
                    <Sparkles size={14} />
                    <span>Выбрать всех общих ({plan.sharedCharacters.length})</span>
                  </button>
                )}
                {squadAvatarIds.length > 0 && (
                  <button type="button" className="icon-btn" onClick={() => onSetSquad([])}>
                    <span>Сбросить отряд</span>
                  </button>
                )}
              </div>
            </div>

            <div className="coverage-grid">
              {plan.coverage.map((cov) => {
                const goalMet =
                  cov.highestTaskThreshold > 0 && cov.total >= cov.highestTaskThreshold;
                return (
                  <div
                    key={cov.bond.id}
                    className={`coverage-card ${goalMet ? 'goal-met' : ''}`}
                  >
                    <div className="coverage-top">
                      <strong>{cov.bond.name[locale]}</strong>
                      <span className="coverage-count">
                        {cov.total}
                        {cov.highestTaskThreshold > 0 ? ` / ${cov.highestTaskThreshold}` : ''}
                      </span>
                    </div>

                    <div className="emblem-stepper">
                      <span>Эмблемы:</span>
                      <button
                        type="button"
                        className="stepper-btn"
                        disabled={cov.fromEmblems <= 0}
                        onClick={() => onAdjustEmblem(cov.bond.id, -1)}
                        aria-label={`Убрать эмблему ${cov.bond.name[locale]}`}
                      >
                        −
                      </button>
                      <strong>{cov.fromEmblems}</strong>
                      <button
                        type="button"
                        className="stepper-btn"
                        disabled={cov.fromEmblems >= 3}
                        onClick={() => onAdjustEmblem(cov.bond.id, 1)}
                        aria-label={`Добавить эмблему ${cov.bond.name[locale]}`}
                      >
                        +
                      </button>
                    </div>

                    <div className="coverage-tasks">
                      {cov.bond.tasks
                        .filter((t) => t.kind === 'tier')
                        .map((task) => {
                          const met = cov.metTaskIds.includes(task.id);
                          const alreadyDone = Boolean(completedMap[task.id]);
                          return (
                            <span
                              key={task.id}
                              className={`cov-pill ${met ? 'met' : ''}`}
                              title={alreadyDone ? 'Уже отмечено в трекере' : task.fullTitle[locale]}
                            >
                              {task.shortLabel[locale]}
                              {alreadyDone ? ' (закрыто)' : ''}
                            </span>
                          );
                        })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="planner-panel">
            <div className="panel-heading-row">
              <h2 className="panel-title">
                Общие персонажи на пересечении ({plan.sharedCharacters.length})
              </h2>
              <p className="panel-hint">
                Кликайте по карточкам персонажей, чтобы добавить их в отряд (до 10 слотов)
              </p>
            </div>

            {plan.sharedCharacters.length === 0 ? (
              <p className="panel-hint">
                У выбранных связей нет прямых общих персонажей — их придётся добирать раздельно или
                через Эмблемы.
              </p>
            ) : (
              <div className="char-grid">
                {plan.sharedCharacters.map(({ character, overlapCount }) => (
                  <CharacterTile
                    key={character.avatarId}
                    character={character}
                    locale={locale}
                    bondsById={bondsById}
                    overlapCount={overlapCount}
                    selectable
                    selected={squadSet.has(character.avatarId)}
                    onToggleSelect={onToggleSquadChar}
                    onJumpToBond={onJumpToBond}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="planner-panel">
            <h2 className="panel-title">
              Остальные персонажи выбранных связей ({plan.singleBondCharacters.length})
            </h2>
            <div className="char-grid">
              {plan.singleBondCharacters.map(({ character }) => (
                <CharacterTile
                  key={character.avatarId}
                  character={character}
                  locale={locale}
                  bondsById={bondsById}
                  selectable
                  selected={squadSet.has(character.avatarId)}
                  onToggleSelect={onToggleSquadChar}
                  onJumpToBond={onJumpToBond}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
