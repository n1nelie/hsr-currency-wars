import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetchState, apiSaveState, type AuthUser } from '../api/client';
import { DEFAULT_SEASON_ID, SEASONS_BY_ID } from '../data/seasons';
import type { AppMode } from './useAuth';
import type { BondInfo, Locale, TrackerState } from '../types/tracker';
import { computeCascadedTaskUpdates } from '../utils/bondMetrics';

const STORAGE_KEY = 'hsr-cw-tracker:v1';

export type SyncStatus = 'local' | 'loading' | 'saving' | 'saved' | 'error';

function createInitialState(): TrackerState {
  return {
    version: 1,
    activeSeasonId: DEFAULT_SEASON_ID,
    locale: 'ru',
    completedTasks: {},
    plannedBonds: {},
    plannedSquad: {},
    plannedEmblems: {},
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function sanitizeState(raw: unknown): TrackerState | null {
  if (!isPlainObject(raw)) return null;
  if (raw.version !== 1) return null;

  const base = createInitialState();

  if (typeof raw.activeSeasonId === 'string' && raw.activeSeasonId in SEASONS_BY_ID) {
    base.activeSeasonId = raw.activeSeasonId;
  }
  if (raw.locale === 'ru' || raw.locale === 'en') {
    base.locale = raw.locale;
  }

  if (isPlainObject(raw.completedTasks)) {
    for (const [seasonId, map] of Object.entries(raw.completedTasks)) {
      if (!isPlainObject(map)) continue;
      const cleanMap: Record<string, boolean> = {};
      for (const [taskId, flag] of Object.entries(map)) {
        if (flag === true) cleanMap[taskId] = true;
      }
      base.completedTasks[seasonId] = cleanMap;
    }
  }

  if (isPlainObject(raw.plannedBonds)) {
    for (const [seasonId, list] of Object.entries(raw.plannedBonds)) {
      if (Array.isArray(list)) {
        base.plannedBonds[seasonId] = list.filter((x): x is number => typeof x === 'number');
      }
    }
  }

  if (isPlainObject(raw.plannedSquad)) {
    for (const [seasonId, list] of Object.entries(raw.plannedSquad)) {
      if (Array.isArray(list)) {
        base.plannedSquad[seasonId] = list.filter((x): x is number => typeof x === 'number');
      }
    }
  }

  if (isPlainObject(raw.plannedEmblems)) {
    for (const [seasonId, map] of Object.entries(raw.plannedEmblems)) {
      if (!isPlainObject(map)) continue;
      const cleanEmblems: Record<number, number> = {};
      for (const [bid, count] of Object.entries(map)) {
        const numId = Number(bid);
        if (Number.isFinite(numId) && typeof count === 'number' && count > 0) {
          cleanEmblems[numId] = Math.min(3, Math.floor(count));
        }
      }
      base.plannedEmblems[seasonId] = cleanEmblems;
    }
  }

  return base;
}

function loadStateFromStorage(): TrackerState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed: unknown = JSON.parse(raw);
    return sanitizeState(parsed) ?? createInitialState();
  } catch {
    return createInitialState();
  }
}

export function useTrackerState(appMode: AppMode, user: AuthUser | null) {
  const [state, setState] = useState<TrackerState>(() => loadStateFromStorage());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');

  // Предотвращаем отправку PUT сразу после первичной загрузки с сервера
  const serverHydratedRef = useRef(false);
  const skipNextSaveRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  // Запоминаем последний авто-каскад по клику на ранг, чтобы повторный клик сразу откатывал миссклик
  const lastRankCascadeRef = useRef<{ seasonId: string; taskId: string; autoAddedIds: string[] } | null>(
    null,
  );

  // Загрузка состояния при смене режима или пользователя
  useEffect(() => {
    if (appMode === 'checking') return;

    if (appMode === 'local') {
      serverHydratedRef.current = false;
      setState(loadStateFromStorage());
      setSyncStatus('local');
      return;
    }

    // Серверный режим
    if (!user) {
      serverHydratedRef.current = false;
      skipNextSaveRef.current = true;
      setState(createInitialState());
      setSyncStatus('loading');
      return;
    }

    let cancelled = false;
    serverHydratedRef.current = false;
    setSyncStatus('loading');

    apiFetchState()
      .then((res) => {
        if (cancelled) return;
        const remote = res.state ? sanitizeState(res.state) : null;
        skipNextSaveRef.current = true;
        setState(remote ?? createInitialState());
        serverHydratedRef.current = true;
        setSyncStatus('saved');
      })
      .catch(() => {
        if (cancelled) return;
        serverHydratedRef.current = true;
        setSyncStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [appMode, user?.id]);

  // Сохранение состояния (в localStorage или на сервер с debounce 350 мс)
  useEffect(() => {
    if (appMode === 'local') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Игнорируем ошибку квоты/приватного режима
      }
      return;
    }

    if (appMode !== 'server' || !user || !serverHydratedRef.current) return;

    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    setSyncStatus('saving');
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = window.setTimeout(() => {
      apiSaveState(state)
        .then(() => setSyncStatus('saved'))
        .catch(() => setSyncStatus('error'));
    }, 350);

    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [state, appMode, user]);

  const activeSeasonId = state.activeSeasonId;
  const completedMap = state.completedTasks[activeSeasonId] ?? {};
  const plannedBondIds = state.plannedBonds[activeSeasonId] ?? [];
  const plannedSquadIds = state.plannedSquad[activeSeasonId] ?? [];
  const plannedEmblems = state.plannedEmblems[activeSeasonId] ?? {};

  const setLocale = useCallback((locale: Locale) => {
    setState((prev) => ({ ...prev, locale }));
  }, []);

  const setActiveSeasonId = useCallback((seasonId: string) => {
    if (!(seasonId in SEASONS_BY_ID)) return;
    setState((prev) => ({ ...prev, activeSeasonId: seasonId }));
  }, []);

  const toggleBondTask = useCallback((bond: BondInfo, taskId: string) => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      const seasonMap = { ...(prev.completedTasks[sid] ?? {}) };
      const clicked = bond.tasks.find((t) => t.id === taskId);
      const { updates, autoAddedIds } = computeCascadedTaskUpdates(bond, taskId, seasonMap);

      const lastRank = lastRankCascadeRef.current;
      if (
        clicked?.kind === 'rank' &&
        updates[taskId] === false &&
        lastRank &&
        lastRank.seasonId === sid &&
        lastRank.taskId === taskId
      ) {
        for (const aid of lastRank.autoAddedIds) {
          updates[aid] = false;
        }
        lastRankCascadeRef.current = null;
      } else if (clicked?.kind === 'rank' && updates[taskId] === true && autoAddedIds.length > 0) {
        lastRankCascadeRef.current = { seasonId: sid, taskId, autoAddedIds };
      } else {
        lastRankCascadeRef.current = null;
      }

      for (const [id, flag] of Object.entries(updates)) {
        if (flag) {
          seasonMap[id] = true;
        } else {
          delete seasonMap[id];
        }
      }

      return {
        ...prev,
        completedTasks: { ...prev.completedTasks, [sid]: seasonMap },
      };
    });
  }, []);

  const setTasksBatch = useCallback((taskIds: string[], completed: boolean) => {
    lastRankCascadeRef.current = null;
    setState((prev) => {
      const sid = prev.activeSeasonId;
      const seasonMap = { ...(prev.completedTasks[sid] ?? {}) };
      for (const id of taskIds) {
        if (completed) {
          seasonMap[id] = true;
        } else {
          delete seasonMap[id];
        }
      }
      return {
        ...prev,
        completedTasks: { ...prev.completedTasks, [sid]: seasonMap },
      };
    });
  }, []);

  const togglePlannedBond = useCallback((bondId: number) => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      const current = prev.plannedBonds[sid] ?? [];
      const exists = current.includes(bondId);
      const next = exists ? current.filter((id) => id !== bondId) : [...current, bondId];
      return {
        ...prev,
        plannedBonds: { ...prev.plannedBonds, [sid]: next },
      };
    });
  }, []);

  const setPlannedBonds = useCallback((bondIds: number[]) => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      return {
        ...prev,
        plannedBonds: { ...prev.plannedBonds, [sid]: bondIds },
      };
    });
  }, []);

  const toggleSquadCharacter = useCallback((avatarId: number) => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      const current = prev.plannedSquad[sid] ?? [];
      const exists = current.includes(avatarId);
      if (exists) {
        return {
          ...prev,
          plannedSquad: {
            ...prev.plannedSquad,
            [sid]: current.filter((id) => id !== avatarId),
          },
        };
      }
      if (current.length >= 10) return prev;
      return {
        ...prev,
        plannedSquad: { ...prev.plannedSquad, [sid]: [...current, avatarId] },
      };
    });
  }, []);

  const setPlannedSquad = useCallback((avatarIds: number[]) => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      return {
        ...prev,
        plannedSquad: { ...prev.plannedSquad, [sid]: avatarIds.slice(0, 10) },
      };
    });
  }, []);

  const setEmblemCount = useCallback((bondId: number, delta: number) => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      const currentMap = { ...(prev.plannedEmblems[sid] ?? {}) };
      const nextVal = Math.max(0, Math.min(3, (currentMap[bondId] ?? 0) + delta));
      if (nextVal === 0) {
        delete currentMap[bondId];
      } else {
        currentMap[bondId] = nextVal;
      }
      return {
        ...prev,
        plannedEmblems: { ...prev.plannedEmblems, [sid]: currentMap },
      };
    });
  }, []);

  const clearPlanner = useCallback(() => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      return {
        ...prev,
        plannedBonds: { ...prev.plannedBonds, [sid]: [] },
        plannedSquad: { ...prev.plannedSquad, [sid]: [] },
        plannedEmblems: { ...prev.plannedEmblems, [sid]: {} },
      };
    });
  }, []);

  const resetActiveSeasonProgress = useCallback(() => {
    setState((prev) => {
      const sid = prev.activeSeasonId;
      return {
        ...prev,
        completedTasks: { ...prev.completedTasks, [sid]: {} },
      };
    });
  }, []);

  const exportBackupJson = useCallback((): string => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importBackupJson = useCallback((jsonText: string): { ok: true } | { ok: false; error: string } => {
    try {
      const parsed: unknown = JSON.parse(jsonText);
      const sanitized = sanitizeState(parsed);
      if (!sanitized) {
        return {
          ok: false,
          error: 'Неверный формат файла бэкапа (ожидается JSON трекера версии 1).',
        };
      }
      setState(sanitized);
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: 'Не удалось прочитать JSON — проверьте целостность файла.',
      };
    }
  }, []);

  return {
    state,
    syncStatus,
    activeSeasonId,
    locale: state.locale,
    completedMap,
    plannedBondIds,
    plannedSquadIds,
    plannedEmblems,
    setLocale,
    setActiveSeasonId,
    toggleBondTask,
    setTasksBatch,
    togglePlannedBond,
    setPlannedBonds,
    toggleSquadCharacter,
    setPlannedSquad,
    setEmblemCount,
    clearPlanner,
    resetActiveSeasonProgress,
    exportBackupJson,
    importBackupJson,
  };
}
