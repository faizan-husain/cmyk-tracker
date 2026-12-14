import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Save,
  AlertTriangle,
  Download,
  Upload,
  Trash2,
  ShieldCheck,
} from 'lucide-react';
import type {
  AppPreferences,
  ComputedDrumStats,
  DrumConfig,
  DrumId,
  TrackerState,
} from '../types/tracker.ts';
import { DRUM_ORDER } from '../utils/defaults.ts';
import {
  formatGrams,
  formatPercentage,
  getTodayDateString,
  roundGrams,
} from '../utils/calculations.ts';
import { parseBackupFileText } from '../utils/storage.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface SettingsViewProps {
  state: TrackerState;
  byDrum: Record<DrumId, ComputedDrumStats>;
  durableStorageGranted: boolean | null;
  onSaveSettings: (
    nextDrums: Record<DrumId, DrumConfig>,
    nextPrefs: AppPreferences
  ) => void;
  onImportState: (nextState: TrackerState) => void;
  onResetAllData: () => void;
  onNotify: (kind: 'success' | 'warning' | 'info', title: string, message?: string) => void;
}

interface DraftDrumInputs {
  maxCapacityStr: string;
  initialQuantityStr: string;
}

export function SettingsView({
  state,
  byDrum,
  durableStorageGranted,
  onSaveSettings,
  onImportState,
  onResetAllData,
  onNotify,
}: SettingsViewProps) {
  const { drums, preferences } = state;

  const [drafts, setDrafts] = useState<Record<DrumId, DraftDrumInputs>>(() => ({
    C: {
      maxCapacityStr: String(drums.C.maxCapacityGrams),
      initialQuantityStr: String(drums.C.initialQuantityGrams),
    },
    M: {
      maxCapacityStr: String(drums.M.maxCapacityGrams),
      initialQuantityStr: String(drums.M.initialQuantityGrams),
    },
    Y: {
      maxCapacityStr: String(drums.Y.maxCapacityGrams),
      initialQuantityStr: String(drums.Y.initialQuantityGrams),
    },
    K: {
      maxCapacityStr: String(drums.K.maxCapacityGrams),
      initialQuantityStr: String(drums.K.initialQuantityGrams),
    },
  }));

  const [showInitialQty, setShowInitialQty] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    state: TrackerState;
  } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    setDrafts({
      C: {
        maxCapacityStr: String(drums.C.maxCapacityGrams),
        initialQuantityStr: String(drums.C.initialQuantityGrams),
      },
      M: {
        maxCapacityStr: String(drums.M.maxCapacityGrams),
        initialQuantityStr: String(drums.M.initialQuantityGrams),
      },
      Y: {
        maxCapacityStr: String(drums.Y.maxCapacityGrams),
        initialQuantityStr: String(drums.Y.initialQuantityGrams),
      },
      K: {
        maxCapacityStr: String(drums.K.maxCapacityGrams),
        initialQuantityStr: String(drums.K.initialQuantityGrams),
      },
    });
  }, [drums]);

  const updateField = (id: DrumId, field: keyof DraftDrumInputs, value: string) => {
    setErrorMessage(null);
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextDrums = {} as Record<DrumId, DrumConfig>;

    for (const id of DRUM_ORDER) {
      const cap = Number(drafts[id].maxCapacityStr.trim());
      const init = Number(drafts[id].initialQuantityStr.trim());
      if (!Number.isFinite(cap) || cap <= 0) {
        setErrorMessage(`${drums[id].name} capacity must be greater than 0 gm.`);
        return;
      }
      if (!Number.isFinite(init) || init < 0) {
        setErrorMessage(`${drums[id].name} starting qty cannot be negative.`);
        return;
      }
      nextDrums[id] = {
        ...drums[id],
        maxCapacityGrams: roundGrams(cap),
        initialQuantityGrams: roundGrams(init),
      };
    }

    setErrorMessage(null);
    onSaveSettings(nextDrums, preferences);
  };

  const handleExport = () => {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cmyk-drum-tracker-backup-${getTodayDateString()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onNotify(
      'success',
      'Backup exported',
      `Saved ${state.refills.length} refill record${state.refills.length === 1 ? '' : 's'} as JSON.`
    );
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const text = await file.text();
      const result = parseBackupFileText(text);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setPendingImport({ fileName: file.name, state: result.state });
    } catch {
      setImportError('Unable to read the selected file.');
    }
  };

  return (
    <div className="view-stack view-stack--tight">
      <h1 className="page-title">Settings</h1>

      {/* Minimal Drum Capacity List */}
      <form className="card-surface minimal-settings-card" onSubmit={handleSubmit} noValidate>
        <div className="minimal-settings-head">
          <h2 className="section-title">Drum Capacity (gm)</h2>
          <button
            type="button"
            className="btn-link-subtle"
            onClick={() => setShowInitialQty((v) => !v)}
          >
            {showInitialQty ? 'Hide starting qty' : 'Starting qty'}
          </button>
        </div>

        {errorMessage ? (
          <div className="alert-banner alert-banner--warning" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <div className="minimal-drum-rows">
          {DRUM_ORDER.map((id) => {
            const drum = drums[id];
            const stats = byDrum[id];
            return (
              <div key={id} className="minimal-drum-row">
                <div className="minimal-drum-label">
                  <span
                    className={`cmyk-capsule${id === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
                    style={{ backgroundColor: drum.color }}
                    aria-label={drum.name}
                  >
                    {id}
                  </span>
                  <div className="minimal-drum-meta">
                    {formatGrams(stats.currentQuantityGrams, preferences.decimalPlaces)} (
                    {formatPercentage(stats.fillPercentage)})
                  </div>
                </div>

                <div className="minimal-drum-inputs">
                  <div className="minimal-input-box">
                    <label htmlFor={`cap-${id}`} className="visually-hidden">
                      {drum.name} maximum capacity in grams
                    </label>
                    <input
                      id={`cap-${id}`}
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="1"
                      required
                      value={drafts[id].maxCapacityStr}
                      onChange={(e) => updateField(id, 'maxCapacityStr', e.target.value)}
                    />
                    <span className="minimal-unit" aria-hidden="true">
                      gm
                    </span>
                  </div>

                  {showInitialQty ? (
                    <div className="minimal-input-box">
                      <label htmlFor={`init-${id}`} className="visually-hidden">
                        {drum.name} starting quantity in grams
                      </label>
                      <input
                        id={`init-${id}`}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        required
                        placeholder="Start"
                        value={drafts[id].initialQuantityStr}
                        onChange={(e) => updateField(id, 'initialQuantityStr', e.target.value)}
                      />
                      <span className="minimal-unit" aria-hidden="true">
                        start
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <button type="submit" className="btn btn-primary btn-sm minimal-save-btn">
          <Save size={15} aria-hidden="true" />
          <span>Save Capacities</span>
        </button>
      </form>

      {/* Minimal Backup & Local Persistence Card */}
      <section className="card-surface minimal-settings-card" aria-label="Device data and backup">
        <div className="minimal-settings-head">
          <h2 className="section-title">Device Data &amp; Backup</h2>
          <span className="storage-badge">
            <ShieldCheck size={13} aria-hidden="true" />
            <span>{durableStorageGranted ? 'Persistent' : 'Local Auto-Save'}</span>
          </span>
        </div>

        <p className="chart-subtitle">
          Saved locally on this device ({state.refills.length} refill{state.refills.length === 1 ? '' : 's'}) — stays intact across browser &amp; device restarts.
        </p>

        {importError ? (
          <div className="alert-banner alert-banner--warning" role="alert">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{importError}</span>
          </div>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="visually-hidden"
          aria-label="Choose JSON backup file to import"
        />

        <div className="backup-compact-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleExport}>
            <Download size={15} aria-hidden="true" />
            <span>Export</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} aria-hidden="true" />
            <span>Import</span>
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => setConfirmResetOpen(true)}
          >
            <Trash2 size={15} aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={pendingImport !== null}
        title="Restore backup?"
        message={
          pendingImport
            ? `Import "${pendingImport.fileName}" (${pendingImport.state.refills.length} refill records)? This replaces your current local data.`
            : ''
        }
        confirmLabel="Restore"
        destructive={false}
        onConfirm={() => {
          if (pendingImport) {
            onImportState(pendingImport.state);
            setPendingImport(null);
          }
        }}
        onCancel={() => setPendingImport(null)}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset all data?"
        message="This deletes all recorded refill entries and restores default drum capacities."
        confirmLabel="Reset Everything"
        destructive={true}
        onConfirm={() => {
          setConfirmResetOpen(false);
          onResetAllData();
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
