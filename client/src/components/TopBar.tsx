import { Link } from 'react-router-dom';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function TopBar({ title, saveState }: { title: string; saveState?: SaveState }) {
  const label = saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'error' ? 'Error saving' : '';
  return (
    <header className="topbar">
      <div className="topbar-title">
        {/* Breadcrumb — the brand segment links back to the Home dashboard. */}
        <strong>
          <Link to="/">Rhythm & Reflection</Link>
        </strong>
        / {title}
      </div>
      {saveState && saveState !== 'idle' && <div className={`save-indicator ${saveState}`}>{label}</div>}
    </header>
  );
}
