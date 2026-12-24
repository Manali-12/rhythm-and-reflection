import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { HubPage } from '../features/hub/HubPage';
import { DayPage } from '../features/day/DayPage';
import { WeekPage } from '../features/week/WeekPage';
import { MonthPage } from '../features/month/MonthPage';
import { YearPage } from '../features/year/YearPage';
import { LifetimePage } from '../features/lifetime/LifetimePage';
import { InsightsPage } from '../features/insights/InsightsPage';
import { GalleryPage } from '../features/gallery/GalleryPage';
import { JournalPage } from '../features/journal/JournalPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { DEFAULT_HORIZON_ICONS, THEME_IDS, useHorizonIcons, useSettings, type HorizonId } from '../api/settings';
import { Icon, type IconName } from '../components/Icon';
import { useDriveAutoBackup } from '../hooks/useDriveBackup';
import { restoreSession, useSession } from '../api/auth';
import { AuthPage } from './AuthPage';

/* -------------------------------------------------------------------------- */
/* Navigation: the planner's sections (Today / Plans / Health / Library /      */
/* Journal) — only sections the product actually has data for. Money + Home    */
/* were deliberately left out rather than faked with sample data.              */
/* -------------------------------------------------------------------------- */

type NavEntry = {
  id: HorizonId;
  text: string;
  to: string;
  end?: boolean;
  icon: IconName;
  /** CSS custom property for the section accent (nav chip, active pill, badges). */
  accent: string;
};

type NavSection = NavEntry & { /** Nested horizon links shown under a section label. */ children?: NavEntry[] };

const SECTIONS: NavSection[] = [
  { id: 'home', text: 'Today', to: '/', end: true, icon: 'sun', accent: 'var(--acc-today)' },
  {
    id: 'day',
    text: 'Plans',
    to: '/day/today',
    icon: 'mountain',
    accent: 'var(--acc-plans)',
    children: [
      { id: 'day', text: 'Day', to: '/day/today', icon: 'clock', accent: 'var(--acc-plans)' },
      { id: 'week', text: 'Week', to: '/week/current', icon: 'calendar', accent: 'var(--acc-plans)' },
      { id: 'month', text: 'Month', to: '/month/current', icon: 'grid', accent: 'var(--acc-plans)' },
      { id: 'year', text: 'Year', to: '/year/current', icon: 'compass', accent: 'var(--acc-plans)' },
      { id: 'lifetime', text: 'Lifetime', to: '/lifetime', icon: 'mountain', accent: 'var(--acc-plans)' },
    ],
  },
  { id: 'insights', text: 'Health', to: '/insights', icon: 'heart', accent: 'var(--acc-health)' },
  { id: 'gallery', text: 'Library', to: '/gallery', icon: 'image', accent: 'var(--acc-library)' },
  { id: 'journal', text: 'Journal', to: '/journal', icon: 'journal', accent: 'var(--acc-journal)' },
];

/** Mobile bottom bar: four primary sections + "More" (opens the full drawer). */
const BOTTOM_NAV: NavSection['id'][] = ['home', 'day', 'insights', 'journal'];

/**
 * A nav glyph: the user's customised emoji still wins (settings → icons);
 * otherwise the v2 default is the stroke icon in a soft tinted chip.
 */
function NavGlyph({ id, icon, icons, size = 17 }: { id: HorizonId; icon: IconName; icons: Record<HorizonId, string>; size?: number }) {
  const custom = icons[id] && icons[id] !== DEFAULT_HORIZON_ICONS[id];
  if (custom) {
    return (
      <span className="nav-emoji" aria-hidden="true">
        {icons[id]}
      </span>
    );
  }
  return (
    <span className="nav-chip" aria-hidden="true">
      <Icon name={icon} size={size} />
    </span>
  );
}

function Layout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rr-sidebar') === 'collapsed');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const icons = useHorizonIcons();
  const { data: settings } = useSettings();
  useDriveAutoBackup(); // Google Drive auto-backup: save-on-change while the app is open

  /* theme: apply as data-theme on <html>; mirror to localStorage so the next
     load paints the right colours before settings arrive (see main.tsx). */
  const theme = settings?.theme && THEME_IDS.includes(settings.theme) ? settings.theme : 'cream';
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('rr-theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('rr-sidebar', collapsed ? 'collapsed' : 'open');
  }, [collapsed]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const isCurrent = (entry: NavEntry) =>
    entry.end ? location.pathname === entry.to : location.pathname.startsWith(entry.to);

  return (
    <div className={`app-shell ${collapsed ? 'collapsed' : ''}`}>
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            className="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setDrawerOpen(false)}
          />
        )}
      </AnimatePresence>

      <aside
        className={`sidebar ${drawerOpen ? 'drawer-open' : ''} ${hoverOpen ? 'hover-open' : ''}`}
        onMouseEnter={() => {
          if (collapsed && !drawerOpen) setHoverOpen(true);
        }}
        onMouseLeave={() => setHoverOpen(false)}
      >
        <div className="brand">
          <span className="brand-emoji brand-emoji-icon">
            <Icon name="sparkles" size={20} strokeWidth={2} />
          </span>
          <div className="brand-text">
            <div className="brand-mark">Rhythm &amp; Reflection</div>
            <div className="brand-sub">Plan. Reflect. Repeat.</div>
          </div>
          <button
            className="sidebar-toggle"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand' : 'Collapse'}
            onClick={() => setCollapsed((v) => !v)}
          >
            <Icon name={collapsed ? 'chevron-right' : 'chevron-left'} size={14} strokeWidth={2} />
          </button>
        </div>

        <nav className="nav-groups" aria-label="Sections">
          {SECTIONS.map((section) => (
            <div className="nav-group" key={section.id} style={{ '--nav-accent': section.accent } as React.CSSProperties}>
              {section.children ? (
                <>
                  <div className="nav-label">{section.text}</div>
                  {section.children.map((child) => (
                    <NavLink
                      key={child.to}
                      to={child.to}
                      title={child.text}
                      className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                    >
                      <NavGlyph id={child.id} icon={child.icon} icons={icons} />
                      <span className="nav-text">{child.text}</span>
                    </NavLink>
                  ))}
                </>
              ) : (
                <NavLink
                  to={section.to}
                  end={section.end}
                  title={section.text}
                  className={({ isActive }) => `nav-link nav-link-section ${isActive ? 'active' : ''}`}
                >
                  <NavGlyph id={section.id} icon={section.icon} icons={icons} />
                  <span className="nav-text">{section.text}</span>
                </NavLink>
              )}
            </div>
          ))}
        </nav>

        <nav className="nav-footer">
          <NavLink
            to="/settings/backup"
            title="Backup & Settings"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <NavGlyph id="settings" icon="settings" icons={icons} />
            <span className="nav-text">Backup &amp; Settings</span>
          </NavLink>
        </nav>
      </aside>

      <main className="main">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile: bottom bar for the four primary sections + More (full drawer). */}
      <nav className="bottom-nav" aria-label="Primary">
        {BOTTOM_NAV.map((id) => {
          const section = SECTIONS.find((s) => s.id === id);
          if (!section) return null;
          const active = isCurrent(section) || (section.children?.some(isCurrent) ?? false);
          return (
            <NavLink
              key={id}
              to={section.to}
              end={section.end}
              className={`bottom-link ${active ? 'active' : ''}`}
              style={{ '--nav-accent': section.accent } as React.CSSProperties}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bottom-glyph">
                <NavGlyph id={section.id} icon={section.icon} icons={icons} size={19} />
              </span>
              <span className="bottom-label">{section.text}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          className={`bottom-link ${drawerOpen ? 'active' : ''}`}
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
        >
          <span className="bottom-glyph">
            <span className="nav-chip">
              <Icon name="more" size={19} />
            </span>
          </span>
          <span className="bottom-label">More</span>
        </button>
      </nav>
    </div>
  );
}

export function App() {
  const status = useSession();
  const queryClient = useQueryClient();
  const prevStatus = useRef(status);

  // Validate a stored session once at boot (clears it if the server says no).
  useEffect(() => {
    void restoreSession();
  }, []);

  // Switching users (sign-out → sign-in, or expiry) must not leak the previous
  // user's cached queries into the new session.
  useEffect(() => {
    if (prevStatus.current !== status) {
      prevStatus.current = status;
      queryClient.clear();
    }
  }, [status, queryClient]);

  if (status === 'loading') {
    return (
      <div className="auth-screen">
        <div className="auth-loading">🌿 Opening your space…</div>
      </div>
    );
  }
  if (status === 'anonymous') return <AuthPage />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HubPage />} />
        {/* bare horizon paths redirect to their current period */}
        <Route path="/day" element={<Navigate to="/day/today" replace />} />
        <Route path="/week" element={<Navigate to="/week/current" replace />} />
        <Route path="/month" element={<Navigate to="/month/current" replace />} />
        <Route path="/year" element={<Navigate to="/year/current" replace />} />
        <Route path="/day/:date" element={<DayPage />} />
        <Route path="/week/:start" element={<WeekPage />} />
        <Route path="/month/:month" element={<MonthPage />} />
        <Route path="/year/:year" element={<YearPage />} />
        <Route path="/lifetime" element={<LifetimePage />} />
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/journal" element={<JournalPage />} />
        <Route path="/settings/backup" element={<SettingsPage />} />
      </Route>
    </Routes>
  );
}
