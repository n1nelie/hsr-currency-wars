import type {
  BondCompletion,
  BondInfo,
  EmblemAnalysis,
  OverlapSuggestion,
  PlannedBondCoverage,
  PlannedCharacterEntry,
  RunPlanResult,
  SeasonData,
  SeasonStats,
} from '../types/tracker';

/**
 * Вычисляет состояние выполнения конкретной связи (пороги + ранг «Мастер инвестиций+»).
 */
export function getBondCompletion(
  bond: BondInfo,
  completedMap: Record<string, boolean>,
): BondCompletion {
  let tierCompletedCount = 0;
  let tierTotalCount = 0;
  let rankCompletedCount = 0;
  let rankTotalCount = 0;

  for (const task of bond.tasks) {
    const done = Boolean(completedMap[task.id]);
    if (task.kind === 'tier') {
      tierTotalCount += 1;
      if (done) tierCompletedCount += 1;
    } else {
      rankTotalCount += 1;
      if (done) rankCompletedCount += 1;
    }
  }

  const completedCount = tierCompletedCount + rankCompletedCount;
  const totalCount = tierTotalCount + rankTotalCount;
  const status =
    totalCount > 0 && completedCount === totalCount
      ? 'completed'
      : completedCount > 0
        ? 'in_progress'
        : 'not_started';

  return {
    completedCount,
    totalCount,
    tierCompletedCount,
    tierTotalCount,
    rankCompletedCount,
    rankTotalCount,
    isRankCompleted: rankTotalCount > 0 && rankCompletedCount === rankTotalCount,
    status,
  };
}

/**
 * Считает суммарную статистику прогресса по всему сезону.
 */
export function getSeasonStats(
  season: SeasonData,
  completedMap: Record<string, boolean>,
): SeasonStats {
  let completedBonds = 0;
  let inProgressBonds = 0;
  let totalTierTasks = 0;
  let completedTierTasks = 0;
  let totalRankTasks = 0;
  let completedRankTasks = 0;

  for (const bond of season.bonds) {
    const c = getBondCompletion(bond, completedMap);
    if (c.status === 'completed') completedBonds += 1;
    else if (c.status === 'in_progress') inProgressBonds += 1;

    totalTierTasks += c.tierTotalCount;
    completedTierTasks += c.tierCompletedCount;
    totalRankTasks += c.rankTotalCount;
    completedRankTasks += c.rankCompletedCount;
  }

  const totalTasks = totalTierTasks + totalRankTasks;
  const completedTasks = completedTierTasks + completedRankTasks;
  const percent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    totalBonds: season.bonds.length,
    completedBonds,
    inProgressBonds,
    totalTierTasks,
    completedTierTasks,
    totalRankTasks,
    completedRankTasks,
    totalTasks,
    completedTasks,
    percent,
  };
}

/**
 * Анализирует, какие пороги связи требуют Эмблему или полный сбор всех персонажей пула.
 */
export function getEmblemAnalysis(bond: BondInfo): EmblemAnalysis {
  const charCount = bond.characterIds.length;
  const highestQuestTier = bond.tasks.reduce(
    (max, task) => (task.threshold > max ? task.threshold : max),
    0,
  );

  // Для «Гильдии Звездограда» пороги считают число 3★ юнитов, а не превышают размер пула
  if (bond.isSpecialStarRule) {
    return {
      charCount,
      hasEmblem: bond.hasEmblem,
      tiersRequiringEmblem: [],
      questRequiresEmblem: false,
      questRequiresFullRoster: false,
      highestQuestTier,
    };
  }

  const tiersRequiringEmblem = bond.allTiers.filter((tier) => tier > charCount);
  const questRequiresEmblem = highestQuestTier > charCount;
  const questRequiresFullRoster = highestQuestTier > 0 && highestQuestTier === charCount;

  return {
    charCount,
    hasEmblem: bond.hasEmblem,
    tiersRequiringEmblem,
    questRequiresEmblem,
    questRequiresFullRoster,
    highestQuestTier,
  };
}

/**
 * Рассчитывает пересечения персонажей и покрытие порогов для Планировщика забега.
 */
export function computeRunPlan(
  season: SeasonData,
  selectedBondIds: number[],
  squadAvatarIds: number[],
  extraEmblems: Record<number, number> = {},
): RunPlanResult {
  const selectedSet = new Set(selectedBondIds);
  const squadSet = new Set(squadAvatarIds);
  const selectedBonds = season.bonds.filter((b) => selectedSet.has(b.id));

  const candidateIds = new Set<number>();
  for (const bond of selectedBonds) {
    for (const aid of bond.characterIds) {
      candidateIds.add(aid);
    }
  }

  const sharedCharacters: PlannedCharacterEntry[] = [];
  const singleBondCharacters: PlannedCharacterEntry[] = [];

  for (const aid of candidateIds) {
    const character = season.characters[String(aid)];
    if (!character) continue;

    const matchedBondIds = character.bondIds.filter((tid) => selectedSet.has(tid));
    if (matchedBondIds.length === 0) continue;

    const entry: PlannedCharacterEntry = {
      character,
      matchedBondIds,
      overlapCount: matchedBondIds.length,
    };

    if (matchedBondIds.length >= 2) {
      sharedCharacters.push(entry);
    } else {
      singleBondCharacters.push(entry);
    }
  }

  // Сортируем пересечения: сначала больше связей, затем дешевле по монетам
  sharedCharacters.sort(
    (a, b) =>
      b.overlapCount - a.overlapCount ||
      a.character.cost - b.character.cost ||
      a.character.name.ru.localeCompare(b.character.name.ru, 'ru'),
  );

  singleBondCharacters.sort(
    (a, b) =>
      a.character.cost - b.character.cost ||
      a.character.name.ru.localeCompare(b.character.name.ru, 'ru'),
  );

  const coverage: PlannedBondCoverage[] = selectedBonds.map((bond) => {
    const fromSquad = bond.characterIds.reduce(
      (sum, aid) => sum + (squadSet.has(aid) ? 1 : 0),
      0,
    );
    const fromEmblems = Math.max(0, extraEmblems[bond.id] ?? 0);
    const total = fromSquad + fromEmblems;
    const highestTaskThreshold = bond.tasks.reduce(
      (max, t) => (t.threshold > max ? t.threshold : max),
      0,
    );
    const metTaskIds = bond.tasks
      .filter((t) => t.threshold > 0 && total >= t.threshold)
      .map((t) => t.id);

    return {
      bond,
      fromSquad,
      fromEmblems,
      total,
      highestTaskThreshold,
      metTaskIds,
    };
  });

  return {
    sharedCharacters,
    singleBondCharacters,
    coverage,
    totalSquadSize: squadAvatarIds.length,
  };
}

/**
 * Подбирает лучшие пары незакрытых связей с максимальным числом общих персонажей,
 * чтобы закрывать сразу несколько «Соединений связи» за один забег.
 */
export function findBestOverlaps(
  season: SeasonData,
  completedMap: Record<string, boolean>,
  limit = 6,
): OverlapSuggestion[] {
  const incompleteBonds = season.bonds.filter(
    (b) => getBondCompletion(b, completedMap).status !== 'completed',
  );
  const pool = incompleteBonds.length >= 2 ? incompleteBonds : season.bonds;

  const suggestions: OverlapSuggestion[] = [];

  for (let i = 0; i < pool.length; i += 1) {
    for (let j = i + 1; j < pool.length; j += 1) {
      const a = pool[i];
      const b = pool[j];
      const bSet = new Set(b.characterIds);
      const sharedAvatarIds = a.characterIds.filter((aid) => bSet.has(aid));
      if (sharedAvatarIds.length < 2) continue;

      const compA = getBondCompletion(a, completedMap);
      const compB = getBondCompletion(b, completedMap);
      const uncompletedTasksSum =
        compA.totalCount - compA.completedCount + (compB.totalCount - compB.completedCount);

      suggestions.push({
        bondIds: [a.id, b.id],
        sharedAvatarIds,
        uncompletedTasksSum,
      });
    }
  }

  suggestions.sort(
    (x, y) =>
      y.sharedAvatarIds.length - x.sharedAvatarIds.length ||
      y.uncompletedTasksSum - x.uncompletedTasksSum,
  );

  return suggestions.slice(0, limit);
}

/**
 * Рассчитывает список изменений чекбоксов при клике по задаче связи с учётом каскада:
 * - Отметка большего порога (напр. 7) автоматически отмечает все младшие пороги (напр. 5).
 * - Отметка задачи ранга автоматически отмечает все пороги связи <= порога ранга.
 * - Снятие порога (напр. 7 или 5) снимает все пороги связи и ранг >= порога (удобный откат миссклика).
 * - Снятие задачи ранга снимает сам ранг (а при мгновенном откате миссклика хук может откатить авто-отмеченные пороги).
 */
export function computeCascadedTaskUpdates(
  bond: BondInfo,
  taskId: string,
  completedMap: Record<string, boolean>,
): { updates: Record<string, boolean>; autoAddedIds: string[] } {
  const clicked = bond.tasks.find((t) => t.id === taskId);
  if (!clicked) {
    return { updates: {}, autoAddedIds: [] };
  }

  const currentlyChecked = Boolean(completedMap[taskId]);
  const nextChecked = !currentlyChecked;
  const updates: Record<string, boolean> = { [taskId]: nextChecked };
  const autoAddedIds: string[] = [];

  if (nextChecked) {
    // При включении порога или ранга подхватываем все младшие пороги (<= threshold)
    for (const task of bond.tasks) {
      if (
        task.kind === 'tier' &&
        task.id !== clicked.id &&
        task.threshold <= clicked.threshold &&
        !completedMap[task.id]
      ) {
        updates[task.id] = true;
        autoAddedIds.push(task.id);
      }
    }
  } else if (clicked.kind === 'tier') {
    // При снятии порога: снимаем и младшие пороги (откат миссклика по большему), и старшие/ранг (целостность)
    for (const task of bond.tasks) {
      if (task.id === clicked.id) continue;
      if (task.kind === 'tier') {
        updates[task.id] = false;
      } else if (task.kind === 'rank' && task.threshold >= clicked.threshold) {
        updates[task.id] = false;
      }
    }
  }

  return { updates, autoAddedIds };
}

/**
 * Проверяет, подходит ли связь под поисковый запрос (ищет по RU и EN названиям связи и всех её персонажей).
 */
export function matchesBondSearch(
  bond: BondInfo,
  season: SeasonData,
  query: string,
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;

  if (
    bond.name.ru.toLowerCase().includes(normalized) ||
    bond.name.en.toLowerCase().includes(normalized)
  ) {
    return true;
  }

  return bond.characterIds.some((aid) => {
    const ch = season.characters[String(aid)];
    if (!ch) return false;
    return (
      ch.name.ru.toLowerCase().includes(normalized) ||
      ch.name.en.toLowerCase().includes(normalized)
    );
  });
}
