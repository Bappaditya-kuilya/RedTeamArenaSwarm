import { useState } from 'react';
import { Dock } from './desktop/Dock';
import { DesktopWindow } from './desktop/DesktopWindow';
import { SettingsPanel } from './desktop/SettingsPanel';
import { Terminal } from './desktop/Terminal';
import { TopBar } from './desktop/TopBar';
import { DEFAULT_WALLPAPER, WALLPAPERS } from './desktop/theme';
import type { WallpaperId } from './desktop/theme';
import { useKernel } from './desktop/useKernel';

export default function App() {
  const { status, lines, progress, error, reboot } = useKernel();
  const [wallpaper, setWallpaper] = useState<WallpaperId>(DEFAULT_WALLPAPER);
  const [fontSize, setFontSize] = useState(14);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [maximized, setMaximized] = useState(false);
  const [focused, setFocused] = useState<'terminal' | 'settings'>('terminal');

  return (
    <div className="app">
      <div className="wallpaper" style={{ background: WALLPAPERS[wallpaper].css }} />

      <TopBar status={status} progress={progress} error={error} onPower={reboot} />

      <main className="desktop">
        <div className="workspace">
          {terminalOpen && (
            <DesktopWindow
              title="Terminal — bash"
              focused={focused === 'terminal'}
              onFocus={() => setFocused('terminal')}
              onMaximize={() => setMaximized((value) => !value)}
              maximized={maximized}
            >
              <Terminal lines={lines} fontSize={fontSize} />
            </DesktopWindow>
          )}

          {settingsOpen && (
            <DesktopWindow
              title="Settings"
              focused={focused === 'settings'}
              onFocus={() => setFocused('settings')}
              onClose={() => setSettingsOpen(false)}
              style={{
                left: 60,
                top: 44,
                width: 'min(760px, calc(100% - 96px))',
                height: 'min(560px, calc(100% - 116px))',
                zIndex: 3,
              }}
            >
              <SettingsPanel
                wallpaper={wallpaper}
                setWallpaper={setWallpaper}
                fontSize={fontSize}
                setFontSize={setFontSize}
                onClose={() => setSettingsOpen(false)}
              />
            </DesktopWindow>
          )}
        </div>
      </main>

      <Dock
        status={status}
        onTerminal={() => {
          setTerminalOpen(true);
          setFocused('terminal');
        }}
        onSettings={() => {
          setSettingsOpen((value) => !value);
          setFocused('settings');
        }}
        onReboot={reboot}
        settingsOpen={settingsOpen}
      />

      {error && (
        <div
          className="boot-error"
          role="alert"
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            zIndex: 30,
            transform: 'translate(-50%, -50%)',
          }}
        >
          <div>Couldn't start</div>
          <pre>{error}</pre>
          <button onClick={() => location.reload()}>Reload</button>
        </div>
      )}
    </div>
  );
}
