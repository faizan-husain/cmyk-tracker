import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  ComputedPartStats,
  MachinePart,
  PartChangeRecord,
} from '../types/tracker.ts';
import { formatPrints, getTodayDateString } from '../utils/calculations.ts';
import { ModalDialog } from './ModalDialog.tsx';

const PART_PRESETS = ['Roller', 'Drum Unit', 'Fuser', 'Cleaning Blade', 'Transfer Belt'];

interface PartChangeModalProps {
  open: boolean;
  initialPartId: string | null;
  initialPresetName?: string;
  editingRecord: PartChangeRecord | null;
  parts: MachinePart[];
  partStats: ComputedPartStats[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    partId?: string;
    newPartName?: string;
    printReading?: number;
    date: string;
    notes: string;
  }) => void;
}

export function PartChangeModal({
  open,
  initialPartId,
  initialPresetName,
  editingRecord,
  parts,
  partStats,
  onClose,
  onSave,
}: PartChangeModalProps) {
  const [selectedPartId, setSelectedPartId] = useState<string>('__new__');
  const [newPartName, setNewPartName] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [printReadingStr, setPrintReadingStr] = useState('');
  const [notes, setNotes] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const nameId = useId();
  const selectId = useId();
  const readingId = useId();
  const dateId = useId();
  const notesId = useId();

  useEffect(() => {
    if (!open) return;
    if (editingRecord) {
      setSelectedPartId(editingRecord.partId);
      setNewPartName('');
      setDate(editingRecord.date);
      setPrintReadingStr(
        editingRecord.printReading !== undefined ? String(editingRecord.printReading) : ''
      );
      setNotes(editingRecord.notes);
    } else if (initialPartId && parts.some((p) => p.id === initialPartId)) {
      setSelectedPartId(initialPartId);
      setNewPartName('');
      setDate(getTodayDateString());
      setPrintReadingStr('');
      setNotes('');
    } else {
      setSelectedPartId(parts.length > 0 && !initialPresetName ? parts[0].id : '__new__');
      setNewPartName(initialPresetName ?? '');
      setDate(getTodayDateString());
      setPrintReadingStr('');
      setNotes('');
    }
    setSubmitAttempted(false);
  }, [open, initialPartId, initialPresetName, editingRecord, parts]);

  const isCreatingNew = selectedPartId === '__new__' || parts.length === 0;
  const trimmedName = newPartName.trim();
  const isNameValid = !isCreatingNew || trimmedName.length > 0;

  const trimmedReading = printReadingStr.trim();
  const parsedReading = Number(trimmedReading);
  const isReadingProvided = trimmedReading !== '';
  const isReadingValid =
    !isReadingProvided || (Number.isFinite(parsedReading) && parsedReading >= 0);

  const previousReading = useMemo(() => {
    if (isCreatingNew) return null;
    const stats = partStats.find((s) => s.part.id === selectedPartId);
    if (!stats) return null;
    const asc = [...stats.historyDesc].reverse();
    const idx = editingRecord ? asc.findIndex((e) => e.id === editingRecord.id) : asc.length;
    const limit = idx >= 0 ? idx : asc.length;
    for (let i = limit - 1; i >= 0; i--) {
      if (typeof asc[i].printReading === 'number') {
        return asc[i].printReading!;
      }
    }
    return null;
  }, [isCreatingNew, partStats, selectedPartId, editingRecord]);

  const liveCyclePrints =
    isReadingProvided &&
    isReadingValid &&
    previousReading !== null &&
    Math.round(parsedReading) >= previousReading
      ? Math.round(parsedReading) - previousReading
      : null;

  const isLowerThanPrev =
    isReadingProvided &&
    isReadingValid &&
    previousReading !== null &&
    Math.round(parsedReading) < previousReading;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);

    if (!isNameValid) {
      document.getElementById(nameId)?.focus();
      return;
    }
    if (!isReadingValid) {
      document.getElementById(readingId)?.focus();
      return;
    }
    if (!date) {
      document.getElementById(dateId)?.focus();
      return;
    }

    onSave({
      id: editingRecord?.id,
      ...(isCreatingNew ? { newPartName: trimmedName } : { partId: selectedPartId }),
      ...(isReadingProvided ? { printReading: Math.round(parsedReading) } : {}),
      date,
      notes: notes.trim(),
    });
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={editingRecord ? 'Edit Part Change' : 'Add Item / Log Change'}
      maxWidth="sm"
    >
      <form className="modal-form modal-form--compact" onSubmit={handleSubmit} noValidate>
        {parts.length > 0 && !editingRecord ? (
          <div className="form-field">
            <label htmlFor={selectId} className="form-label">
              Machine Part / Item
            </label>
            <select
              id={selectId}
              value={selectedPartId}
              onChange={(e) => setSelectedPartId(e.target.value)}
            >
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="__new__">+ Add New Item...</option>
            </select>
          </div>
        ) : null}

        {isCreatingNew && !editingRecord ? (
          <div className="form-field">
            <label htmlFor={nameId} className="form-label">
              New Item Name <span className="required-mark" aria-hidden="true">*</span>
            </label>
            <input
              id={nameId}
              type="text"
              maxLength={80}
              required
              autoFocus
              placeholder="e.g. Pickup Roller, OPC Drum, Fuser"
              value={newPartName}
              onChange={(e) => setNewPartName(e.target.value)}
              aria-invalid={submitAttempted && !isNameValid ? 'true' : 'false'}
            />
            <div className="quick-grams-row" role="group" aria-label="Quick part names">
              {PART_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`quick-gram-chip${trimmedName.toLowerCase() === preset.toLowerCase() ? ' is-selected' : ''}`}
                  onClick={() => setNewPartName(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
            {submitAttempted && !isNameValid ? (
              <p className="field-error" role="alert">
                Enter an item name.
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Print Reading */}
        <div className="form-field">
          <div className="label-between-row">
            <label htmlFor={readingId} className="form-label">
              Print Reading <span className="optional-tag">(Meter)</span>
            </label>
            <span className="form-hint">
              {liveCyclePrints !== null ? (
                <strong className="prints-delta-hint">
                  Cycle: {formatPrints(liveCyclePrints)}
                </strong>
              ) : previousReading !== null ? (
                <>
                  Prev: <strong>{previousReading.toLocaleString()}</strong>
                </>
              ) : (
                'Starts cycle meter'
              )}
            </span>
          </div>
          <input
            id={readingId}
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            placeholder={
              previousReading !== null
                ? `Previous: ${previousReading.toLocaleString()}`
                : 'e.g. 24500'
            }
            value={printReadingStr}
            onChange={(e) => setPrintReadingStr(e.target.value)}
            aria-invalid={submitAttempted && !isReadingValid ? 'true' : 'false'}
          />
          {submitAttempted && !isReadingValid ? (
            <p className="field-error" role="alert">
              Enter a valid print meter reading.
            </p>
          ) : isLowerThanPrev ? (
            <p className="field-warn" role="status">
              <AlertTriangle size={13} aria-hidden="true" />
              <span>
                Lower than previous ({previousReading?.toLocaleString()}); cycle prints won&apos;t calculate.
              </span>
            </p>
          ) : null}
        </div>

        <div className="modal-two-col">
          <div className="form-field">
            <label htmlFor={dateId} className="form-label">
              Change Date
            </label>
            <input
              id={dateId}
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="form-field">
            <label htmlFor={notesId} className="form-label">
              Note <span className="optional-tag">(Optional)</span>
            </label>
            <input
              id={notesId}
              type="text"
              maxLength={500}
              placeholder="Part brand / note..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-actions modal-actions--full">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {editingRecord ? 'Save Changes' : 'Save'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
