export type DrumId = 'C' | 'M' | 'Y' | 'K';

export interface DrumConfig {
  id: DrumId;
  name: string;
  color: string;
  accentSoft: string;
  maxCapacityGrams: number;
  initialQuantityGrams: number;
}

export interface RefillRecord {
  id: string;
  drumId: DrumId;
  quantityGrams: number;
  printReading?: number;
  date: string; // YYYY-MM-DD
  notes: string;
  createdAt: string; // ISO timestamp
  updatedAt?: string; // ISO timestamp
}

export interface MachinePart {
  id: string;
  name: string;
  createdAt: string;
}

export interface PartChangeRecord {
  id: string;
  partId: string;
  date: string; // YYYY-MM-DD
  printReading?: number;
  notes: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AppPreferences {
  lowLevelWarningPercent: number;
  decimalPlaces: 0 | 1 | 2;
}

export interface TrackerState {
  version: 1;
  drums: Record<DrumId, DrumConfig>;
  refills: RefillRecord[];
  parts: MachinePart[];
  partChanges: PartChangeRecord[];
  preferences: AppPreferences;
}

export interface ComputedRefillEntry extends RefillRecord {
  previousQuantityGrams: number;
  newQuantityGrams: number;
  previousFilledGrams: number | null;
  previousPrintReading: number | null;
  fillPercentAfter: number;
  cycleNumber: number;
  cyclesCompletedNow: number;
  daysSincePreviousRefill: number | null;
  printsSincePreviousRefill: number | null;
  cyclePrintsTotal: number | null;
}

export interface CyclePrintSummary {
  cycleNumber: number;
  totalGramsAdded: number;
  totalPrints: number | null;
  startReading: number | null;
  endReading: number | null;
  startDate: string | null;
  endDate: string | null;
  completed: boolean;
}

export interface ComputedDrumStats {
  config: DrumConfig;
  currentQuantityGrams: number;
  totalRefilledGrams: number;
  refillCount: number;
  currentCycle: number;
  completedCycles: number;
  fillPercentage: number; // Always [0, 100) for active cycle
  isLowLevel: boolean;
  lastRefillDate: string | null;
  lastRefillCreatedAt: string | null;
  lastRefillQuantityGrams: number | null;
  lastPrintReading: number | null;
  lastTotalPrintsOut: number | null;
  totalPrints: number | null;
  currentCyclePrints: number | null;
  cycleSummaries: CyclePrintSummary[];
  timelineAsc: ComputedRefillEntry[];
  timelineDesc: ComputedRefillEntry[];
}

export interface ComputedPartChangeEntry extends PartChangeRecord {
  partName: string;
  cycleNumber: number;
  daysLasted: number | null;
  previousPrintReading: number | null;
  printsInCycle: number | null;
}

export interface ComputedPartStats {
  part: MachinePart;
  changeCount: number;
  lastChangedDate: string | null;
  lastChangedCreatedAt: string | null;
  lastPrintReading: number | null;
  lastCyclePrints: number | null;
  lastDaysLasted: number | null;
  totalPrintsTracked: number | null;
  historyDesc: ComputedPartChangeEntry[];
}

export interface DashboardSummary {
  totalDrums: number;
  totalRefillEntries: number;
  totalGramsRefilled: number;
  latestRefillDate: string | null;
  latestRefillCreatedAt: string | null;
  latestRefillDrumId: DrumId | null;
}

export type AppView = 'dashboard' | 'parts' | 'history' | 'details' | 'settings';
