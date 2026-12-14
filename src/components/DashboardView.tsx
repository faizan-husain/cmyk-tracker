import { useRef } from 'react';
import { History } from 'lucide-react';
import type { ComputedDrumStats, DashboardSummary, DrumId } from '../types/tracker.ts';
import { DRUM_ORDER } from '../utils/defaults.ts';
import {
  formatDisplayDateTime,
  formatGrams,
  formatPercentage,
  formatPrints,
} from '../utils/calculations.ts';
import { Drum3D } from './Drum3D.tsx';

interface DashboardViewProps {
  byDrum: Record<DrumId, ComputedDrumStats>;
  summary: DashboardSummary;
  decimalPlaces: 0 | 1 | 2;
  onAddRefill: (drumId: DrumId) => void;
  onViewHistory: (drumId: DrumId) => void;
  onOpenDetails: (drumId: DrumId) => void;
}

export function DashboardView({
  byDrum,
  summary,
  decimalPlaces,
  onAddRefill,
  onViewHistory,
  onOpenDetails,
}: DashboardViewProps) {
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const latestDrum = summary.latestRefillDrumId ? byDrum[summary.latestRefillDrumId].config : null;

  return (
    <div className="view-stack view-stack--dashboard">
      <h1 className="visually-hidden">CMYK Toner Drum Dashboard</h1>

      {/* Last Filling Date & Time + Color Capsule */}
      <section aria-label="Last filling time" className="last-filling-bar">
        <span className="last-filling-label">Last Filling</span>
        <div className="last-filling-meta">
          {latestDrum ? (
            <span
              className={`cmyk-capsule cmyk-capsule--xs${latestDrum.id === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
              style={{ backgroundColor: latestDrum.color }}
              aria-label={latestDrum.name}
            >
              {latestDrum.id}
            </span>
          ) : null}
          <strong className="last-filling-value">
            {formatDisplayDateTime(summary.latestRefillDate, summary.latestRefillCreatedAt)}
          </strong>
        </div>
      </section>

      {/* Four Interactive 3D CMYK Drum Cards */}
      <section aria-label="CMYK 3D toner drums" className="drums-grid">
        {DRUM_ORDER.map((id) => {
          const stats = byDrum[id];
          const { config } = stats;
          const isYellow = id === 'Y';

          return (
            <article
              key={id}
              className="drum-card drum-card--clickable"
              style={{
                ['--drum-color' as string]: config.color,
                ['--drum-soft' as string]: config.accentSoft,
              }}
              onPointerDown={(e) => {
                dragStartRef.current = { x: e.clientX, y: e.clientY };
              }}
              onClick={(e) => {
                const target = e.target as HTMLElement;
                if (target.closest('button')) return;
                const start = dragStartRef.current;
                if (start) {
                  const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
                  if (dist > 6) return;
                }
                onAddRefill(id);
              }}
            >
              <div className="drum-card-accent-bar" aria-hidden="true" />

              {/* Accessible keyboard trigger for the whole card */}
              <button
                type="button"
                className="drum-card-sr-trigger"
                onClick={() => onAddRefill(id)}
                aria-label={`Add refill to ${config.name} (${config.id}) drum — ${formatGrams(stats.currentQuantityGrams, decimalPlaces)} of ${formatGrams(config.maxCapacityGrams, decimalPlaces)}, ${formatPercentage(stats.fillPercentage)}`}
              />

              <div className="drum-3d-wrapper">
                <Drum3D
                  drumId={id}
                  name={config.name}
                  color={config.color}
                  fillPercentage={stats.fillPercentage}
                  cycleNumber={stats.currentCycle}
                  size="card"
                />
              </div>

              <div className="drum-card-body">
                <div className="drum-card-header">
                  <div className="drum-card-title-group">
                    <span
                      className={`cmyk-capsule${isYellow ? ' cmyk-capsule--dark-text' : ''}`}
                      style={{ backgroundColor: config.color }}
                      aria-label={config.name}
                    >
                      {config.id}
                    </span>
                    <span className="cycle-pill">Cycle {stats.currentCycle}</span>
                  </div>

                  <span className="drum-percent-pill">
                    {formatPercentage(stats.fillPercentage)}
                  </span>
                </div>

                <div className="drum-metrics">
                  <div className="drum-simple-readout">
                    <strong className="metric-primary">
                      {formatGrams(stats.currentQuantityGrams, decimalPlaces)}
                    </strong>
                    <span className="metric-cap-inline">
                      / {formatGrams(config.maxCapacityGrams, decimalPlaces)}
                    </span>
                    <span className="drum-card-prints-pill">
                      {stats.lastTotalPrintsOut !== null
                        ? formatPrints(stats.lastTotalPrintsOut)
                        : '0 prints'}
                    </span>
                    {stats.isLowLevel && stats.fillPercentage > 0 ? (
                      <span className="drum-flag drum-flag--low">Low</span>
                    ) : null}
                  </div>

                  <div
                    className="progress-track progress-track--sm"
                    role="progressbar"
                    aria-valuenow={Math.round(stats.fillPercentage)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${config.name} estimated fill percentage`}
                  >
                    <div
                      className="progress-fill"
                      style={{
                        width: `${stats.fillPercentage}%`,
                        backgroundColor: config.color,
                      }}
                    />
                  </div>
                </div>

                <div className="drum-footer-row">
                  <span className="drum-last-refill">
                    {stats.lastRefillDate
                      ? formatDisplayDateTime(stats.lastRefillDate, stats.lastRefillCreatedAt)
                      : 'Tap card to refill'}
                  </span>

                  <div className="drum-card-actions">
                    <button
                      type="button"
                      className="btn-link-subtle"
                      onClick={() => onOpenDetails(id)}
                      aria-label={`View ${config.name} drum details`}
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm drum-hist-btn"
                      onClick={() => onViewHistory(id)}
                      aria-label={`View ${config.name} refill history`}
                    >
                      <History size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
