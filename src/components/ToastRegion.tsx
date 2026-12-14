import { useEffect, useRef } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  kind: 'success' | 'warning' | 'info';
  title: string;
  message?: string;
}

interface ToastRegionProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  suppressed?: boolean;
}

function ToastCard({
  toast,
  onDismiss,
  suppressed,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
  suppressed?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const pausedRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Show via native popover="manual" when supported
    if (!suppressed && typeof el.showPopover === 'function') {
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch {
        // Fallback styling handles positioning
      }
    } else if (suppressed && typeof el.hidePopover === 'function') {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover();
        }
      } catch {
        // Ignore
      }
    }
  }, [suppressed]);

  useEffect(() => {
    if (suppressed) return;
    const scheduleHide = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        if (!pausedRef.current) {
          onDismiss(toast.id);
        }
      }, 4500);
    };
    scheduleHide();
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [toast.id, onDismiss, suppressed]);

  const Icon =
    toast.kind === 'success'
      ? CheckCircle2
      : toast.kind === 'warning'
        ? AlertTriangle
        : Info;

  return (
    <div
      ref={ref}
      {...({ popover: 'manual' } as Record<string, string>)}
      className={`toast-card toast-card--${toast.kind}${suppressed ? ' is-suppressed' : ''}`}
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
      onFocus={() => {
        pausedRef.current = true;
      }}
      onBlur={() => {
        pausedRef.current = false;
      }}
    >
      <Icon size={18} className="toast-icon" aria-hidden="true" />
      <div className="toast-content">
        <div className="toast-title">{toast.title}</div>
        {toast.message ? <div className="toast-message">{toast.message}</div> : null}
      </div>
      <button
        type="button"
        className="toast-close-btn"
        onClick={() => onDismiss(toast.id)}
        aria-label={`Dismiss notification: ${toast.title}`}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastRegion({ toasts, onDismiss, suppressed }: ToastRegionProps) {
  const latest = toasts[toasts.length - 1];

  return (
    <>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {!suppressed && latest ? `${latest.title}${latest.message ? `. ${latest.message}` : ''}` : ''}
      </div>
      <div className="toast-region" role="region" aria-label="Notifications">
        {toasts.map((toast, index) => (
          <div
            key={toast.id}
            className="toast-slot"
            style={{ ['--toast-index' as string]: index }}
          >
            <ToastCard toast={toast} onDismiss={onDismiss} suppressed={suppressed} />
          </div>
        ))}
      </div>
    </>
  );
}
