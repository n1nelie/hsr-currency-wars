import season2Raw from './season2.json';
import type { SeasonData } from '../../types/tracker';

export const SEASONS: SeasonData[] = [season2Raw as SeasonData];

export const DEFAULT_SEASON_ID = SEASONS[0].seasonId;

export const SEASONS_BY_ID: Record<string, SeasonData> = Object.fromEntries(
  SEASONS.map((s) => [s.seasonId, s]),
);
