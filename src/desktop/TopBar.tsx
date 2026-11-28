import type * as React from 'react';
import type { JSX } from 'react';
import type { KernelStatus } from './useKernel';
import { KernelLogo } from './KernelLogo';

type TopBarProps = {
  status: KernelStatus;
  progress: number;
  error: string | null;
  onPower: () => void;
};

export function TopBar({ status, progress, error, onPower }: TopBarProps): JSX.Element {
  const booting = status === 'checking' || status === 'booting';

  return (
    <nav className="topbar">
      <nav className="tb-left">
        <KernelLogo size={16} />
        <strong>Desktop</strong>
        {booting && (
          <>
            <svg
              className="boot-ring"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              style={{ width: 16, height: 16 }}
              aria-hidden="true"
            >
              <circle
                className="boot-track"
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="var(--line)"
                strokeWidth="2"
              />
              <circle
                className="boot-arc"
                cx="12"
                cy="12"
                r="9"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2"
                strokeDasharray={`${Math.max(0, Math.min(1, progress)) * 56.55} 56.55`}
                transform="rotate(-90 12 12)"
                style={{ '--p': progress } as React.CSSProperties}
              />
            </svg>
            <span className="boot-msg">Starting…</span>
          </>
        )}
        {error && <span style={{ color: 'var(--err)' }}>Couldn&apos;t start</span>}
        {status === 'running' && <span>Linux</span>}
        {status === 'halted' && <span>Halted</span>}
      </nav>
      <div className="tb-right">
        <button
          className="tb-btn"
          type="button"
          onClick={onPower}
          aria-label="Restart machine"
          title="Restart machine"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 3v9M6.3 6.3a8 8 0 1 0 11.4 0"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </nav>
  );
}
