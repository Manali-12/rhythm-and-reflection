import { useState } from 'react';

export type TabDef<T extends string> = { id: T; icon: string; label: string };

/**
 * Top navigation used by the Year, Month and Week pages: clicking a tab
 * shows the matching section below instead of scrolling through everything.
 * Reuses the chart-tabs styles from the Month habit graphs.
 */
export function SectionTabs<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
}: {
  tabs: readonly TabDef<T>[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="chart-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className={`chart-tab ${active === tab.id ? 'active' : ''}`}
          onClick={() => onChange(tab.id)}
        >
          <span aria-hidden="true">{tab.icon}</span> {tab.label}
        </button>
      ))}
    </div>
  );
}

/** Tab state that survives reloads, e.g. `usePersistedTab('rr-month-tab', 'calendar')`. */
export function usePersistedTab<T extends string>(key: string, fallback: T): [T, (tab: T) => void] {
  const [tab, setTabState] = useState<T>(() => {
    try {
      const saved = window.localStorage.getItem(key);
      return (saved as T | null) ?? fallback;
    } catch {
      return fallback;
    }
  });
  const setTab = (next: T) => {
    setTabState(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      /* ignore */
    }
  };
  return [tab, setTab];
}
