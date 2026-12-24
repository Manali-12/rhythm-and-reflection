import type { ReactNode } from 'react';

export type TabDef<T extends string> = { id: T; icon: ReactNode; label: string };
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
          <span className="tab-icon" aria-hidden="true">{tab.icon}</span> {tab.label}
        </button>
      ))}
    </div>
  );
}
