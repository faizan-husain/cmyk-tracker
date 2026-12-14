import { Download, Smartphone, Monitor } from 'lucide-react';
import { ModalDialog } from './ModalDialog.tsx';

interface InstallAppModalProps {
  open: boolean;
  canInstallPrompt: boolean;
  onTriggerNativeInstall: () => void;
  onClose: () => void;
}

export function InstallAppModal({
  open,
  canInstallPrompt,
  onTriggerNativeInstall,
  onClose,
}: InstallAppModalProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Install CMYK Tracker"
      subtitle="Run as a standalone offline app on Windows, Android, macOS, or iOS."
      maxWidth="sm"
    >
      <div className="install-modal-body">
        {canInstallPrompt ? (
          <>
            <p className="install-lead">
              Your browser supports instant installation. Once installed, CMYK Tracker launches in its own window and works completely offline.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Not Now
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onTriggerNativeInstall}
                autoFocus
              >
                <Download size={16} aria-hidden="true" />
                <span>Install Now</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="install-steps-list">
              <div className="install-step-item">
                <Monitor size={18} className="install-step-icon" aria-hidden="true" />
                <div>
                  <strong>Windows / Desktop (Chrome or Edge)</strong>
                  <p>
                    Click the install icon in the browser address bar, or open the browser menu (⋮ / ⋯) and select{' '}
                    <strong>Install CMYK Tracker</strong>.
                  </p>
                </div>
              </div>
              <div className="install-step-item">
                <Smartphone size={18} className="install-step-icon" aria-hidden="true" />
                <div>
                  <strong>Android / iOS Mobile</strong>
                  <p>
                    In Chrome on Android, tap <strong>⋮ → Add to Home screen / Install app</strong>. In Safari on iOS, tap{' '}
                    <strong>Share → Add to Home Screen</strong>.
                  </p>
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-primary" onClick={onClose} autoFocus>
                Got It
              </button>
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
