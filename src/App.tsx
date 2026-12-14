import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppPreferences,
  AppView,
  ComputedPartChangeEntry,
  ComputedRefillEntry,
  DrumConfig,
  DrumId,
  MachinePart,
  PartChangeRecord,
  RefillRecord,
  TrackerState,
} from './types/tracker.ts';
import { createDefaultState } from './utils/defaults.ts';
import {
  computeAllPartsStats,
  computeAllStats,
  formatDisplayDate,
  formatGrams,
  formatPercentage,
} from './utils/calculations.ts';
import {
  generateId,
  loadStateFromStorage,
  requestDurableStorage,
  restoreStateFromIndexedDB,
  saveStateToStorage,
} from './utils/storage.ts';
import { Header } from './components/Header.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { PartsView } from './components/PartsView.tsx';
import { RefillHistoryView } from './components/RefillHistoryView.tsx';
import { DrumDetailsView } from './components/DrumDetailsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { RefillModal } from './components/RefillModal.tsx';
import { PartChangeModal } from './components/PartChangeModal.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { InstallAppModal } from './components/InstallAppModal.tsx';
import { ToastRegion, type ToastItem } from './components/ToastRegion.tsx';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'CMYK Tracker',
  parts: 'Machine Parts | CMYK Tracker',
  history: 'Refill History | CMYK Tracker',
  details: 'Drum Details | CMYK Tracker',
  settings: 'Settings | CMYK Tracker',
};

export function App() {
  const [initialLoad] = useState(() => loadStateFromStorage());
  const [state, setState] = useState<TrackerState>(initialLoad.state);
  const latestStateRef = useRef<TrackerState>(initialLoad.state);
  const [durableStorageGranted, setDurableStorageGranted] = useState<boolean | null>(null);

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedDrumId, setSelectedDrumId] = useState<DrumId>('C');
  const [historyColorFilter, setHistoryColorFilter] = useState<DrumId | 'ALL'>('ALL');

  // Modals
  const [refillModalOpen, setRefillModalOpen] = useState(false);
  const [refillModalDrumId, setRefillModalDrumId] = useState<DrumId>('C');
  const [editingRecord, setEditingRecord] = useState<RefillRecord | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<ComputedRefillEntry | null>(null);
  const [partModalOpen, setPartModalOpen] = useState(false);
  const [partModalInitialId, setPartModalInitialId] = useState<string | null>(null);
  const [partModalPresetName, setPartModalPresetName] = useState<string | undefined>(undefined);
  const [editingPartChange, setEditingPartChange] = useState<PartChangeRecord | null>(null);
  const [deletingPartChange, setDeletingPartChange] = useState<ComputedPartChangeEntry | null>(null);
  const [deletingPart, setDeletingPart] = useState<MachinePart | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  // PWA & Connectivity state
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    );
  });
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  // Toast notifications
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback(
    (kind: ToastItem['kind'], title: string, message?: string) => {
      const id = generateId();
      setToasts((prev) => [...prev.slice(-2), { id, kind, title, message }]);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  /**
   * Synchronously commits state to React + localStorage + IndexedDB mirror
   * so closing the tab or restarting mobile/PC immediately after a save never loses data.
   */
  const commitState = useCallback(
    (nextState: TrackerState) => {
      latestStateRef.current = nextState;
      setState(nextState);
      const saved = saveStateToStorage(nextState);
      if (!saved) {
        addToast(
          'warning',
          'Device storage full',
          'Could not save to localStorage. Please export a JSON backup.'
        );
      }
      if (durableStorageGranted === null) {
        void requestDurableStorage().then(setDurableStorageGranted);
      }
    },
    [addToast, durableStorageGranted]
  );

  // Recover from IndexedDB mirror if localStorage was empty or corrupted on startup
  useEffect(() => {
    let cancelled = false;
    if (!initialLoad.hadStoredData || initialLoad.corrupted) {
      void restoreStateFromIndexedDB().then((mirrored) => {
        if (cancelled || !mirrored) return;
        latestStateRef.current = mirrored;
        setState(mirrored);
        saveStateToStorage(mirrored);
        if (initialLoad.corrupted) {
          addToast(
            'info',
            'Data recovered',
            'Restored your saved records from device backup storage.'
          );
        }
      });
    }
    void requestDurableStorage().then((granted) => {
      if (!cancelled) setDurableStorageGranted(granted);
    });
    return () => {
      cancelled = true;
    };
  }, [initialLoad.hadStoredData, initialLoad.corrupted, addToast]);

  // Flush state on pagehide / tab backgrounding for mobile/PC restart safety
  useEffect(() => {
    const flush = () => {
      saveStateToStorage(latestStateRef.current);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Keep document title updated per view
  useEffect(() => {
    document.title = VIEW_TITLES[activeView];
  }, [activeView]);

  // Listen to PWA install prompt and network changes
  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      addToast('success', 'App installed', 'CMYK Tracker is ready for offline launch.');
    };
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [addToast]);

  const computed = useMemo(() => computeAllStats(state), [state]);
  const computedParts = useMemo(
    () => computeAllPartsStats(state.parts, state.partChanges),
    [state.parts, state.partChanges]
  );

  const handleOpenAddRefill = useCallback((drumId: DrumId = 'C') => {
    setEditingRecord(null);
    setRefillModalDrumId(drumId);
    setRefillModalOpen(true);
  }, []);

  const handleOpenEditRefill = useCallback((entry: ComputedRefillEntry) => {
    setEditingRecord(entry);
    setRefillModalDrumId(entry.drumId);
    setRefillModalOpen(true);
  }, []);

  const handleSaveRefill = useCallback(
    (payload: {
      id?: string;
      drumId: DrumId;
      quantityGrams: number;
      printReading?: number;
      date: string;
      notes: string;
    }) => {
      const nowIso = new Date().toISOString();
      let nextState: TrackerState;

      if (payload.id) {
        nextState = {
          ...state,
          refills: state.refills.map((r) => {
            if (r.id !== payload.id) return r;
            const updated: RefillRecord = {
              id: r.id,
              drumId: payload.drumId,
              quantityGrams: payload.quantityGrams,
              date: payload.date,
              notes: payload.notes,
              createdAt: r.createdAt,
              updatedAt: nowIso,
            };
            if (payload.printReading !== undefined) {
              updated.printReading = payload.printReading;
            }
            return updated;
          }),
        };
      } else {
        const created: RefillRecord = {
          id: generateId(),
          drumId: payload.drumId,
          quantityGrams: payload.quantityGrams,
          ...(payload.printReading !== undefined ? { printReading: payload.printReading } : {}),
          date: payload.date,
          notes: payload.notes,
          createdAt: nowIso,
        };
        nextState = {
          ...state,
          refills: [...state.refills, created],
        };
      }

      const prevCycle = computed.byDrum[payload.drumId].currentCycle;
      commitState(nextState);
      setRefillModalOpen(false);
      setEditingRecord(null);

      const nextStats = computeAllStats(nextState).byDrum[payload.drumId];
      const latestEntry = nextStats.timelineDesc[0];
      const cycleRolledOver = !payload.id && nextStats.currentCycle > prevCycle;
      const printsNote =
        cycleRolledOver && latestEntry?.cyclePrintsTotal !== null && latestEntry?.cyclePrintsTotal !== undefined
          ? ` · ${latestEntry.cyclePrintsTotal.toLocaleString()} prints in Cycle ${prevCycle}`
          : latestEntry?.printsSincePreviousRefill !== null && latestEntry?.printsSincePreviousRefill !== undefined
            ? ` · +${latestEntry.printsSincePreviousRefill.toLocaleString()} prints`
            : '';

      addToast(
        'success',
        cycleRolledOver
          ? `${nextStats.config.name} Cycle ${prevCycle} complete!`
          : payload.id
            ? `${nextStats.config.name} refill updated`
            : `${nextStats.config.name} drum refilled`,
        cycleRolledOver
          ? `Reset to Cycle ${nextStats.currentCycle} · ${formatGrams(nextStats.currentQuantityGrams, state.preferences.decimalPlaces)}${printsNote}`
          : `+${formatGrams(payload.quantityGrams, state.preferences.decimalPlaces)} · Now ${formatGrams(nextStats.currentQuantityGrams, state.preferences.decimalPlaces)} (${formatPercentage(nextStats.fillPercentage)})${printsNote}`
      );
    },
    [state, computed.byDrum, commitState, addToast]
  );

  const handleConfirmDeleteRefill = useCallback(() => {
    if (!deletingEntry) return;
    const drumName = state.drums[deletingEntry.drumId].name;
    const nextState: TrackerState = {
      ...state,
      refills: state.refills.filter((r) => r.id !== deletingEntry.id),
    };
    commitState(nextState);
    setDeletingEntry(null);
    addToast(
      'info',
      `${drumName} refill deleted`,
      'Subsequent quantities and drum fill percentage were recalculated.'
    );
  }, [deletingEntry, state, commitState, addToast]);

  const handleSaveSettings = useCallback(
    (nextDrums: Record<DrumId, DrumConfig>, nextPrefs: AppPreferences) => {
      commitState({
        ...state,
        drums: nextDrums,
        preferences: nextPrefs,
      });
      addToast('success', 'Settings saved', 'Drum capacities updated.');
    },
    [state, commitState, addToast]
  );

  const handleImportState = useCallback(
    (importedState: TrackerState) => {
      commitState(importedState);
      addToast(
        'success',
        'Backup restored',
        `Loaded ${importedState.refills.length} refill records.`
      );
    },
    [commitState, addToast]
  );

  const handleResetAllData = useCallback(() => {
    commitState(createDefaultState());
    addToast('info', 'Data reset', 'All refill logs cleared and default capacities restored.');
  }, [commitState, addToast]);

  const handleOpenAddPartOrChange = useCallback(
    (partId: string | null, presetName?: string) => {
      setEditingPartChange(null);
      setPartModalInitialId(partId);
      setPartModalPresetName(presetName);
      setPartModalOpen(true);
    },
    []
  );

  const handleSavePartChange = useCallback(
    (payload: {
      id?: string;
      partId?: string;
      newPartName?: string;
      printReading?: number;
      date: string;
      notes: string;
    }) => {
      const nowIso = new Date().toISOString();
      let nextParts = state.parts;
      let targetPartId = payload.partId ?? '';
      let targetPartName = '';

      if (payload.newPartName) {
        const existing = state.parts.find(
          (p) => p.name.toLowerCase() === payload.newPartName!.toLowerCase()
        );
        if (existing) {
          targetPartId = existing.id;
          targetPartName = existing.name;
        } else {
          const createdPart: MachinePart = {
            id: generateId(),
            name: payload.newPartName,
            createdAt: nowIso,
          };
          nextParts = [...state.parts, createdPart];
          targetPartId = createdPart.id;
          targetPartName = createdPart.name;
        }
      } else {
        targetPartName = state.parts.find((p) => p.id === targetPartId)?.name ?? 'Part';
      }

      let nextChanges = state.partChanges;
      if (payload.id) {
        nextChanges = state.partChanges.map((c) => {
          if (c.id !== payload.id) return c;
          const updated: PartChangeRecord = {
            id: c.id,
            partId: c.partId,
            date: payload.date,
            notes: payload.notes,
            createdAt: c.createdAt,
            updatedAt: nowIso,
          };
          if (payload.printReading !== undefined) {
            updated.printReading = payload.printReading;
          }
          return updated;
        });
      } else {
        const createdChange: PartChangeRecord = {
          id: generateId(),
          partId: targetPartId,
          date: payload.date,
          ...(payload.printReading !== undefined ? { printReading: payload.printReading } : {}),
          notes: payload.notes,
          createdAt: nowIso,
        };
        nextChanges = [...state.partChanges, createdChange];
      }

      const nextState: TrackerState = {
        ...state,
        parts: nextParts,
        partChanges: nextChanges,
      };
      commitState(nextState);
      setPartModalOpen(false);
      setEditingPartChange(null);

      const nextPartStats = computeAllPartsStats(nextParts, nextChanges).partStats.find(
        (s) => s.part.id === targetPartId
      );
      const cyclePrints = nextPartStats?.historyDesc[0]?.printsInCycle ?? null;
      addToast(
        'success',
        `${targetPartName} ${payload.id ? 'updated' : 'saved'}`,
        cyclePrints !== null
          ? `Cycle output: ${cyclePrints.toLocaleString()} prints`
          : `Logged for ${formatDisplayDate(payload.date)}`
      );
    },
    [state, commitState, addToast]
  );

  const handleConfirmDeletePartChange = useCallback(() => {
    if (!deletingPartChange) return;
    const nextState: TrackerState = {
      ...state,
      partChanges: state.partChanges.filter((c) => c.id !== deletingPartChange.id),
    };
    commitState(nextState);
    setDeletingPartChange(null);
    addToast('info', 'Part change deleted', 'Cycle prints recalculated.');
  }, [deletingPartChange, state, commitState, addToast]);

  const handleConfirmDeletePart = useCallback(() => {
    if (!deletingPart) return;
    const nextState: TrackerState = {
      ...state,
      parts: state.parts.filter((p) => p.id !== deletingPart.id),
      partChanges: state.partChanges.filter((c) => c.partId !== deletingPart.id),
    };
    commitState(nextState);
    setDeletingPart(null);
    addToast('info', `${deletingPart.name} removed`);
  }, [deletingPart, state, commitState, addToast]);

  const handleTriggerNativeInstall = useCallback(async () => {
    if (!deferredPrompt) {
      setInstallModalOpen(true);
      return;
    }
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
      setInstallModalOpen(false);
    }
  }, [deferredPrompt]);

  const handleOpenInstallFromHeader = useCallback(() => {
    if (deferredPrompt) {
      void handleTriggerNativeInstall();
    } else {
      setInstallModalOpen(true);
    }
  }, [deferredPrompt, handleTriggerNativeInstall]);

  const anyModalOpen =
    refillModalOpen ||
    partModalOpen ||
    deletingEntry !== null ||
    deletingPartChange !== null ||
    deletingPart !== null ||
    installModalOpen;

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <Header
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenInstall={handleOpenInstallFromHeader}
        canInstallPrompt={deferredPrompt !== null}
        isInstalled={isInstalled}
        isOffline={isOffline}
      />

      <main id="main-content" className="app-main" tabIndex={-1}>
        {activeView === 'dashboard' ? (
          <DashboardView
            byDrum={computed.byDrum}
            summary={computed.summary}
            decimalPlaces={state.preferences.decimalPlaces}
            onAddRefill={handleOpenAddRefill}
            onViewHistory={(drumId) => {
              setHistoryColorFilter(drumId);
              setActiveView('history');
            }}
            onOpenDetails={(drumId) => {
              setSelectedDrumId(drumId);
              setActiveView('details');
            }}
          />
        ) : null}

        {activeView === 'parts' ? (
          <PartsView
            partStats={computedParts.partStats}
            allPartChangesDesc={computedParts.allPartChangesDesc}
            onAddPartOrChange={handleOpenAddPartOrChange}
            onEditChange={(entry) => {
              setEditingPartChange(entry);
              setPartModalInitialId(entry.partId);
              setPartModalPresetName(undefined);
              setPartModalOpen(true);
            }}
            onDeleteChange={setDeletingPartChange}
            onDeletePart={setDeletingPart}
          />
        ) : null}

        {activeView === 'history' ? (
          <RefillHistoryView
            entriesDesc={computed.allComputedRefillsDesc}
            byDrum={computed.byDrum}
            drums={state.drums}
            decimalPlaces={state.preferences.decimalPlaces}
            colorFilter={historyColorFilter}
            onColorFilterChange={setHistoryColorFilter}
            onEditRefill={handleOpenEditRefill}
            onDeleteRefill={setDeletingEntry}
            onInspectDrum={(drumId) => {
              setSelectedDrumId(drumId);
              setActiveView('details');
            }}
          />
        ) : null}

        {activeView === 'details' ? (
          <DrumDetailsView
            selectedDrumId={selectedDrumId}
            byDrum={computed.byDrum}
            decimalPlaces={state.preferences.decimalPlaces}
            onSelectDrum={setSelectedDrumId}
            onBackDashboard={() => setActiveView('dashboard')}
          />
        ) : null}

        {activeView === 'settings' ? (
          <SettingsView
            state={state}
            byDrum={computed.byDrum}
            durableStorageGranted={durableStorageGranted}
            onSaveSettings={handleSaveSettings}
            onImportState={handleImportState}
            onResetAllData={handleResetAllData}
            onNotify={addToast}
          />
        ) : null}
      </main>

      <RefillModal
        open={refillModalOpen}
        initialDrumId={refillModalDrumId}
        editingRecord={editingRecord}
        byDrum={computed.byDrum}
        allRefills={state.refills}
        decimalPlaces={state.preferences.decimalPlaces}
        onClose={() => {
          setRefillModalOpen(false);
          setEditingRecord(null);
        }}
        onSave={handleSaveRefill}
      />

      <ConfirmDialog
        open={deletingEntry !== null}
        title="Delete refill record?"
        message={
          deletingEntry
            ? `Delete the ${state.drums[deletingEntry.drumId].name} refill of +${formatGrams(deletingEntry.quantityGrams, state.preferences.decimalPlaces)} from ${formatDisplayDate(deletingEntry.date)}?`
            : ''
        }
        confirmLabel="Delete"
        destructive={true}
        onConfirm={handleConfirmDeleteRefill}
        onCancel={() => setDeletingEntry(null)}
      />

      <PartChangeModal
        open={partModalOpen}
        initialPartId={partModalInitialId}
        initialPresetName={partModalPresetName}
        editingRecord={editingPartChange}
        parts={state.parts}
        partStats={computedParts.partStats}
        onClose={() => {
          setPartModalOpen(false);
          setEditingPartChange(null);
        }}
        onSave={handleSavePartChange}
      />

      <ConfirmDialog
        open={deletingPartChange !== null}
        title="Delete part change?"
        message={
          deletingPartChange
            ? `Delete the ${deletingPartChange.partName} replacement from ${formatDisplayDate(deletingPartChange.date)}?`
            : ''
        }
        confirmLabel="Delete"
        destructive={true}
        onConfirm={handleConfirmDeletePartChange}
        onCancel={() => setDeletingPartChange(null)}
      />

      <ConfirmDialog
        open={deletingPart !== null}
        title="Delete machine part?"
        message={
          deletingPart
            ? `Remove "${deletingPart.name}" and all its replacement history?`
            : ''
        }
        confirmLabel="Delete Part"
        destructive={true}
        onConfirm={handleConfirmDeletePart}
        onCancel={() => setDeletingPart(null)}
      />

      <InstallAppModal
        open={installModalOpen}
        canInstallPrompt={deferredPrompt !== null}
        onTriggerNativeInstall={() => void handleTriggerNativeInstall()}
        onClose={() => setInstallModalOpen(false)}
      />

      <ToastRegion toasts={toasts} onDismiss={dismissToast} suppressed={anyModalOpen} />
    </div>
  );
}

export default App;
