import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import type { ComputedDrumStats, DrumId, RefillRecord } from '../types/tracker.ts';
import { DRUM_ORDER } from '../utils/defaults.ts';
import {
  formatGrams,
  formatPrints,
  getTodayDateString,
  previewRefillCycleImpact,
  roundGrams,
} from '../utils/calculations.ts';
import { ModalDialog } from './ModalDialog.tsx';

interface RefillModalProps {
  open: boolean;
  initialDrumId: DrumId;
  editingRecord: RefillRecord | null;
  byDrum: Record<DrumId, ComputedDrumStats>;
  allRefills: RefillRecord[];
  decimalPlaces: 0 | 1 | 2;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    drumId: DrumId;
    quantityGrams: number;
    printReading?: number;
    date: string;
    notes: string;
  }) => void;
}

export function RefillModal({
  open,
  initialDrumId,
  editingRecord,
  byDrum,
  allRefills,
  decimalPlaces,
  onClose,
  onSave,
}: RefillModalProps) {
  const [drumId, setDrumId] = useState<DrumId>(initialDrumId);
  const [quantityStr, setQuantityStr] = useState('');
  const [printReadingStr, setPrintReadingStr] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [notes, setNotes] = useState('');
  const [touchedQty, setTouchedQty] = useState(false);
  const [touchedReading, setTouchedReading] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const qtyId = useId();
  const qtyHintId = useId();
  const qtyErrId = useId();
  const readingId = useId();
  const readingErrId = useId();
  const dateId = useId();
  const notesId = useId();

  useEffect(() => {
    if (!open) return;
    if (editingRecord) {
      setDrumId(editingRecord.drumId);
      setQuantityStr(String(editingRecord.quantityGrams));
      setPrintReadingStr(
        editingRecord.printReading !== undefined ? String(editingRecord.printReading) : ''
      );
      setDate(editingRecord.date);
      setNotes(editingRecord.notes);
    } else {
      setDrumId(initialDrumId);
      setQuantityStr('');
      setPrintReadingStr('');
      setDate(getTodayDateString());
      setNotes('');
    }
    setTouchedQty(false);
    setTouchedReading(false);
    setSubmitAttempted(false);
  }, [open, initialDrumId, editingRecord]);

  const selectedStats = byDrum[drumId];
  const parsedQty = Number(quantityStr.trim());
  const isQtyNumericValid =
    quantityStr.trim() !== '' && Number.isFinite(parsedQty) && parsedQty > 0;

  const trimmedReading = printReadingStr.trim();
  const parsedReading = Number(trimmedReading);
  const isReadingProvided = trimmedReading !== '';
  const isReadingValid =
    !isReadingProvided || (Number.isFinite(parsedReading) && parsedReading >= 0);

  // Previous refill grams & print reading before this refill (respects edit position)
  const previousRefillInfo = useMemo(() => {
    const timeline = selectedStats.timelineAsc;
    const idx = editingRecord ? timeline.findIndex((e) => e.id === editingRecord.id) : timeline.length;
    const limit = idx >= 0 ? idx : timeline.length;
    const prevEntry = limit > 0 ? timeline[limit - 1] : null;
    let prevReading: number | null = null;
    for (let i = limit - 1; i >= 0; i--) {
      if (typeof timeline[i].printReading === 'number') {
        prevReading = timeline[i].printReading!;
        break;
      }
    }
    return {
      prevGrams: prevEntry ? prevEntry.quantityGrams : null,
      prevReading,
    };
  }, [selectedStats.timelineAsc, editingRecord]);

  const previousReading = previousRefillInfo.prevReading;

  const livePrintsDelta =
    isReadingProvided &&
    isReadingValid &&
    previousReading !== null &&
    Math.round(parsedReading) >= previousReading
      ? Math.round(parsedReading) - previousReading
      : null;

  const isReadingLowerThanPrev =
    isReadingProvided &&
    isReadingValid &&
    previousReading !== null &&
    Math.round(parsedReading) < previousReading;

  const cyclePreview = previewRefillCycleImpact(selectedStats.config, allRefills, {
    id: editingRecord?.id,
    quantityGrams: isQtyNumericValid ? roundGrams(parsedQty) : 0,
    date,
    createdAt: editingRecord?.createdAt,
  });

  const showQtyFormatError = (touchedQty || submitAttempted) && !isQtyNumericValid;
  const showReadingError = (touchedReading || submitAttempted) && !isReadingValid;
  const showNewCycleNotice = isQtyNumericValid && cyclePreview.willCompleteCycle;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);

    if (!isQtyNumericValid) {
      document.getElementById(qtyId)?.focus();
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
      drumId,
      quantityGrams: roundGrams(parsedQty),
      ...(isReadingProvided ? { printReading: Math.round(parsedReading) } : {}),
      date,
      notes: notes.trim(),
    });
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={editingRecord ? 'Edit Refill' : 'Add Refill'}
      maxWidth="sm"
    >
      <form className="modal-form modal-form--compact" onSubmit={handleSubmit} noValidate>
        {/* Clean 4-pill CMYK Selector */}
        <fieldset className="form-fieldset">
          <legend className="visually-hidden">Select Drum</legend>
          <div className="cmyk-pill-bar">
            {DRUM_ORDER.map((id) => {
              const d = byDrum[id];
              const selected = drumId === id;
              const isDisabled = Boolean(editingRecord && editingRecord.drumId !== id);
              return (
                <label
                  key={id}
                  className={`cmyk-pill-opt${selected ? ' is-selected' : ''}${isDisabled ? ' is-disabled' : ''}`}
                  style={{ ['--drum-color' as string]: d.config.color }}
                  aria-label={d.config.name}
                >
                  <input
                    type="radio"
                    name="drumId"
                    value={id}
                    checked={selected}
                    disabled={isDisabled}
                    onChange={() => setDrumId(id)}
                    className="visually-hidden"
                  />
                  <span
                    className={`cmyk-capsule${id === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
                    style={{ backgroundColor: d.config.color }}
                    aria-hidden="true"
                  >
                    {id}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Quantity Input + Quick Presets */}
        <div className="form-field">
          <div className="label-between-row">
            <label htmlFor={qtyId} className="form-label">
              Grams <span className="required-mark" aria-hidden="true">*</span>
            </label>
            <span id={qtyHintId} className="form-hint">
              {previousRefillInfo.prevGrams !== null ? (
                <>
                  Prev fill: <strong>{formatGrams(previousRefillInfo.prevGrams, decimalPlaces)}</strong> ·{' '}
                </>
              ) : null}
              Space left: <strong>{formatGrams(cyclePreview.remainingBeforeFull, decimalPlaces)}</strong>
            </span>
          </div>

          <div className="input-with-unit">
            <input
              id={qtyId}
              name="quantityGrams"
              type="number"
              inputMode="decimal"
              step="any"
              min="0.001"
              required
              autoFocus
              placeholder="Enter grams (e.g. 100)"
              value={quantityStr}
              onChange={(e) => setQuantityStr(e.target.value)}
              onBlur={() => setTouchedQty(true)}
              aria-invalid={showQtyFormatError ? 'true' : 'false'}
              aria-describedby={
                showQtyFormatError ? `${qtyHintId} ${qtyErrId}` : qtyHintId
              }
            />
            <span className="input-unit" aria-hidden="true">
              gm
            </span>
          </div>

          <div className="quick-grams-row" role="group" aria-label="Quick amounts">
            {[50, 100, 200, 250].map((preset) => (
              <button
                key={preset}
                type="button"
                className={`quick-gram-chip${Number(quantityStr) === preset ? ' is-selected' : ''}`}
                onClick={() => {
                  setQuantityStr(String(preset));
                  setTouchedQty(true);
                }}
              >
                +{preset}g
              </button>
            ))}
            <button
              type="button"
              className={`quick-gram-chip quick-gram-chip--full${
                quantityStr.trim() !== '' &&
                Math.abs(Number(quantityStr) - cyclePreview.remainingBeforeFull) < 0.001
                  ? ' is-selected'
                  : ''
              }`}
              onClick={() => {
                setQuantityStr(String(cyclePreview.remainingBeforeFull));
                setTouchedQty(true);
              }}
            >
              Full Tank ({cyclePreview.remainingBeforeFull}g)
            </button>
          </div>

          {showQtyFormatError ? (
            <p id={qtyErrId} className="field-error" role="alert">
              Enter a valid gram amount greater than 0.
            </p>
          ) : null}
        </div>

        {/* Print Reading Input */}
        <div className="form-field">
          <div className="label-between-row">
            <label htmlFor={readingId} className="form-label">
              Print Reading <span className="optional-tag">(Meter)</span>
            </label>
            <span className="form-hint">
              {livePrintsDelta !== null ? (
                <strong className="prints-delta-hint">
                  +{formatPrints(livePrintsDelta)}
                </strong>
              ) : previousReading !== null ? (
                <>
                  Prev: <strong>{previousReading.toLocaleString()}</strong>
                </>
              ) : (
                'Starts print counter'
              )}
            </span>
          </div>

          <input
            id={readingId}
            name="printReading"
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            placeholder={
              previousReading !== null
                ? `Previous: ${previousReading.toLocaleString()}`
                : 'e.g. 12450'
            }
            value={printReadingStr}
            onChange={(e) => setPrintReadingStr(e.target.value)}
            onBlur={() => setTouchedReading(true)}
            aria-invalid={showReadingError ? 'true' : 'false'}
            aria-describedby={showReadingError ? readingErrId : undefined}
          />

          {showReadingError ? (
            <p id={readingErrId} className="field-error" role="alert">
              Enter a valid non-negative print meter reading.
            </p>
          ) : isReadingLowerThanPrev ? (
            <p className="field-warn" role="status">
              <AlertTriangle size={13} aria-hidden="true" />
              <span>
                Lower than previous reading ({previousReading?.toLocaleString()}); prints delta won&apos;t be counted.
              </span>
            </p>
          ) : null}
        </div>

        {/* New Cycle Rollover Preview */}
        {showNewCycleNotice ? (
          <div className="alert-banner alert-banner--info" role="status">
            <RefreshCw size={16} className="alert-banner-icon" aria-hidden="true" />
            <div className="alert-banner-content">
              <div className="alert-banner-title">
                Drum full — starts Cycle {cyclePreview.nextCycleNumber}
              </div>
              <p className="alert-banner-text">
                {cyclePreview.nextCycleGrams === 0
                  ? `Completes ${selectedStats.config.name} Cycle ${cyclePreview.nextCycleNumber - 1} and resets empty (0 gm).`
                  : `Completes ${cyclePreview.cyclesCompletedCount} cycle${cyclePreview.cyclesCompletedCount > 1 ? 's' : ''} and starts Cycle ${cyclePreview.nextCycleNumber} at ${formatGrams(cyclePreview.nextCycleGrams, decimalPlaces)}.`}
              </p>
            </div>
          </div>
        ) : null}

        {/* Compact Date + Optional Note Row */}
        <div className="modal-two-col">
          <div className="form-field">
            <label htmlFor={dateId} className="form-label">
              Date
            </label>
            <input
              id={dateId}
              name="date"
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
              name="notes"
              type="text"
              maxLength={500}
              placeholder="Optional note..."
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
            {editingRecord ? 'Save Changes' : 'Save Refill'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
