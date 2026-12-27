export type Locale = 'ru' | 'en';
export type BondCategory = 'school' | 'faction';
export type PositionType = 'front' | 'back' | 'flex';
export type CompletionStatus = 'not_started' | 'in_progress' | 'completed';
export type StatusFilter = 'all' | 'incomplete' | 'missing_rank' | 'completed';
export type CategoryFilter = 'all' | BondCategory;
export type ActiveTab = 'tracker' | 'planner';

export interface LocalizedText {
  ru: string;
  en: string;
}

export interface BondTask {
  id: string;
  kind: 'tier' | 'rank';
  threshold: number;
  shortLabel: LocalizedText;
  fullTitle: LocalizedText;
}

export interface BondInfo {
  id: number;
  category: BondCategory;
  priority: number;
  name: LocalizedText;
  allTiers: number[];
  hasEmblem: boolean;
  isSpecialStarRule?: boolean;
  tasks: BondTask[];
  characterIds: number[];
}

export interface CharacterInfo {
  avatarId: number;
  name: LocalizedText;
  cost: number;
  costLabel?: string;
  position: PositionType;
  bondIds: number[];
  extraBondNames: LocalizedText[];
  hasLocalImage: boolean;
}

export interface SeasonData {
  seasonId: string;
  seasonNumber: number;
  name: LocalizedText;
  rankRequirementName: LocalizedText;
  generatedAt: string;
  bonds: BondInfo[];
  characters: Record<string, CharacterInfo>;
}

export interface TrackerState {
  version: 1;
  activeSeasonId: string;
  locale: Locale;
  // seasonId -> taskId -> true
  completedTasks: Record<string, Record<string, boolean>>;
  // seasonId -> выбранные ID связей в Планировщике забега
  plannedBonds: Record<string, number[]>;
  // seasonId -> выбранные AvatarID персонажей в пробном отряде
  plannedSquad: Record<string, number[]>;
  // seasonId -> bondId -> кол-во Эмблем
  plannedEmblems: Record<string, Record<number, number>>;
}

export interface BondCompletion {
  completedCount: number;
  totalCount: number;
  tierCompletedCount: number;
  tierTotalCount: number;
  rankCompletedCount: number;
  rankTotalCount: number;
  isRankCompleted: boolean;
  status: CompletionStatus;
}

export interface SeasonStats {
  totalBonds: number;
  completedBonds: number;
  inProgressBonds: number;
  totalTierTasks: number;
  completedTierTasks: number;
  totalRankTasks: number;
  completedRankTasks: number;
  totalTasks: number;
  completedTasks: number;
  percent: number;
}

export interface EmblemAnalysis {
  charCount: number;
  hasEmblem: boolean;
  tiersRequiringEmblem: number[];
  questRequiresEmblem: boolean;
  questRequiresFullRoster: boolean;
  highestQuestTier: number;
}

export interface PlannedCharacterEntry {
  character: CharacterInfo;
  matchedBondIds: number[];
  overlapCount: number;
}

export interface PlannedBondCoverage {
  bond: BondInfo;
  fromSquad: number;
  fromEmblems: number;
  total: number;
  highestTaskThreshold: number;
  metTaskIds: string[];
}

export interface RunPlanResult {
  sharedCharacters: PlannedCharacterEntry[];
  singleBondCharacters: PlannedCharacterEntry[];
  coverage: PlannedBondCoverage[];
  totalSquadSize: number;
}

export interface OverlapSuggestion {
  bondIds: [number, number];
  sharedAvatarIds: number[];
  uncompletedTasksSum: number;
}
