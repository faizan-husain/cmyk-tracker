import type {
  AppPreferences,
  DrumConfig,
  DrumId,
  MachinePart,
  PartChangeRecord,
  RefillRecord,
  TrackerState,
} from '../types/tracker.ts';
import { createDefaultState, DEFAULT_DRUMS, DRUM_ORDER } from './defaults.ts';
import { roundGrams } from './calculations.ts';

export const STORAGE_KEY = 'cmyk_drum_tracker_v1';
const IDB_NAME = 'cmyk_drum_tracker_db';
const IDB_STORE = 'tracker_state';
const IDB_KEY = 'current';

export interface LoadStorageResult {
  state: TrackerState;
  corrupted: boolean;
  hadStoredData: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidDrumId(value: unknown): value is DrumId {
  return value === 'C' || value === 'M' || value === 'Y' || value === 'K';
}

function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `refill_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function validateAndNormalizeState(
  raw: unknown,
  options: { strict?: boolean } = {}
): { ok: true; state: TrackerState } | { ok: false; error: string } {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  if (options.strict && raw.version !== 1) {
    return { ok: false, error: 'Unsupported or missing backup version (expected version 1).' };
  }

  const defaults = createDefaultState();

  if (options.strict && !isRecord(raw.drums)) {
    return { ok: false, error: 'Missing or invalid "drums" configuration object.' };
  }

  const rawDrums = isRecord(raw.drums) ? raw.drums : {};
  const drums = {} as Record<DrumId, DrumConfig>;

  for (const id of DRUM_ORDER) {
    const base = DEFAULT_DRUMS[id];
    const candidate = rawDrums[id];

    if (!isRecord(candidate)) {
      if (options.strict) {
        return { ok: false, error: `Missing configuration for drum "${id}" (${base.name}).` };
      }
      drums[id] = { ...base };
      continue;
    }

    const maxCap = candidate.maxCapacityGrams;
    const initQty = candidate.initialQuantityGrams;

    if (options.strict) {
      if (!isFinitePositive(maxCap)) {
        return { ok: false, error: `Drum "${id}" has an invalid maxCapacityGrams.` };
      }
      if (!isFiniteNonNegative(initQty)) {
        return { ok: false, error: `Drum "${id}" has an invalid initialQuantityGrams.` };
      }
    }

    drums[id] = {
      id,
      name: base.name,
      color: base.color,
      accentSoft: base.accentSoft,
      maxCapacityGrams: isFinitePositive(maxCap) ? roundGrams(maxCap) : base.maxCapacityGrams,
      initialQuantityGrams: isFiniteNonNegative(initQty)
        ? roundGrams(initQty)
        : base.initialQuantityGrams,
    };
  }

  if (options.strict && !Array.isArray(raw.refills)) {
    return { ok: false, error: 'Missing or invalid "refills" array.' };
  }

  const rawRefills = Array.isArray(raw.refills) ? raw.refills : [];
  const refills: RefillRecord[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawRefills.length; i++) {
    const item = rawRefills[i];
    if (!isRecord(item)) {
      if (options.strict) {
        return { ok: false, error: `Refill entry #${i + 1} is not an object.` };
      }
      continue;
    }

    if (!isValidDrumId(item.drumId)) {
      if (options.strict) {
        return { ok: false, error: `Refill entry #${i + 1} has an invalid drumId.` };
      }
      continue;
    }

    if (!isFinitePositive(item.quantityGrams)) {
      if (options.strict) {
        return { ok: false, error: `Refill entry #${i + 1} must have a positive quantityGrams.` };
      }
      continue;
    }

    let printReading: number | undefined;
    if (item.printReading !== undefined && item.printReading !== null) {
      if (isFiniteNonNegative(item.printReading)) {
        printReading = Math.round(item.printReading);
      } else if (options.strict) {
        return {
          ok: false,
          error: `Refill entry #${i + 1} has an invalid printReading.`,
        };
      }
    }

    if (!isValidDateString(item.date)) {
      if (options.strict) {
        return {
          ok: false,
          error: `Refill entry #${i + 1} has an invalid date (expected YYYY-MM-DD).`,
        };
      }
      continue;
    }

    const id =
      typeof item.id === 'string' && item.id.trim() && !seenIds.has(item.id)
        ? item.id
        : generateId();
    seenIds.add(id);

    const createdAt =
      typeof item.createdAt === 'string' && !Number.isNaN(Date.parse(item.createdAt))
        ? item.createdAt
        : new Date().toISOString();

    const updatedAt =
      typeof item.updatedAt === 'string' && !Number.isNaN(Date.parse(item.updatedAt))
        ? item.updatedAt
        : undefined;

    refills.push({
      id,
      drumId: item.drumId,
      quantityGrams: roundGrams(item.quantityGrams),
      ...(printReading !== undefined ? { printReading } : {}),
      date: item.date,
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 500) : '',
      createdAt,
      ...(updatedAt ? { updatedAt } : {}),
    });
  }

  // Validate machine parts & part change records (optional in older v1 backups)
  const rawParts = Array.isArray(raw.parts) ? raw.parts : [];
  const parts: MachinePart[] = [];
  const validPartIds = new Set<string>();
  for (let i = 0; i < rawParts.length; i++) {
    const p = rawParts[i];
    if (!isRecord(p) || typeof p.name !== 'string' || !p.name.trim()) continue;
    const pid =
      typeof p.id === 'string' && p.id.trim() && !validPartIds.has(p.id)
        ? p.id
        : generateId();
    validPartIds.add(pid);
    parts.push({
      id: pid,
      name: p.name.trim().slice(0, 80),
      createdAt:
        typeof p.createdAt === 'string' && !Number.isNaN(Date.parse(p.createdAt))
          ? p.createdAt
          : new Date().toISOString(),
    });
  }

  const rawPartChanges = Array.isArray(raw.partChanges) ? raw.partChanges : [];
  const partChanges: PartChangeRecord[] = [];
  const seenChangeIds = new Set<string>();
  for (let i = 0; i < rawPartChanges.length; i++) {
    const ch = rawPartChanges[i];
    if (!isRecord(ch) || typeof ch.partId !== 'string' || !validPartIds.has(ch.partId)) continue;
    if (!isValidDateString(ch.date)) continue;
    let printReading: number | undefined;
    if (ch.printReading !== undefined && ch.printReading !== null && isFiniteNonNegative(ch.printReading)) {
      printReading = Math.round(ch.printReading);
    }
    const cid =
      typeof ch.id === 'string' && ch.id.trim() && !seenChangeIds.has(ch.id)
        ? ch.id
        : generateId();
    seenChangeIds.add(cid);
    partChanges.push({
      id: cid,
      partId: ch.partId,
      date: ch.date,
      ...(printReading !== undefined ? { printReading } : {}),
      notes: typeof ch.notes === 'string' ? ch.notes.slice(0, 500) : '',
      createdAt:
        typeof ch.createdAt === 'string' && !Number.isNaN(Date.parse(ch.createdAt))
          ? ch.createdAt
          : new Date().toISOString(),
      ...(typeof ch.updatedAt === 'string' && !Number.isNaN(Date.parse(ch.updatedAt))
        ? { updatedAt: ch.updatedAt }
        : {}),
    });
  }

  const rawPrefs = isRecord(raw.preferences) ? raw.preferences : {};
  const threshold = rawPrefs.lowLevelWarningPercent;
  const decimals = rawPrefs.decimalPlaces;

  const preferences: AppPreferences = {
    lowLevelWarningPercent:
      typeof threshold === 'number' && Number.isFinite(threshold) && threshold >= 0 && threshold <= 100
        ? Math.round(threshold)
        : defaults.preferences.lowLevelWarningPercent,
    decimalPlaces:
      decimals === 0 || decimals === 1 || decimals === 2
        ? decimals
        : defaults.preferences.decimalPlaces,
  };

  return {
    ok: true,
    state: {
      version: 1,
      drums,
      refills,
      parts,
      partChanges,
      preferences,
    },
  };
}

export function loadStateFromStorage(): LoadStorageResult {
  try {
    const rawText = window.localStorage.getItem(STORAGE_KEY);
    if (!rawText) {
      return { state: createDefaultState(), corrupted: false, hadStoredData: false };
    }
    const parsed: unknown = JSON.parse(rawText);
    const result = validateAndNormalizeState(parsed, { strict: false });
    if (!result.ok) {
      return { state: createDefaultState(), corrupted: true, hadStoredData: true };
    }
    return { state: result.state, corrupted: false, hadStoredData: true };
  } catch {
    return { state: createDefaultState(), corrupted: true, hadStoredData: true };
  }
}

function openMirrorDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function mirrorStateToIndexedDB(state: TrackerState): Promise<void> {
  const db = await openMirrorDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } finally {
    db.close();
  }
}

export async function restoreStateFromIndexedDB(): Promise<TrackerState | null> {
  const db = await openMirrorDb();
  if (!db) return null;
  try {
    const raw = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
    if (!raw) return null;
    const validated = validateAndNormalizeState(raw, { strict: false });
    return validated.ok ? validated.state : null;
  } finally {
    db.close();
  }
}

export async function requestDurableStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore if unsupported
  }
  return false;
}

export function saveStateToStorage(state: TrackerState): boolean {
  let ok = false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    ok = true;
  } catch {
    ok = false;
  }
  // Fire-and-forget redundant IndexedDB mirror for device restart durability
  void mirrorStateToIndexedDB(state);
  return ok;
}

export function parseBackupFileText(
  text: string
): { ok: true; state: TrackerState } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' };
  }
  return validateAndNormalizeState(parsed, { strict: true });
}
