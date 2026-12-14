import type { DrumConfig, DrumId, TrackerState } from '../types/tracker.ts';

export const DRUM_ORDER: DrumId[] = ['C', 'M', 'Y', 'K'];

export const DEFAULT_DRUMS: Record<DrumId, DrumConfig> = {
  C: {
    id: 'C',
    name: 'Cyan',
    color: '#00AEEF',
    accentSoft: 'rgba(0, 174, 239, 0.12)',
    maxCapacityGrams: 500,
    initialQuantityGrams: 0,
  },
  M: {
    id: 'M',
    name: 'Magenta',
    color: '#EC008C',
    accentSoft: 'rgba(236, 0, 140, 0.12)',
    maxCapacityGrams: 500,
    initialQuantityGrams: 0,
  },
  Y: {
    id: 'Y',
    name: 'Yellow',
    color: '#F5D900',
    accentSoft: 'rgba(245, 217, 0, 0.18)',
    maxCapacityGrams: 500,
    initialQuantityGrams: 0,
  },
  K: {
    id: 'K',
    name: 'Black',
    color: '#252525',
    accentSoft: 'rgba(37, 37, 37, 0.1)',
    maxCapacityGrams: 600,
    initialQuantityGrams: 0,
  },
};

export function createDefaultState(): TrackerState {
  return {
    version: 1,
    drums: {
      C: { ...DEFAULT_DRUMS.C },
      M: { ...DEFAULT_DRUMS.M },
      Y: { ...DEFAULT_DRUMS.Y },
      K: { ...DEFAULT_DRUMS.K },
    },
    refills: [],
    parts: [],
    partChanges: [],
    preferences: {
      lowLevelWarningPercent: 20,
      decimalPlaces: 1,
    },
  };
}
