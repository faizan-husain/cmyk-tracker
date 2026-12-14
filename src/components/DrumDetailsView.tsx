import { ArrowLeft, Printer } from 'lucide-react';
import type { ComputedDrumStats, DrumId } from '../types/tracker.ts';
import { DRUM_ORDER } from '../utils/defaults.ts';
import {
  diffDaysBetweenDateStrings,
  formatDisplayDate,
  formatGrams,
  formatPercentage,
  formatPrints,
} from '../utils/calculations.ts';

interface DrumDetailsViewProps {
  selectedDrumId: DrumId;
  byDrum: Record<DrumId, ComputedDrumStats>;
  decimalPlaces: 0 | 1 | 2;
  onSelectDrum: (id: DrumId) => void;
  onBackDashboard: () => void;
}

export function DrumDetailsView({
  selectedDrumId,
  byDrum,
  decimalPlaces,
  onSelectDrum,
  onBackDashboard,
}: DrumDetailsViewProps) {
  const stats = byDrum[selectedDrumId];
  const { config } = stats;

  return (
    <div className="view-stack view-stack--tight">
      <div className="view-header-bar">
        <div className="details-title-cluster">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onBackDashboard}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Drums</span>
          </button>
          <h1 className="page-title details-capsule-title">
            <span
              className={`cmyk-capsule${config.id === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
              style={{ backgroundColor: config.color }}
              aria-label={config.name}
            >
              {config.id}
            </span>
            <span>Cycle Prints</span>
          </h1>
        </div>
      </div>

      {/* Drum Switcher */}
      <div className="drum-switcher" role="tablist" aria-label="Select CMYK drum">
        {DRUM_ORDER.map((id) => {
          const d = byDrum[id];
          const active = id === selectedDrumId;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={d.config.name}
              className={`drum-switch-tab${active ? ' is-active' : ''}`}
              onClick={() => onSelectDrum(id)}
              style={{ ['--drum-color' as string]: d.config.color }}
            >
              <span
                className={`cmyk-capsule cmyk-capsule--xs${id === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
                style={{ backgroundColor: d.config.color }}
                aria-hidden="true"
              >
                {id}
              </span>
              <span className="drum-switch-pct">{formatPercentage(d.fillPercentage)}</span>
            </button>
          );
        })}
      </div>

      {/* Simple List: Cycle -> Total Prints */}
      <section className="card-surface cycle-summary-card cycle-summary-card--solo" aria-label="Cycle print list">
        {stats.cycleSummaries.length === 0 ? (
          <div className="empty-state empty-state--compact">
            <Printer size={24} className="empty-state-icon" aria-hidden="true" />
            <p className="empty-state-text">No refills recorded for this drum yet.</p>
          </div>
        ) : (
          <ul className="cycle-summary-list">
            {stats.cycleSummaries.map((c) => {
              const spanDays =
                c.startDate && c.endDate
                  ? diffDaysBetweenDateStrings(c.startDate, c.endDate)
                  : null;
              const dateRangeText =
                c.startDate && c.endDate
                  ? c.startDate === c.endDate
                    ? formatDisplayDate(c.startDate)
                    : `${formatDisplayDate(c.startDate)} → ${formatDisplayDate(c.endDate)}${
                        spanDays !== null ? ` (${spanDays} ${spanDays === 1 ? 'day' : 'days'})` : ''
                      }`
                  : null;

              return (
                <li key={c.cycleNumber} className="cycle-summary-row">
                  <div>
                    <strong>Cycle {c.cycleNumber}</strong>
                    <span className="cycle-status-tag">
                      {c.completed ? 'Completed' : 'Current'}
                    </span>
                    {dateRangeText ? (
                      <div className="cycle-summary-dates">{dateRangeText}</div>
                    ) : null}
                    <div className="cycle-summary-sub">
                      {formatGrams(c.totalGramsAdded, decimalPlaces)}
                      {c.startReading !== null && c.endReading !== null
                        ? ` · ${c.startReading.toLocaleString()} → ${c.endReading.toLocaleString()}`
                        : ''}
                    </div>
                  </div>
                  <strong className="cycle-prints-total">
                    {c.totalPrints !== null ? formatPrints(c.totalPrints) : '0 prints'}
                  </strong>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
