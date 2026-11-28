import type { JSX } from 'react';
import type { KernelStatus } from './useKernel';

type DockProps = {
  status: KernelStatus;
  onTerminal: () => void;
  onSettings: () => void;
  onReboot: () => void;
  settingsOpen: boolean;
};

export function Dock({
  status,
  onTerminal,
  onSettings,
  onReboot,
  settingsOpen,
}: DockProps): JSX.Element {
  return (
    <footer className="dock">
      <nav className="dock-pill">
        <div className="dock-apps">
          <button
            className="dock-tile"
            type="button"
            onClick={onTerminal}
            aria-label="Terminal"
            title="Terminal"
          >
            <span className="dock-face">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M5 7l5 5-5 5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M13 17h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            {status === 'running' && <span className="dock-dot" />}
          </button>
          <button
            className="dock-tile"
            type="button"
            onClick={onSettings}
            data-open={settingsOpen ? '' : undefined}
            aria-label="Settings"
            title="Settings"
          >
            <span className="dock-face">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </button>
          <button
            className="dock-tile"
            type="button"
            onClick={onReboot}
            aria-label="Restart machine"
            title="Restart machine"
          >
            <span className="dock-face">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </button>
        </div>
      </nav>
    </footer>
  );
}
