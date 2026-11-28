import type { JSX } from 'react';
import { WALLPAPERS, type WallpaperId } from './theme';

const WALLPAPER_IDS = Object.keys(WALLPAPERS) as WallpaperId[];

export function SettingsPanel({ wallpaper, setWallpaper, fontSize, setFontSize, onClose }: { wallpaper: WallpaperId; setWallpaper: (id: WallpaperId) => void; fontSize: number; setFontSize: (n: number) => void; onClose: () => void }): JSX.Element {
  return (
    <div className="settings-panel">
      <section className="settings-section">
        <h3>Desktop</h3>
        <div className="setting-row swatches">
          {WALLPAPER_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className="wallpaper-swatch"
              style={{ background: WALLPAPERS[id].css }}
              aria-label={WALLPAPERS[id].name}
              aria-pressed={wallpaper === id}
              onClick={() => setWallpaper(id)}
            >
              <span className="swatch-caption">{WALLPAPERS[id].name}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="settings-section">
        <h3>Terminal</h3>
        <div className="setting-row">
          <label htmlFor="terminal-font-size">Font size</label>
          <input
            id="terminal-font-size"
            type="range"
            min={10}
            max={24}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
          />
          <span className="setting-value">{fontSize}px</span>
        </div>
      </section>

      <section className="settings-section">
        <h3>Machine</h3>
        <div className="setting-row">Linux kernel in WebAssembly</div>
        <div className="setting-row">Base shell, no distro image</div>
        <div className="setting-row">Runs locally in your browser</div>
      </section>

      <section className="settings-section">
        <h3>About</h3>
        <div className="setting-row">A browser desktop demo built with unkernel.</div>
      </section>
    </div>
  );
}
