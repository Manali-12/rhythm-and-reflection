import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Route, Routes, useLocation } from 'react-router-dom';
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
import { SettingsPage } from '../features/settings/SettingsPage';
import { THEME_IDS, useHorizonIcons, useSettings } from '../api/settings';
import { useDriveAutoBackup } from '../hooks/useDriveBackup';
import { restoreSession, useSession } from '../api/auth';
import { AuthPage } from './AuthPage';

const NAV = [
  {
    label: 'Home',
    items: [{ id: 'home' as const, to: '/', end: true, text: 'Rhythm Hub' }],
  },
  {
    label: 'Horizons',
    items: [
      { id: 'day' as const, to: '/day/today', text: 'Day' },
      { id: 'week' as const, to: '/week/current', text: 'Week' },
      { id: 'month' as const, to: '/month/current', text: 'Month' },
      { id: 'year' as const, to: '/year/current', text: 'Year' },
      { id: 'lifetime' as const, to: '/lifetime', text: 'Lifetime' },
    ],
  },
  {
    label: 'Progress',
    items: [
      { id: 'insights' as const, to: '/insights', text: 'Insights' },
      { id: 'gallery' as const, to: '/gallery', text: 'Gallery' },
    ],
  },
];

function Layout() {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rr-sidebar') === 'collapsed');  const [drawerOpen, setDrawerOpen] = useState(false);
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

  return (
    <div className={`app-shell ${collapsed ? 'collapsed' : ''}`}>
      {!drawerOpen && (
        <button className="mobile-menu-btn" aria-label="Open menu" onClick={() => setDrawerOpen(true)}>
          ☰
        </button>
      )}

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
          <span className="brand-emoji">🌿</span>
          <div className="brand-text">
            <div className="brand-mark">Rhythm & Reflection</div>
            <div className="brand-sub">Plan. Reflect. Repeat.</div>
          </div>
          <button
            className="sidebar-toggle"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand' : 'Collapse'}
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? '»' : '«'}
          </button>
        </div>

        <nav className="nav-groups">
          {NAV.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-label">{group.label}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={'end' in item ? item.end : undefined}
                  title={item.text}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                >
                  <span className="nav-emoji">{icons[item.id]}</span>
                  <span className="nav-text">{item.text}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <nav className="nav-footer">
          <NavLink
            to="/settings/backup"
            title="Backup & Settings"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <span className="nav-emoji">{icons.settings}</span>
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
        <Route path="/day/:date" element={<DayPage />} />
        <Route path="/week/:start" element={<WeekPage />} />
        <Route path="/month/:month" element={<MonthPage />} />
        <Route path="/year/:year" element={<YearPage />} />
        <Route path="/lifetime" element={<LifetimePage />} />
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/settings/backup" element={<SettingsPage />} />
      </Route>
    </Routes>
  );
}
