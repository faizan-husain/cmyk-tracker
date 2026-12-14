import {
  Cylinder,
  Wrench,
  History,
  Settings,
  Download,
  Check,
  WifiOff,
} from 'lucide-react';
import type { AppView } from '../types/tracker.ts';
import { formatDateObject } from '../utils/calculations.ts';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenInstall: () => void;
  canInstallPrompt: boolean;
  isInstalled: boolean;
  isOffline: boolean;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof Cylinder }> = [
  { id: 'dashboard', label: 'Drums', icon: Cylinder },
  { id: 'parts', label: 'Parts', icon: Wrench },
  { id: 'history', label: 'History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Header({
  activeView,
  onNavigate,
  onOpenInstall,
  canInstallPrompt,
  isInstalled,
  isOffline,
}: HeaderProps) {
  const formattedToday = formatDateObject(new Date());

  const navActiveId: AppView = activeView === 'details' ? 'dashboard' : activeView;

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <div className="header-top-row">
            <div className="brand-block">
              <button
                type="button"
                className="brand-home-btn"
                onClick={() => onNavigate('dashboard')}
                aria-label="CMYK Tracker Home"
              >
                <span className="brand-logo" aria-hidden="true">
                  <span className="brand-dot brand-dot--c" />
                  <span className="brand-dot brand-dot--m" />
                  <span className="brand-dot brand-dot--y" />
                  <span className="brand-dot brand-dot--k" />
                </span>
                <span className="brand-text">
                  <span className="brand-title">CMYK Tracker</span>
                  <span className="brand-date">{formattedToday}</span>
                </span>
              </button>
              {isOffline ? (
                <span className="status-pill status-pill--offline">
                  <WifiOff size={12} aria-hidden="true" />
                  <span>Offline</span>
                </span>
              ) : null}
            </div>

            {/* Desktop inline nav */}
            <nav className="app-nav-desktop" aria-label="Primary">
              <ul className="app-nav-list">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = navActiveId === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`nav-pill${isActive ? ' is-active' : ''}`}
                        onClick={() => onNavigate(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <Icon size={15} aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="header-actions">
              {isInstalled ? (
                <span className="status-pill status-pill--installed hide-xs">
                  <Check size={13} aria-hidden="true" />
                  <span>Installed</span>
                </span>
              ) : (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onOpenInstall}
                  aria-label={canInstallPrompt ? 'Install App' : 'How to Install App'}
                >
                  <Download size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile bottom navigation bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = navActiveId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`mobile-nav-item${isActive ? ' is-active' : ''}`}
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
