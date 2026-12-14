import { Plus, Wrench, Pencil, Trash2, Printer, Clock } from 'lucide-react';
import type { ComputedPartChangeEntry, ComputedPartStats, MachinePart } from '../types/tracker.ts';
import {
  formatDaysLasted,
  formatDisplayDate,
  formatPrints,
} from '../utils/calculations.ts';
import { Part3D } from './Part3D.tsx';

interface PartsViewProps {
  partStats: ComputedPartStats[];
  allPartChangesDesc: ComputedPartChangeEntry[];
  onAddPartOrChange: (partId: string | null, presetName?: string) => void;
  onEditChange: (entry: ComputedPartChangeEntry) => void;
  onDeleteChange: (entry: ComputedPartChangeEntry) => void;
  onDeletePart: (part: MachinePart) => void;
}

const STARTER_PARTS = ['Roller', 'Drum Unit', 'Fuser', 'Cleaning Blade'];

export function PartsView({
  partStats,
  allPartChangesDesc,
  onAddPartOrChange,
  onEditChange,
  onDeleteChange,
  onDeletePart,
}: PartsViewProps) {
  return (
    <div className="view-stack view-stack--tight">
      <div className="view-header-bar">
        <div>
          <h1 className="page-title">Machine Parts</h1>
          <p className="page-subtitle">
            Track rollers, drums, and parts — change date &amp; prints per cycle.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => onAddPartOrChange(null)}
        >
          <Plus size={15} aria-hidden="true" />
          <span>Add Item</span>
        </button>
      </div>

      {partStats.length === 0 ? (
        <section className="card-surface empty-state">
          <Wrench size={26} className="empty-state-icon" aria-hidden="true" />
          <h2 className="empty-state-title">No machine parts added yet</h2>
          <p className="empty-state-text">
            Add rollers, OPC drums, fusers, or custom parts to track when they were changed and how many prints ran in each cycle.
          </p>
          <div className="quick-grams-row" style={{ justifyContent: 'center' }}>
            {STARTER_PARTS.map((name) => (
              <button
                key={name}
                type="button"
                className="quick-gram-chip"
                onClick={() => onAddPartOrChange(null, name)}
              >
                + {name}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          {/* Part Summary Cards */}
          <section className="parts-grid" aria-label="Tracked machine parts">
            {partStats.map((item) => (
              <article key={item.part.id} className="card-surface part-card">
                <div className="part-3d-wrapper">
                  <Part3D partName={item.part.name} />
                </div>

                <div className="part-card-body">
                  <div className="part-card-top">
                    <h2 className="part-card-name">{item.part.name}</h2>

                    <button
                      type="button"
                      className="icon-btn icon-btn--sm icon-btn--danger"
                      onClick={() => onDeletePart(item.part)}
                      aria-label={`Delete ${item.part.name}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="part-metrics-row">
                    <div>
                      <span className="part-metric-label">Last Changed</span>
                      <strong className="part-metric-val">
                        {item.lastChangedDate ? formatDisplayDate(item.lastChangedDate) : 'Never'}
                      </strong>
                    </div>
                    <div className="part-metric-right">
                      <span className="part-metric-label">Cycle Prints</span>
                      <strong className="part-metric-prints">
                        {item.lastCyclePrints !== null
                          ? formatPrints(item.lastCyclePrints)
                          : item.lastPrintReading !== null
                            ? `Meter ${item.lastPrintReading.toLocaleString()}`
                            : '0 prints'}
                      </strong>
                    </div>
                  </div>

                  <div className="part-card-footer">
                    <span className="part-sub-meta">
                      {item.changeCount} change{item.changeCount === 1 ? '' : 's'}
                      {item.lastDaysLasted !== null ? ` · ${formatDaysLasted(item.lastDaysLasted)}` : ''}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => onAddPartOrChange(item.part.id)}
                    >
                      <Plus size={13} aria-hidden="true" />
                      <span>Log Change</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </section>

          {/* Change Log */}
          <section className="card-surface parts-log-card" aria-label="Part replacement log">
            <div className="parts-log-head">
              <h2 className="section-title">Change Log</h2>
              <span className="timeline-count-badge">{allPartChangesDesc.length}</span>
            </div>

            {allPartChangesDesc.length === 0 ? (
              <div className="empty-state empty-state--compact">
                <p className="empty-state-text">Log a replacement date &amp; print reading above.</p>
              </div>
            ) : (
              <ul className="parts-log-list">
                {allPartChangesDesc.map((entry) => (
                  <li key={entry.id} className="parts-log-row">
                    <div className="parts-log-main">
                      <div className="parts-log-top">
                        <strong>{entry.partName}</strong>
                        <span className="part-date-chip">
                          <Clock size={12} aria-hidden="true" />
                          <span>{formatDisplayDate(entry.date)}</span>
                        </span>
                      </div>

                      <div className="parts-log-meta">
                        {entry.printsInCycle !== null ? (
                          <span className="prints-chip">
                            <Printer size={12} aria-hidden="true" />
                            <strong>{formatPrints(entry.printsInCycle)}</strong>
                          </span>
                        ) : null}
                        {entry.daysLasted !== null ? (
                          <span className="lasted-pill">
                            <strong>{formatDaysLasted(entry.daysLasted)}</strong>
                          </span>
                        ) : (
                          <span className="lasted-pill lasted-pill--first">Installed</span>
                        )}
                        {entry.printReading !== undefined ? (
                          <span className="meter-text">
                            {entry.previousPrintReading !== null
                              ? `${entry.previousPrintReading.toLocaleString()} → ${entry.printReading.toLocaleString()}`
                              : `Meter: ${entry.printReading.toLocaleString()}`}
                          </span>
                        ) : null}
                      </div>

                      {entry.notes ? <p className="timeline-notes">{entry.notes}</p> : null}
                    </div>

                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => onEditChange(entry)}
                        aria-label={`Edit ${entry.partName} change`}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm icon-btn--danger"
                        onClick={() => onDeleteChange(entry)}
                        aria-label={`Delete ${entry.partName} change`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
