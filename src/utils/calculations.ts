import type {
  ComputedDrumStats,
  ComputedPartChangeEntry,
  ComputedPartStats,
  ComputedRefillEntry,
  CyclePrintSummary,
  DashboardSummary,
  DrumConfig,
  DrumId,
  MachinePart,
  PartChangeRecord,
  RefillRecord,
  TrackerState,
} from '../types/tracker.ts';
import { DRUM_ORDER } from './defaults.ts';

/**
 * Round to 3 decimal places to prevent IEEE 754 floating-point drift on grams.
 */
export function roundGrams(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatGrams(value: number, decimalPlaces: 0 | 1 | 2 = 1): string {
  const rounded = roundGrams(value);
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.001;
  if (isWhole && decimalPlaces <= 1) {
    return `${Math.round(rounded).toLocaleString()} gm`;
  }
  return `${rounded.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimalPlaces,
  })} gm`;
}

export function formatPercentage(value: number): string {
  const clamped = Math.max(0, Math.min(100, value));
  const rounded = Math.round(clamped * 10) / 10;
  return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
}

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatDateObject(date: Date): string {
  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month}, ${year}`;
}

export function formatDisplayDate(dateStr: string | null): string {
  if (!dateStr) return 'Never';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11) return dateStr;
  return `${day} ${SHORT_MONTHS[month]}, ${year}`;
}

export function formatDisplayDateTime(
  dateStr: string | null,
  isoTimestamp: string | null
): string {
  if (!dateStr) return 'No refills yet';
  const datePart = formatDisplayDate(dateStr);
  if (!isoTimestamp) return datePart;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return datePart;
  const timePart = parsed.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

export function diffDaysBetweenDateStrings(olderDate: string, newerDate: string): number | null {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(olderDate);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(newerDate);
  if (!m1 || !m2) return null;
  const utc1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const utc2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.max(0, Math.round((utc2 - utc1) / 86400000));
}

export function formatDaysLasted(days: number | null): string {
  if (days === null) return 'First refill';
  if (days === 0) return 'Same day';
  if (days === 1) return '1 day';
  return `${days} days`;
}

export function formatPrints(prints: number | null): string {
  if (prints === null) return '—';
  const rounded = Math.round(prints);
  return `${rounded.toLocaleString()} ${rounded === 1 ? 'print' : 'prints'}`;
}

export function compareRefillsChronologicalAsc(a: RefillRecord, b: RefillRecord): number {
  if (a.date !== b.date) {
    return a.date < b.date ? -1 : 1;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function calculateFillPercentage(currentGrams: number, maxCapacityGrams: number): number {
  if (maxCapacityGrams <= 0) return 0;
  const pct = (currentGrams / maxCapacityGrams) * 100;
  return Math.round(Math.max(0, Math.min(100, pct)) * 100) / 100;
}

export function computeDrumStats(
  config: DrumConfig,
  allRefills: RefillRecord[],
  lowLevelWarningPercent: number
): ComputedDrumStats {
  const drumRefills = allRefills
    .filter((r) => r.drumId === config.id)
    .sort(compareRefillsChronologicalAsc);

  const cap = config.maxCapacityGrams > 0 ? config.maxCapacityGrams : 1;
  let running = roundGrams(Math.max(0, config.initialQuantityGrams));
  let completedCycles = 0;

  if (running >= cap - 0.0001) {
    const initialDone = Math.floor((running + 0.0001) / cap);
    completedCycles += initialDone;
    running = Math.max(0, roundGrams(running - initialDone * cap));
  }

  let currentCycle = 1 + completedCycles;
  let totalRefilled = 0;
  let lastKnownReading: number | null = null;
  let cycleStartReading: number | null = null;
  let currentCycleGrams = 0;
  let currentCycleLatestReading: number | null = null;
  let cycleStartDate: string | null = null;
  let cycleEndDate: string | null = null;
  let totalPrintsSum = 0;
  let hasAnyPrintDelta = false;
  const cycleSummaries: CyclePrintSummary[] = [];

  const timelineAsc: ComputedRefillEntry[] = drumRefills.map((record, index) => {
    const previousQuantityGrams = running;
    const cycleAtStart = currentCycle;
    const sum = roundGrams(running + record.quantityGrams);
    totalRefilled = roundGrams(totalRefilled + record.quantityGrams);
    currentCycleGrams = roundGrams(currentCycleGrams + record.quantityGrams);

    if (cycleStartDate === null) {
      cycleStartDate = record.date;
    }
    cycleEndDate = record.date;

    const previousPrintReading = lastKnownReading;
    const hasReading =
      typeof record.printReading === 'number' && Number.isFinite(record.printReading);
    const reading = hasReading ? Math.round(record.printReading!) : null;

    if (cycleStartReading === null && reading !== null) {
      cycleStartReading = reading;
    }

    const printsSincePreviousRefill =
      reading !== null && lastKnownReading !== null && reading >= lastKnownReading
        ? reading - lastKnownReading
        : null;

    if (printsSincePreviousRefill !== null) {
      totalPrintsSum += printsSincePreviousRefill;
      hasAnyPrintDelta = true;
    }

    if (reading !== null) {
      lastKnownReading = reading;
      currentCycleLatestReading = reading;
    }

    let cyclesCompletedNow = 0;
    let cyclePrintsTotal: number | null = null;

    if (sum >= cap - 0.0001) {
      cyclesCompletedNow = Math.floor((sum + 0.0001) / cap);
      running = Math.max(0, roundGrams(sum - cyclesCompletedNow * cap));
      completedCycles += cyclesCompletedNow;
      currentCycle += cyclesCompletedNow;

      if (
        reading !== null &&
        cycleStartReading !== null &&
        reading >= cycleStartReading
      ) {
        cyclePrintsTotal = reading - cycleStartReading;
      }

      cycleSummaries.push({
        cycleNumber: cycleAtStart,
        totalGramsAdded: currentCycleGrams,
        totalPrints: cyclePrintsTotal,
        startReading: cycleStartReading,
        endReading: reading,
        startDate: cycleStartDate,
        endDate: cycleEndDate,
        completed: true,
      });

      // Next cycle starts anchored at the latest meter reading
      cycleStartReading = reading ?? lastKnownReading;
      currentCycleGrams = running;
      currentCycleLatestReading = reading ?? lastKnownReading;
      cycleStartDate = running > 0.0001 ? record.date : null;
      cycleEndDate = running > 0.0001 ? record.date : null;
    } else {
      running = sum;
    }

    const prevRecord = index > 0 ? drumRefills[index - 1] : null;
    const daysSincePreviousRefill = prevRecord
      ? diffDaysBetweenDateStrings(prevRecord.date, record.date)
      : null;

    return {
      ...record,
      previousQuantityGrams,
      newQuantityGrams: running,
      previousFilledGrams: prevRecord ? prevRecord.quantityGrams : null,
      previousPrintReading,
      fillPercentAfter: calculateFillPercentage(running, cap),
      cycleNumber: cycleAtStart,
      cyclesCompletedNow,
      daysSincePreviousRefill,
      printsSincePreviousRefill,
      cyclePrintsTotal,
    };
  });

  const currentCyclePrints =
    cycleStartReading !== null &&
    currentCycleLatestReading !== null &&
    currentCycleLatestReading >= cycleStartReading
      ? currentCycleLatestReading - cycleStartReading
      : null;

  if (timelineAsc.length > 0 && currentCycleGrams > 0.0001) {
    cycleSummaries.push({
      cycleNumber: currentCycle,
      totalGramsAdded: currentCycleGrams,
      totalPrints: currentCyclePrints,
      startReading: cycleStartReading,
      endReading: currentCycleLatestReading,
      startDate: cycleStartDate,
      endDate: cycleEndDate,
      completed: false,
    });
  }

  const currentQuantityGrams = running;
  const fillPercentage = calculateFillPercentage(currentQuantityGrams, cap);
  const timelineDesc = [...timelineAsc].reverse();
  const latest = timelineDesc[0] ?? null;
  const lastTotalPrintsOut =
    latest === null
      ? null
      : latest.cyclePrintsTotal !== null
        ? latest.cyclePrintsTotal
        : latest.printsSincePreviousRefill;

  return {
    config,
    currentQuantityGrams,
    totalRefilledGrams: totalRefilled,
    refillCount: timelineAsc.length,
    currentCycle,
    completedCycles,
    fillPercentage,
    isLowLevel: fillPercentage < lowLevelWarningPercent,
    lastRefillDate: latest ? latest.date : null,
    lastRefillCreatedAt: latest ? latest.createdAt : null,
    lastRefillQuantityGrams: latest ? latest.quantityGrams : null,
    lastPrintReading: lastKnownReading,
    lastTotalPrintsOut,
    totalPrints: hasAnyPrintDelta ? totalPrintsSum : null,
    currentCyclePrints,
    cycleSummaries: [...cycleSummaries].reverse(),
    timelineAsc,
    timelineDesc,
  };
}

export function computeAllStats(state: TrackerState): {
  byDrum: Record<DrumId, ComputedDrumStats>;
  allComputedRefillsDesc: ComputedRefillEntry[];
  summary: DashboardSummary;
} {
  const byDrum = {} as Record<DrumId, ComputedDrumStats>;
  const allEntries: ComputedRefillEntry[] = [];

  for (const id of DRUM_ORDER) {
    const stats = computeDrumStats(
      state.drums[id],
      state.refills,
      state.preferences.lowLevelWarningPercent
    );
    byDrum[id] = stats;
    allEntries.push(...stats.timelineAsc);
  }

  const allComputedRefillsDesc = [...allEntries].sort(
    (a, b) => -compareRefillsChronologicalAsc(a, b)
  );

  const totalGramsRefilled = roundGrams(
    allEntries.reduce((sum, entry) => sum + entry.quantityGrams, 0)
  );

  const latestEntry = allComputedRefillsDesc[0] ?? null;
  const latestRefillDate = latestEntry?.date ?? null;
  const latestRefillCreatedAt = latestEntry?.createdAt ?? null;
  const latestRefillDrumId = latestEntry?.drumId ?? null;

  return {
    byDrum,
    allComputedRefillsDesc,
    summary: {
      totalDrums: DRUM_ORDER.length,
      totalRefillEntries: allEntries.length,
      totalGramsRefilled,
      latestRefillDate,
      latestRefillCreatedAt,
      latestRefillDrumId,
    },
  };
}

export interface CyclePreviewResult {
  remainingBeforeFull: number;
  willCompleteCycle: boolean;
  cyclesCompletedCount: number;
  nextCycleNumber: number;
  nextCycleGrams: number;
}

/**
 * Previews what happens when adding or editing a refill, including
 * automatic rollover to a new empty cycle when the drum reaches max capacity.
 */
export function previewRefillCycleImpact(
  drum: DrumConfig,
  refills: RefillRecord[],
  candidate: {
    id?: string;
    quantityGrams: number;
    date: string;
    createdAt?: string;
  }
): CyclePreviewResult {
  const baseStats = computeDrumStats(
    drum,
    candidate.id ? refills.filter((r) => r.id !== candidate.id) : refills,
    0
  );
  const remainingBeforeFull = roundGrams(
    Math.max(0, drum.maxCapacityGrams - baseStats.currentQuantityGrams)
  );

  const nowIso = new Date().toISOString();
  const nextRefills = candidate.id
    ? refills.map((r) =>
        r.id === candidate.id
          ? {
              ...r,
              drumId: drum.id,
              quantityGrams: candidate.quantityGrams,
              date: candidate.date,
            }
          : r
      )
    : [
        ...refills,
        {
          id: '__candidate__',
          drumId: drum.id,
          quantityGrams: candidate.quantityGrams,
          date: candidate.date,
          notes: '',
          createdAt: candidate.createdAt ?? nowIso,
        },
      ];

  const afterStats = computeDrumStats(drum, nextRefills, 0);
  const cyclesCompletedCount = Math.max(0, afterStats.completedCycles - baseStats.completedCycles);

  return {
    remainingBeforeFull,
    willCompleteCycle: cyclesCompletedCount > 0,
    cyclesCompletedCount,
    nextCycleNumber: afterStats.currentCycle,
    nextCycleGrams: afterStats.currentQuantityGrams,
  };
}

export function computePartStats(
  part: MachinePart,
  allChanges: PartChangeRecord[]
): ComputedPartStats {
  const changesAsc = allChanges
    .filter((c) => c.partId === part.id)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  let lastReading: number | null = null;
  let totalPrintsSum = 0;
  let hasPrints = false;

  const historyAsc: ComputedPartChangeEntry[] = changesAsc.map((record, index) => {
    const prev = index > 0 ? changesAsc[index - 1] : null;
    const daysLasted = prev ? diffDaysBetweenDateStrings(prev.date, record.date) : null;
    const previousPrintReading = lastReading;
    const reading =
      typeof record.printReading === 'number' && Number.isFinite(record.printReading)
        ? Math.round(record.printReading)
        : null;

    const printsInCycle =
      reading !== null && lastReading !== null && reading >= lastReading
        ? reading - lastReading
        : null;

    if (printsInCycle !== null) {
      totalPrintsSum += printsInCycle;
      hasPrints = true;
    }
    if (reading !== null) {
      lastReading = reading;
    }

    return {
      ...record,
      partName: part.name,
      cycleNumber: index + 1,
      daysLasted,
      previousPrintReading,
      printsInCycle,
    };
  });

  const historyDesc = [...historyAsc].reverse();
  const latest = historyDesc[0] ?? null;

  return {
    part,
    changeCount: historyAsc.length,
    lastChangedDate: latest ? latest.date : null,
    lastChangedCreatedAt: latest ? latest.createdAt : null,
    lastPrintReading: lastReading,
    lastCyclePrints: latest ? latest.printsInCycle : null,
    lastDaysLasted: latest ? latest.daysLasted : null,
    totalPrintsTracked: hasPrints ? totalPrintsSum : null,
    historyDesc,
  };
}

export function computeAllPartsStats(
  parts: MachinePart[],
  partChanges: PartChangeRecord[]
): {
  partStats: ComputedPartStats[];
  allPartChangesDesc: ComputedPartChangeEntry[];
} {
  const partStats = parts.map((p) => computePartStats(p, partChanges));
  const allPartChangesDesc = partStats
    .flatMap((s) => s.historyDesc)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date > b.date ? -1 : 1;
      if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt ? -1 : 1;
      return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
    });

  return { partStats, allPartChangesDesc };
}
