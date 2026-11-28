import { useRef } from 'react';
import type * as React from 'react';
import type { JSX } from 'react';
import { KernelLogo } from './KernelLogo';

type DesktopWindowProps = {
  title: string;
  focused: boolean;
  onFocus: () => void;
  children: React.ReactNode;
  onClose?: () => void;
  onMaximize?: () => void;
  maximized?: boolean;
  style?: React.CSSProperties;
};

export function DesktopWindow({
  title,
  focused,
  onFocus,
  children,
  onClose,
  onMaximize,
  maximized,
  style,
}: DesktopWindowProps): JSX.Element {
  const windowRef = useRef<HTMLDivElement | null>(null);

  const handleTitlePointerDown = (event: React.PointerEvent<HTMLElement>): void => {
    if (event.button !== 0) return;
    onFocus();
    if ((event.target as HTMLElement).closest('button')) return;

    const node = windowRef.current;
    if (!node || maximized) return;

    const rect = node.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;

    const handleMove = (moveEvent: PointerEvent): void => {
      const maxX = Math.max(0, window.innerWidth - node.offsetWidth);
      const maxY = Math.max(0, window.innerHeight - node.offsetHeight);
      const left = Math.min(maxX, Math.max(0, moveEvent.clientX - offsetX));
      const top = Math.min(maxY, Math.max(0, moveEvent.clientY - offsetY));
      node.style.left = `${left}px`;
      node.style.top = `${top}px`;
    };

    const handleUp = (): void => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLElement>): void => {
    if ((event.target as HTMLElement).closest('button')) return;
    onMaximize?.();
  };

  return (
    <div
      ref={windowRef}
      className="desktop-window"
      data-focused={focused ? '' : undefined}
      data-max={maximized ? '' : undefined}
      style={style}
    >
      <header
        className="window-title"
        onPointerDown={handleTitlePointerDown}
        onDoubleClick={handleDoubleClick}
      >
        <KernelLogo size={13} />
        <span className="window-title-label">{title}</span>
        <span className="window-title-spacer" style={{ flex: '1 1 auto' }} />
        {onMaximize && (
          <button
            className="window-title-btn"
            type="button"
            title={maximized ? 'Restore' : 'Maximize'}
            aria-label={maximized ? 'Restore window' : 'Maximize window'}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onMaximize}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4" y="4" width="16" height="16" rx="1" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        )}
        {onClose && (
          <button
            className="window-title-btn"
            type="button"
            title="Close"
            aria-label="Close window"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onClose}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M5 5l14 14M19 5L5 19"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </header>
      <div className="window-body">{children}</div>
    </div>
  );
}
