export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function TopBar({ title, saveState }: { title: string; saveState?: SaveState }) {
  const label = saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : saveState === 'error' ? 'Error saving' : '';
  return (
    <header className="topbar">
      <div className="topbar-title">
        <strong>Rhythm & Reflection</strong> / {title}
      </div>
      {saveState && saveState !== 'idle' && <div className={`save-indicator ${saveState}`}>{label}</div>}
    </header>
  );
}
