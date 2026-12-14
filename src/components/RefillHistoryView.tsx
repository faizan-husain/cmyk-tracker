import { useMemo, useState } from 'react';
import { Pencil, Trash2, Search, X, Filter, Calendar, Clock, Printer } from 'lucide-react';
import type { ComputedDrumStats, ComputedRefillEntry, DrumConfig, DrumId } from '../types/tracker.ts';
import { DRUM_ORDER } from '../utils/defaults.ts';
import {
  formatDaysLasted,
  formatDisplayDateTime,
  formatGrams,
  formatPrints,
} from '../utils/calculations.ts';

interface RefillHistoryViewProps {
  entriesDesc: ComputedRefillEntry[];
  byDrum: Record<DrumId, ComputedDrumStats>;
  drums: Record<DrumId, DrumConfig>;
  decimalPlaces: 0 | 1 | 2;
  colorFilter: DrumId | 'ALL';
  onColorFilterChange: (filter: DrumId | 'ALL') => void;
  onEditRefill: (entry: ComputedRefillEntry) => void;
  onDeleteRefill: (entry: ComputedRefillEntry) => void;
  onInspectDrum: (drumId: DrumId) => void;
}

export function RefillHistoryView({
  entriesDesc,
  byDrum,
  drums,
  decimalPlaces,
  colorFilter,
  onColorFilterChange,
  onEditRefill,
  onDeleteRefill,
  onInspectDrum,
}: RefillHistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showDateFilters, setShowDateFilters] = useState(false);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entriesDesc.filter((entry) => {
      if (colorFilter !== 'ALL' && entry.drumId !== colorFilter) return false;
      if (dateFrom && entry.date < dateFrom) return false;
      if (dateTo && entry.date > dateTo) return false;
      if (q) {
        const drumName = drums[entry.drumId].name.toLowerCase();
        const haystack = [
          entry.date,
          drumName,
          entry.drumId.toLowerCase(),
          String(entry.quantityGrams),
          entry.printReading !== undefined ? String(entry.printReading) : '',
          entry.notes.toLowerCase(),
        ].join(' ');
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [entriesDesc, colorFilter, dateFrom, dateTo, searchQuery, drums]);

  const hasActiveFilters =
    colorFilter !== 'ALL' || searchQuery.trim() !== '' || dateFrom !== '' || dateTo !== '';

  const clearFilters = () => {
    onColorFilterChange('ALL');
    setSearchQuery('');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="view-stack view-stack--tight">
      <div className="view-header-bar">
        <div>
          <h1 className="page-title">Refill History</h1>
          <p className="page-subtitle">
            {entriesDesc.length === 0
              ? 'No refills logged yet'
              : `${filteredEntries.length} of ${entriesDesc.length} refills · Newest first`}
          </p>
        </div>
      </div>

      {/* Total Prints per CMYK Color Summary */}
      <section className="history-prints-strip" aria-label="Total prints per color">
        {DRUM_ORDER.map((id) => {
          const stats = byDrum[id];
          const { config } = stats;
          const active = colorFilter === id;
          return (
            <button
              key={id}
              type="button"
              className={`history-total-pill${active ? ' is-active' : ''}`}
              style={{ ['--drum-color' as string]: config.color }}
              onClick={() => onColorFilterChange(active ? 'ALL' : id)}
              aria-label={`${config.name} total prints: ${stats.totalPrints !== null ? formatPrints(stats.totalPrints) : 'no data'}`}
            >
              <span
                className={`cmyk-capsule cmyk-capsule--xs${id === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
                style={{ backgroundColor: config.color }}
                aria-hidden="true"
              >
                {id}
              </span>
              <strong className="history-total-val">
                {stats.totalPrints !== null ? formatPrints(stats.totalPrints) : '0 prints'}
              </strong>
            </button>
          );
        })}
      </section>

      {/* Compact Filter Bar */}
      <section className="card-surface filter-panel" aria-label="Filter refill records">
        <div className="filter-top-row">
          <search className="filter-search-wrap">
            <label htmlFor="history-search" className="visually-hidden">
              Search refill records
            </label>
            <Search size={15} className="filter-search-icon" aria-hidden="true" />
            <input
              id="history-search"
              type="search"
              className="filter-search-input"
              placeholder="Search meter, notes, grams..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoCorrect="off"
              spellCheck={false}
            />
            {searchQuery ? (
              <button
                type="button"
                className="filter-clear-input-btn"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search query"
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </search>

          <button
            type="button"
            className={`filter-chip filter-date-toggle${showDateFilters || dateFrom || dateTo ? ' is-active' : ''}`}
            onClick={() => setShowDateFilters((v) => !v)}
            aria-expanded={showDateFilters}
          >
            <Calendar size={14} aria-hidden="true" />
            <span>Dates</span>
          </button>
        </div>

        <div className="filter-pills-scroll" role="group" aria-label="Filter by CMYK color">
          <button
            type="button"
            className={`filter-chip${colorFilter === 'ALL' ? ' is-active' : ''}`}
            onClick={() => onColorFilterChange('ALL')}
          >
            All
          </button>
          {DRUM_ORDER.map((id) => {
            const drum = drums[id];
            return (
              <button
                key={id}
                type="button"
                className={`filter-chip filter-chip--capsule${colorFilter === id ? ' is-active' : ''}`}
                onClick={() => onColorFilterChange(id)}
                aria-label={`Filter by ${drum.name}`}
              >
                <span
                  className={`cmyk-capsule cmyk-capsule--xs${id === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
                  style={{ backgroundColor: drum.color }}
                  aria-hidden="true"
                >
                  {id}
                </span>
              </button>
            );
          })}
          {hasActiveFilters ? (
            <button type="button" className="filter-chip" onClick={clearFilters}>
              <X size={13} aria-hidden="true" />
              <span>Clear</span>
            </button>
          ) : null}
        </div>

        {showDateFilters ? (
          <div className="date-filter-group">
            <div className="date-input-wrap">
              <label htmlFor="filter-date-from" className="date-filter-label">
                From
              </label>
              <input
                id="filter-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div className="date-input-wrap">
              <label htmlFor="filter-date-to" className="date-filter-label">
                To
              </label>
              <input
                id="filter-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* Responsive History List / Table */}
      <section className="card-surface table-card">
        {filteredEntries.length === 0 ? (
          <div className="empty-state">
            <Filter size={26} className="empty-state-icon" aria-hidden="true" />
            <h2 className="empty-state-title">
              {entriesDesc.length === 0 ? 'No refills yet' : 'No matching refills'}
            </h2>
            <p className="empty-state-text">
              {entriesDesc.length === 0
                ? 'Tap any drum card on the Drums tab to log your first toner refill.'
                : 'Try clearing your search or filters.'}
            </p>
            {entriesDesc.length > 0 ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
                Clear Filters
              </button>
            ) : null}
          </div>
        ) : (
          <div
            className="table-wrapper"
            tabIndex={0}
            role="region"
            aria-labelledby="refill-history-caption"
          >
            <table className="history-table">
              <caption id="refill-history-caption" className="visually-hidden">
                Refill history entries sorted newest first
              </caption>
              <thead>
                <tr>
                  <th scope="col">Date &amp; Time</th>
                  <th scope="col">Drum</th>
                  <th scope="col" className="num-col">Refilled</th>
                  <th scope="col">Prev. Lasted</th>
                  <th scope="col">Prints &amp; Meter</th>
                  <th scope="col">Notes</th>
                  <th scope="col" className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => {
                  const drum = drums[entry.drumId];
                  const dateTimeLabel = formatDisplayDateTime(entry.date, entry.createdAt);
                  const lastedText = formatDaysLasted(entry.daysSincePreviousRefill);
                  const hasPrintInfo =
                    entry.printReading !== undefined ||
                    entry.printsSincePreviousRefill !== null ||
                    entry.cyclePrintsTotal !== null;

                  return (
                    <tr key={entry.id} className="history-row">
                      <th scope="row" className="history-cell-date">
                        <span className="history-date-inner">
                          <Clock size={13} className="history-clock-icon" aria-hidden="true" />
                          <span>{dateTimeLabel}</span>
                        </span>
                      </th>
                      <td className="history-cell-drum">
                        <button
                          type="button"
                          className="drum-inline-link"
                          onClick={() => onInspectDrum(entry.drumId)}
                          aria-label={`Inspect ${drum.name} (${drum.id}) drum details`}
                        >
                          <span
                            className={`cmyk-capsule cmyk-capsule--sm${entry.drumId === 'Y' ? ' cmyk-capsule--dark-text' : ''}`}
                            style={{ backgroundColor: drum.color }}
                            aria-hidden="true"
                          >
                            {drum.id}
                          </span>
                        </button>
                      </td>
                      <td className="num-col history-cell-qty">
                        <span className="qty-badge">
                          +{formatGrams(entry.quantityGrams, decimalPlaces)}
                        </span>
                      </td>
                      <td className="history-cell-lasted">
                        <span
                          className={`lasted-pill${entry.daysSincePreviousRefill === null ? ' lasted-pill--first' : ''}`}
                        >
                          <span className="lasted-prefix">Prev. lasted: </span>
                          <strong>{lastedText}</strong>
                        </span>
                      </td>
                      <td
                        className={`history-cell-prints${hasPrintInfo ? '' : ' is-empty-prints'}`}
                      >
                        {hasPrintInfo ? (
                          <div className="prints-cell-inner">
                            {entry.printsSincePreviousRefill !== null ? (
                              <span className="prints-chip">
                                <Printer size={12} aria-hidden="true" />
                                <strong>{formatPrints(entry.printsSincePreviousRefill)}</strong>
                              </span>
                            ) : null}
                            {entry.previousFilledGrams !== null ? (
                              <span className="meter-text">
                                Prev: {formatGrams(entry.previousFilledGrams, decimalPlaces)}
                              </span>
                            ) : null}
                            {entry.printReading !== undefined ? (
                              <span className="meter-text">
                                {entry.previousPrintReading !== null
                                  ? `${entry.previousPrintReading.toLocaleString()} → ${entry.printReading.toLocaleString()}`
                                  : `Meter: ${entry.printReading.toLocaleString()}`}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="muted-dash">—</span>
                        )}
                      </td>
                      <td
                        className={`history-cell-notes${entry.notes ? '' : ' is-empty-note'}`}
                      >
                        {entry.notes ? entry.notes : <span className="muted-dash">—</span>}
                      </td>
                      <td className="actions-col history-cell-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn icon-btn--sm"
                            onClick={() => onEditRefill(entry)}
                            aria-label={`Edit ${drum.name} refill from ${dateTimeLabel}`}
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn--sm icon-btn--danger"
                            onClick={() => onDeleteRefill(entry)}
                            aria-label={`Delete ${drum.name} refill from ${dateTimeLabel}`}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
