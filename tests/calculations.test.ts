import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  calculateFillPercentage,
  computeAllPartsStats,
  computeAllStats,
  computeDrumStats,
  formatDaysLasted,
  formatDisplayDate,
  formatDisplayDateTime,
  formatGrams,
  formatPercentage,
  formatPrints,
  previewRefillCycleImpact,
} from '../src/utils/calculations.ts';
import { createDefaultState, DEFAULT_DRUMS, DRUM_ORDER } from '../src/utils/defaults.ts';
import {
  loadStateFromStorage,
  parseBackupFileText,
  saveStateToStorage,
  STORAGE_KEY,
  validateAndNormalizeState,
} from '../src/utils/storage.ts';

// 1. Partial refill + days lasted
{
  const drum = { ...DEFAULT_DRUMS.C, maxCapacityGrams: 500, initialQuantityGrams: 0 };
  const initialRefills = [
    {
      id: 'r1',
      drumId: 'C' as const,
      quantityGrams: 250,
      date: '2026-12-10',
      notes: 'Initial fill',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ];
  const before = computeDrumStats(drum, initialRefills, 20);
  assert.equal(before.currentQuantityGrams, 250);
  assert.equal(before.fillPercentage, 50);
  assert.equal(before.currentCycle, 1);

  const after = computeDrumStats(
    drum,
    [
      ...initialRefills,
      {
        id: 'r2',
        drumId: 'C' as const,
        quantityGrams: 100,
        date: '2026-12-14',
        notes: 'Top up',
        createdAt: '2026-12-14T10:00:00.000Z',
      },
    ],
    20
  );
  assert.equal(after.currentQuantityGrams, 350);
  assert.equal(after.fillPercentage, 70);
  assert.equal(after.currentCycle, 1);
  assert.equal(after.timelineAsc[1].previousQuantityGrams, 250);
  assert.equal(after.timelineAsc[1].newQuantityGrams, 350);
  assert.equal(after.timelineAsc[0].daysSincePreviousRefill, null);
  assert.equal(after.timelineAsc[1].daysSincePreviousRefill, 4);
  assert.equal(formatDaysLasted(null), 'First refill');
  assert.equal(formatDaysLasted(0), 'Same day');
  assert.equal(formatDaysLasted(1), '1 day');
  assert.equal(formatDaysLasted(4), '4 days');
}

// 2. Exact full & excess rollover starts a new empty/rolled-over cycle
{
  const drum = { ...DEFAULT_DRUMS.C, maxCapacityGrams: 500, initialQuantityGrams: 0 };
  const refills = [
    {
      id: 'r1',
      drumId: 'C' as const,
      quantityGrams: 250,
      date: '2026-12-10',
      notes: '',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
  ];

  // Preview hitting exact 500 gm -> completes Cycle 1, resets to 0 gm (Cycle 2)
  const exactPreview = previewRefillCycleImpact(drum, refills, {
    quantityGrams: 250,
    date: '2026-12-14',
  });
  assert.equal(exactPreview.willCompleteCycle, true);
  assert.equal(exactPreview.cyclesCompletedCount, 1);
  assert.equal(exactPreview.nextCycleNumber, 2);
  assert.equal(exactPreview.nextCycleGrams, 0);

  const exactStats = computeDrumStats(
    drum,
    [
      ...refills,
      {
        id: 'r2',
        drumId: 'C' as const,
        quantityGrams: 250,
        date: '2026-12-14',
        notes: 'Full cycle',
        createdAt: '2026-12-14T10:00:00.000Z',
      },
    ],
    20
  );
  assert.equal(exactStats.currentCycle, 2);
  assert.equal(exactStats.completedCycles, 1);
  assert.equal(exactStats.currentQuantityGrams, 0);
  assert.equal(exactStats.fillPercentage, 0);
  assert.equal(exactStats.timelineAsc[1].cyclesCompletedNow, 1);

  // Excess rollover: 250 + 350 = 600 on 500 cap -> Cycle 2 with 100 gm (20%)
  const rolloverStats = computeDrumStats(
    drum,
    [
      ...refills,
      {
        id: 'r2',
        drumId: 'C' as const,
        quantityGrams: 350,
        date: '2026-12-14',
        notes: 'Rollover',
        createdAt: '2026-12-14T10:00:00.000Z',
      },
    ],
    20
  );
  assert.equal(rolloverStats.currentCycle, 2);
  assert.equal(rolloverStats.completedCycles, 1);
  assert.equal(rolloverStats.currentQuantityGrams, 100);
  assert.equal(rolloverStats.fillPercentage, 20);
}

// 3. All four CMYK drums refill isolation + summary stats
{
  const state = createDefaultState();
  state.refills.push(
    {
      id: 'c1',
      drumId: 'C',
      quantityGrams: 125.5,
      date: '2026-12-10',
      notes: 'Cyan batch',
      createdAt: '2026-12-10T09:00:00.000Z',
    },
    {
      id: 'm1',
      drumId: 'M',
      quantityGrams: 250,
      date: '2026-12-11',
      notes: 'Magenta batch',
      createdAt: '2026-12-11T09:00:00.000Z',
    },
    {
      id: 'y1',
      drumId: 'Y',
      quantityGrams: 400,
      date: '2026-12-12',
      notes: 'Yellow batch',
      createdAt: '2026-12-12T09:00:00.000Z',
    },
    {
      id: 'k1',
      drumId: 'K',
      quantityGrams: 450,
      date: '2026-12-14',
      notes: 'Black batch',
      createdAt: '2026-12-14T09:00:00.000Z',
    }
  );
  const all = computeAllStats(state);
  assert.equal(all.summary.totalDrums, 4);
  assert.equal(all.summary.totalRefillEntries, 4);
  assert.equal(all.summary.totalGramsRefilled, 1225.5);
  assert.equal(all.summary.latestRefillDate, '2026-12-14');
  assert.equal(all.summary.latestRefillCreatedAt, '2026-12-14T09:00:00.000Z');
  assert.equal(all.summary.latestRefillDrumId, 'K');
  assert.equal(formatDisplayDate('2026-12-14'), '14 Dec, 2026');
  assert.equal(formatDisplayDateTime(null, null), 'No refills yet');
  assert.ok(
    formatDisplayDateTime(all.summary.latestRefillDate, all.summary.latestRefillCreatedAt).startsWith(
      '14 Dec, 2026'
    )
  );
  assert.equal(all.byDrum.C.fillPercentage, 25.1);
  assert.equal(all.byDrum.M.fillPercentage, 50);
  assert.equal(all.byDrum.Y.fillPercentage, 80);
  assert.equal(all.byDrum.K.fillPercentage, 75);
  assert.equal(formatGrams(125.5, 1), '125.5 gm');
  assert.equal(formatPercentage(25.1), '25.1%');
}

// 4. Editing or deleting an old refill recalculates cycles and quantities
{
  const drum = { ...DEFAULT_DRUMS.M, maxCapacityGrams: 500, initialQuantityGrams: 50 };
  const refills = [
    {
      id: 'r1',
      drumId: 'M' as const,
      quantityGrams: 300,
      date: '2026-12-01',
      notes: 'First',
      createdAt: '2026-12-01T08:00:00.000Z',
    },
    {
      id: 'r2',
      drumId: 'M' as const,
      quantityGrams: 200,
      date: '2026-12-05',
      notes: 'Second',
      createdAt: '2026-12-05T08:00:00.000Z',
    },
  ];
  // 50 + 300 + 200 = 550 -> Cycle 2 with 50 gm
  const beforeEdit = computeDrumStats(drum, refills, 20);
  assert.equal(beforeEdit.currentCycle, 2);
  assert.equal(beforeEdit.currentQuantityGrams, 50);

  // Edit r1 from 300 -> 100 -> total 350 -> back to Cycle 1 with 350 gm
  const edited = refills.map((r) => (r.id === 'r1' ? { ...r, quantityGrams: 100 } : r));
  const statsEdited = computeDrumStats(drum, edited, 20);
  assert.equal(statsEdited.currentCycle, 1);
  assert.equal(statsEdited.currentQuantityGrams, 350);

  // Delete r2 -> Cycle 1 with 150 gm
  const deleted = edited.filter((r) => r.id !== 'r2');
  const statsDeleted = computeDrumStats(drum, deleted, 20);
  assert.equal(statsDeleted.currentCycle, 1);
  assert.equal(statsDeleted.currentQuantityGrams, 150);
}

// 5. Capacity change recalculates cycles & fill percentage without altering refill history
{
  const state = createDefaultState();
  state.drums.K.maxCapacityGrams = 600;
  state.refills.push({
    id: 'k1',
    drumId: 'K',
    quantityGrams: 450,
    date: '2026-12-12',
    notes: '',
    createdAt: '2026-12-12T10:00:00.000Z',
  });
  let computed = computeAllStats(state);
  assert.equal(computed.byDrum.K.currentCycle, 1);
  assert.equal(computed.byDrum.K.fillPercentage, 75);

  // Lower capacity to 400 -> 450 rolls into Cycle 2 with 50 gm (12.5%)
  state.drums.K.maxCapacityGrams = 400;
  computed = computeAllStats(state);
  assert.equal(computed.byDrum.K.currentCycle, 2);
  assert.equal(computed.byDrum.K.completedCycles, 1);
  assert.equal(computed.byDrum.K.currentQuantityGrams, 50);
  assert.equal(computed.byDrum.K.fillPercentage, 12.5);
  assert.equal(computed.byDrum.K.refillCount, 1);
  assert.equal(calculateFillPercentage(50, 400), 12.5);
}

// 6. Backup validation & localStorage corruption recovery
{
  const badJson = parseBackupFileText('{not valid json');
  assert.equal(badJson.ok, false);

  const missingDrum = validateAndNormalizeState(
    { version: 1, drums: { C: { maxCapacityGrams: 500, initialQuantityGrams: 0 } }, refills: [] },
    { strict: true }
  );
  assert.equal(missingDrum.ok, false);

  const badDate = parseBackupFileText(
    JSON.stringify({
      ...createDefaultState(),
      refills: [
        {
          id: 'bad',
          drumId: 'C',
          quantityGrams: 50,
          date: '2026-02-31',
          notes: '',
          createdAt: '2026-12-14T10:00:00.000Z',
        },
      ],
    })
  );
  assert.equal(badDate.ok, false);

  const valid = parseBackupFileText(JSON.stringify(createDefaultState()));
  assert.equal(valid.ok, true);

  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };

  store.set(STORAGE_KEY, '{corrupted_json');
  const recovered = loadStateFromStorage();
  assert.equal(recovered.corrupted, true);
  assert.deepEqual(Object.keys(recovered.state.drums), DRUM_ORDER);

  const sample = createDefaultState();
  sample.refills.push({
    id: 'save-1',
    drumId: 'Y',
    quantityGrams: 120,
    date: '2026-12-14',
    notes: 'Persisted',
    createdAt: '2026-12-14T10:00:00.000Z',
  });
  assert.equal(saveStateToStorage(sample), true);
  const reloaded = loadStateFromStorage();
  assert.equal(reloaded.corrupted, false);
  assert.equal(reloaded.hadStoredData, true);
  assert.equal(reloaded.state.refills.length, 1);
  assert.equal(reloaded.state.refills[0].quantityGrams, 120);
}

// 7. Verify built PWA dist artifacts & service worker precache list
{
  const distDir = resolve('dist');
  assert.equal(existsSync(join(distDir, 'index.html')), true);
  assert.equal(existsSync(join(distDir, 'manifest.webmanifest')), true);
  assert.equal(existsSync(join(distDir, 'sw.js')), true);

  const manifest = JSON.parse(readFileSync(join(distDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'CMYK Tracker');
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    const rel = String(icon.src).replace(/^\.\//, '');
    assert.equal(existsSync(join(distDir, rel)), true, `Missing icon ${rel}`);
  }

  const swText = readFileSync(join(distDir, 'sw.js'), 'utf8');
  assert.equal(swText.includes('/* __PRECACHE_ASSETS__ */'), false, 'SW assets not injected');
  const assetMatches = [...swText.matchAll(/'\.\/(assets\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(assetMatches.length >= 2, 'Expected built JS/CSS assets in sw.js precache');
  for (const rel of assetMatches) {
    assert.equal(existsSync(join(distDir, rel)), true, `Missing precached asset ${rel}`);
  }
}

// 8. Print reading & per-cycle prints calculation across multi-refill cycle
{
  const drum = { ...DEFAULT_DRUMS.C, maxCapacityGrams: 500, initialQuantityGrams: 0 };
  const refills = [
    {
      id: 'p1',
      drumId: 'C' as const,
      quantityGrams: 250,
      printReading: 10000,
      date: '2026-12-01',
      notes: 'Start meter',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'p2',
      drumId: 'C' as const,
      quantityGrams: 150,
      printReading: 11450,
      date: '2026-12-06',
      notes: 'Mid cycle',
      createdAt: '2026-12-06T10:00:00.000Z',
    },
    {
      id: 'p3',
      drumId: 'C' as const,
      quantityGrams: 100,
      printReading: 12800,
      date: '2026-12-10',
      notes: 'Full cycle 1',
      createdAt: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'p4',
      drumId: 'C' as const,
      quantityGrams: 200,
      printReading: 14100,
      date: '2026-12-14',
      notes: 'Cycle 2 refill',
      createdAt: '2026-12-14T10:00:00.000Z',
    },
  ];
  const stats = computeDrumStats(drum, refills, 20);
  assert.equal(stats.timelineAsc[0].printsSincePreviousRefill, null);
  assert.equal(stats.timelineAsc[1].printsSincePreviousRefill, 1450);
  assert.equal(stats.timelineAsc[2].printsSincePreviousRefill, 1350);
  assert.equal(stats.timelineAsc[2].cyclePrintsTotal, 2800);
  assert.equal(stats.timelineAsc[3].printsSincePreviousRefill, 1300);
  assert.equal(stats.currentCycle, 2);
  assert.equal(stats.currentCyclePrints, 1300);
  assert.equal(stats.lastPrintReading, 14100);
  assert.equal(stats.lastTotalPrintsOut, 1300);
  assert.equal(stats.totalPrints, 4100);
  assert.equal(stats.cycleSummaries.length, 2);
  assert.equal(stats.cycleSummaries[1].cycleNumber, 1);
  assert.equal(stats.cycleSummaries[1].totalPrints, 2800);
  assert.equal(stats.cycleSummaries[1].startDate, '2026-12-01');
  assert.equal(stats.cycleSummaries[1].endDate, '2026-12-10');
  assert.equal(stats.cycleSummaries[0].cycleNumber, 2);
  assert.equal(stats.cycleSummaries[0].totalPrints, 1300);
  assert.equal(stats.cycleSummaries[0].startDate, '2026-12-14');
  assert.equal(stats.cycleSummaries[0].endDate, '2026-12-14');
  assert.equal(stats.timelineAsc[1].previousFilledGrams, 250);
  assert.equal(stats.timelineAsc[1].previousPrintReading, 10000);
  assert.equal(formatPrints(2800), '2,800 prints');
}

// 9. Machine parts replacement date & per-cycle print calculation
{
  const parts = [
    { id: 'part-1', name: 'Pickup Roller', createdAt: '2026-12-01T10:00:00.000Z' },
  ];
  const changes = [
    {
      id: 'ch-1',
      partId: 'part-1',
      date: '2026-12-01',
      printReading: 10000,
      notes: 'New roller',
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'ch-2',
      partId: 'part-1',
      date: '2026-12-14',
      printReading: 28500,
      notes: 'Replaced worn roller',
      createdAt: '2026-12-14T10:00:00.000Z',
    },
  ];
  const res = computeAllPartsStats(parts, changes);
  assert.equal(res.partStats.length, 1);
  assert.equal(res.partStats[0].lastCyclePrints, 18500);
  assert.equal(res.partStats[0].lastDaysLasted, 13);
  assert.equal(res.partStats[0].lastChangedDate, '2026-12-14');
  assert.equal(res.allPartChangesDesc[0].printsInCycle, 18500);

  const state = createDefaultState();
  state.parts = parts;
  state.partChanges = changes;
  const parsed = parseBackupFileText(JSON.stringify(state));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.state.parts.length, 1);
    assert.equal(parsed.state.partChanges.length, 2);
  }
}

console.log('All CMYK Tracker calculation, parts, print meter, storage, and PWA tests passed.');
