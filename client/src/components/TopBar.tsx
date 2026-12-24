import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export type Mode = 'light' | 'dark';

const MODE_KEY = 'rr-mode';

/** Current light/dark mode, pre-painted in main.tsx before React mounts. */
export function readMode(): Mode {
  try {
    return localStorage.getItem(MODE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/**
 * One-click light/dark toggle. The mode is a device preference (localStorage,
 * painted pre-mount so there's no flash) and reuses the mood theme's token layer.
 */
function ModeToggle() {
  const [mode, setMode] = useState<Mode>(() => readMode());

  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === MODE_KEY && (e.newValue === 'dark' || e.newValue === 'light')) setMode(e.newValue);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const toggle = () => {
    const next: Mode = mode === 'dark' ? 'light' : 'dark';
    setMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* ignore */
    }
    /* Cross-fade the whole shell while the palette swaps (no hard flash). */
    const root = document.documentElement;
    root.dataset.mode = next;
    root.classList.add('mode-swap');
    window.setTimeout(() => root.classList.remove('mode-swap'), 480);
  };

  const isDark = mode === 'dark';
  return (
    <button
      type="button"
      className="mode-toggle"
      onClick={toggle}
      aria-pressed={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
    >
      <span className="mode-toggle-thumb" aria-hidden="true">
        <Icon name={isDark ? 'moon' : 'sun'} size={14} strokeWidth={2} />
      </span>
      <span className="mode-toggle-label" aria-hidden="true">
        {isDark ? 'Dark' : 'Light'}
      </span>
    </button>
  );
}

export function TopBar({ title, saveState }: { title: string; saveState?: SaveState }) {
  const label = saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'error' ? 'Error saving' : '';
  return (
    <header className="topbar">
      <div className="topbar-title">
        {/* Breadcrumb — the brand segment links back to the Home dashboard. */}
        <strong>
          <Link to="/">Rhythm &amp; Reflection</Link>
        </strong>
        / {title}
      </div>
      <div className="topbar-actions">
        {saveState && saveState !== 'idle' && <div className={`save-indicator ${saveState}`}>{label}</div>}
        <ModeToggle />
      </div>
    </header>
  );
}
