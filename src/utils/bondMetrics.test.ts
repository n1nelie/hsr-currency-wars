import { describe, expect, it } from 'vitest';
import { DEFAULT_SEASON_ID, SEASONS_BY_ID } from '../data/seasons';
import {
  computeCascadedTaskUpdates,
  computeRunPlan,
  findBestOverlaps,
  getBondCompletion,
  getEmblemAnalysis,
  getSeasonStats,
  matchesBondSearch,
} from './bondMetrics';

const season = SEASONS_BY_ID[DEFAULT_SEASON_ID];

describe('Целостность данных сезона «Путешествие в картину»', () => {
  it('содержит 23 официальные связи (11 Направлений + 12 Фракций)', () => {
    expect(season.seasonNumber).toBe(2);
    expect(season.bonds).toHaveLength(23);
    expect(season.bonds.filter((b) => b.category === 'school')).toHaveLength(11);
    expect(season.bonds.filter((b) => b.category === 'faction')).toHaveLength(12);
  });

  it('у каждой связи есть минимум 1 задача порога и ровно 1 задача ранга', () => {
    for (const bond of season.bonds) {
      const tiers = bond.tasks.filter((t) => t.kind === 'tier');
      const ranks = bond.tasks.filter((t) => t.kind === 'rank');
      expect(tiers.length, `Нет порогов у ${bond.name.ru}`).toBeGreaterThanOrEqual(1);
      expect(ranks.length, `Нет задачи ранга у ${bond.name.ru}`).toBe(1);
      expect(bond.name.ru.length).toBeGreaterThan(0);
      expect(bond.name.en.length).toBeGreaterThan(0);
    }
  });

  it('все персонажи в связях существуют в словаре, имеют стоимость 1–5 и имена RU+EN', () => {
    for (const bond of season.bonds) {
      expect(bond.characterIds.length).toBeGreaterThanOrEqual(3);
      for (const aid of bond.characterIds) {
        const ch = season.characters[String(aid)];
        expect(ch, `Отсутствует персонаж ${aid} в ${bond.name.ru}`).toBeDefined();
        expect(ch.cost).toBeGreaterThanOrEqual(1);
        expect(ch.cost).toBeLessThanOrEqual(5);
        expect(ch.name.ru.length).toBeGreaterThan(0);
        expect(ch.name.en.length).toBeGreaterThan(0);
        expect(ch.bondIds).toContain(bond.id);
      }
    }
  });

  it('корректно отмечает наличие Эмблем (21 связь с Эмблемой, Заоблачный квинтет и Девчачий бэнд — без)', () => {
    const withEmblem = season.bonds.filter((b) => b.hasEmblem);
    const withoutEmblem = season.bonds.filter((b) => !b.hasEmblem).map((b) => b.id).sort();
    expect(withEmblem).toHaveLength(21);
    expect(withoutEmblem).toEqual([100702, 101102]);
  });
});

describe('Расчёт прогресса и анализа Эмблем', () => {
  it('считает статус связи not_started / in_progress / completed', () => {
    const combo = season.bonds.find((b) => b.id === 200402)!;
    expect(getBondCompletion(combo, {}).status).toBe('not_started');

    const partial = getBondCompletion(combo, { [combo.tasks[0].id]: true });
    expect(partial.status).toBe('in_progress');
    expect(partial.isRankCompleted).toBe(false);

    const allChecked = Object.fromEntries(combo.tasks.map((t) => [t.id, true]));
    const full = getBondCompletion(combo, allChecked);
    expect(full.status).toBe('completed');
    expect(full.isRankCompleted).toBe(true);
  });

  it('корректно считает общую статистику сезона', () => {
    const empty = getSeasonStats(season, {});
    expect(empty.completedBonds).toBe(0);
    expect(empty.totalBonds).toBe(23);
    expect(empty.totalRankTasks).toBe(23);
    expect(empty.percent).toBe(0);

    const combo = season.bonds.find((b) => b.id === 200402)!;
    const oneDone = Object.fromEntries(combo.tasks.map((t) => [t.id, true]));
    const stats = getSeasonStats(season, oneDone);
    expect(stats.completedBonds).toBe(1);
    expect(stats.completedRankTasks).toBe(1);
    expect(stats.completedTasks).toBe(combo.tasks.length);
  });

  it('выявляет пороги, требующие Эмблему (Комбо-8 при 7 персах)', () => {
    const combo = season.bonds.find((b) => b.id === 200402)!;
    const analysis = getEmblemAnalysis(combo);
    expect(analysis.charCount).toBe(7);
    expect(analysis.tiersRequiringEmblem).toEqual([8]);
    expect(analysis.questRequiresEmblem).toBe(false);
  });

  it('каскадно отмечает младшие пороги при выборе старшего и снимает оба при откате миссклика', () => {
    const dot = season.bonds.find((b) => b.id === 200202)!; // Периодический урон: 5, 7, ранг(7)
    const [t5, t7, tRank] = dot.tasks;

    // Ставим 7 на пустой карточке -> автоматически подхватывается 5
    const check7 = computeCascadedTaskUpdates(dot, t7.id, {});
    expect(check7.updates).toEqual({ [t7.id]: true, [t5.id]: true });
    expect(check7.autoAddedIds).toEqual([t5.id]);

    // Снимаем 7 (миссклик) -> снимаются и 7, и 5
    const uncheck7 = computeCascadedTaskUpdates(dot, t7.id, { [t5.id]: true, [t7.id]: true });
    expect(uncheck7.updates).toEqual({ [t7.id]: false, [t5.id]: false, [tRank.id]: false });

    // Ставим сразу ранг (7) на пустой карточке -> подхватываются 5 и 7
    const checkRank = computeCascadedTaskUpdates(dot, tRank.id, {});
    expect(checkRank.updates).toEqual({ [tRank.id]: true, [t5.id]: true, [t7.id]: true });
    expect(checkRank.autoAddedIds).toEqual([t5.id, t7.id]);

    // Снимаем 5 при активных 5+7+ранг -> снимаются все
    const uncheck5 = computeCascadedTaskUpdates(dot, t5.id, {
      [t5.id]: true,
      [t7.id]: true,
      [tRank.id]: true,
    });
    expect(uncheck5.updates).toEqual({ [t5.id]: false, [t7.id]: false, [tRank.id]: false });
  });

  it('ищет связи и персонажей на русском и английском языках', () => {
    const combo = season.bonds.find((b) => b.id === 200402)!;
    expect(matchesBondSearch(combo, season, 'комбо')).toBe(true);
    expect(matchesBondSearch(combo, season, 'combo')).toBe(true);
    expect(matchesBondSearch(combo, season, 'Aglaea')).toBe(true);
    expect(matchesBondSearch(combo, season, 'Аглая')).toBe(true);
    expect(matchesBondSearch(combo, season, 'несуществующий')).toBe(false);
  });
});

describe('Планировщик забега и пересечения связей', () => {
  it('находит общих персонажей на пересечении «Комбо» и «Сад существ»', () => {
    const plan = computeRunPlan(season, [200402, 100202], [], {});
    // Аглая и Анакса есть в обеих связях
    expect(plan.sharedCharacters.length).toBeGreaterThanOrEqual(2);
    expect(plan.sharedCharacters.every((e) => e.overlapCount === 2)).toBe(true);

    // Если выбрать всех общих персонажей + 2 эмблемы Комбо, покрытие пересчитывается
    const sharedIds = plan.sharedCharacters.map((e) => e.character.avatarId);
    const withSquad = computeRunPlan(season, [200402, 100202], sharedIds, { 200402: 2 });
    const comboCov = withSquad.coverage.find((c) => c.bond.id === 200402)!;
    expect(comboCov.fromSquad).toBe(sharedIds.length);
    expect(comboCov.fromEmblems).toBe(2);
    expect(comboCov.total).toBe(sharedIds.length + 2);
  });

  it('подбирает лучшие пары пересечений среди незакрытых связей', () => {
    const suggestions = findBestOverlaps(season, {}, 5);
    expect(suggestions.length).toBe(5);
    expect(suggestions[0].sharedAvatarIds.length).toBeGreaterThanOrEqual(
      suggestions[suggestions.length - 1].sharedAvatarIds.length,
    );
  });
});
