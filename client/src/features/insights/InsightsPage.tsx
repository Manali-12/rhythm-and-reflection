import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopBar } from '../../components/TopBar';
import { SectionTabs } from '../../components/SectionTabs';
import { useHabitHistory, useAllMilestones, useMoodEntries, type HabitRow } from '../../api/insights';
import { MOODS, moodColor, moodOf } from '../../lib/moods';
import { HabitFormModal } from '../habits/HabitForm';
import { Icon } from '../../components/Icon';

/* ------------------------------------------------------------------ date utils */

const pad2 = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const HORIZON_META: Record<string, { emoji: string; label: string }> = {
  DAY: { emoji: '📅', label: 'Day' },
  WEEK: { emoji: '🗓️', label: 'Week' },
  MONTH: { emoji: '🌙', label: 'Month' },
  YEAR: { emoji: '🌱', label: 'Year' },
  LIFETIME: { emoji: '♾️', label: 'Lifetime' },
};

/* ================================================================ page */

type InsightTab = 'habits' | 'milestones' | 'moods';

export function InsightsPage() {
  // Every horizon/page opens on its first tab (no tab memory anymore).
  const [tab, setTab] = useState<InsightTab>('habits');

  return (
    <>
      <TopBar title="Insights" />
      <div className="content">
        <div className="page-header">
          <div>
            <div className="page-kicker page-kicker-health"><Icon name="heart" size={13} strokeWidth={2.2} /> Health</div>
            <h1 className="page-title">Insights</h1>
            <p className="page-subtitle">
              Your rhythm over time — habit streaks, milestone movement, and the colours of your days.
            </p>
          </div>
        </div>

        <SectionTabs
          ariaLabel="Insight views"
          tabs={[
            { id: 'habits', icon: <Icon name="flame" size={14} strokeWidth={2.2} />, label: 'Habits' },
            { id: 'milestones', icon: <Icon name="mountain" size={14} strokeWidth={2.2} />, label: 'Milestones' },
            { id: 'moods', icon: <Icon name="sparkles" size={14} strokeWidth={2.2} />, label: 'Moods' },
          ]}
          active={tab}
          onChange={setTab}
        />

        <div className="stack" style={{ marginTop: 16 }}>
          {tab === 'habits' && <HabitsInsight />}
          {tab === 'milestones' && <MilestonesInsight />}
          {tab === 'moods' && <MoodsInsight />}
        </div>
      </div>
    </>
  );
}

/* ================================================================ habits */

function HabitsInsight() {
  const today = startOfDay(new Date());
  const from = iso(addDays(today, -364));
  const to = iso(today);
  const { data, isLoading } = useHabitHistory(from, to);
  const [selected, setSelected] = useState<string>('all');
  const [adding, setAdding] = useState(false);

  const habits = useMemo(() => (data?.habits ?? []).filter((h) => h.isActive), [data?.habits]);
  const logs = data?.logs ?? [];

  const analysis = useMemo(() => {
    if (!habits.length) return null;
    const createdOn: Record<string, number> = {}; // habitId → epoch day it existed from
    habits.forEach((h) => {
      createdOn[h.id] = startOfDay(new Date(h.createdAt)).getTime();
    });
    const doneSet = new Set<string>(); // `${habitId}|${iso}`
    logs.forEach((l) => {
      if (l.isDone) doneSet.add(`${l.habitId}|${l.logDate.slice(0, 10)}`);
    });
    const isScheduled = (h: HabitRow, day: Date) => (h.scheduleDays ?? [0, 1, 2, 3, 4, 5, 6]).includes(day.getDay());
    const existsBy = (h: HabitRow, day: Date) => day.getTime() >= (createdOn[h.id] ?? 0);

    // per-day completion (for the heatmap + trend), respecting schedule & creation date
    const dayStats = new Map<string, { done: number; expected: number }>();
    for (let i = 0; i < 371; i++) {
      const day = addDays(today, -i);
      const key = iso(day);
      let done = 0;
      let expected = 0;
      habits.forEach((h) => {
        if (!existsBy(h, day) || !isScheduled(h, day)) return;
        expected++;
        if (doneSet.has(`${h.id}|${key}`)) done++;
      });
      dayStats.set(key, { done, expected });
    }

    // streaks (current + best) per habit — off-days skip, today gets grace
    const streaks: Record<string, { current: number; best: number; total: number }> = {};
    habits.forEach((h) => {
      let current = 0;
      for (let i = 0; i < 365; i++) {
        const day = addDays(today, -i);
        if (!existsBy(h, day)) break;
        if (!isScheduled(h, day)) continue;
        if (doneSet.has(`${h.id}|${iso(day)}`)) current++;
        else if (i === 0) continue; // today isn't over yet — grace
        else break;
      }
      let best = 0;
      let run = 0;
      for (let i = 364; i >= 0; i--) {
        const day = addDays(today, -i);
        if (!existsBy(h, day) || !isScheduled(h, day)) continue;
        if (doneSet.has(`${h.id}|${iso(day)}`)) {
          run++;
          best = Math.max(best, run);
        } else run = 0;
      }
      const total = logs.filter((l) => l.habitId === h.id && l.isDone).length;
      streaks[h.id] = { current, best, total };
    });

    // last-30-day completion
    let done30 = 0;
    let expected30 = 0;
    for (let i = 0; i < 30; i++) {
      const s = dayStats.get(iso(addDays(today, -i)));
      if (s) {
        done30 += s.done;
        expected30 += s.expected;
      }
    }

    // 12-month trend (calendar months)
    const trend: { label: string; pct: number }[] = [];
    for (let m = 11; m >= 0; m--) {
      const d = new Date(today.getFullYear(), today.getMonth() - m, 1);
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      let dn = 0;
      let ex = 0;
      for (let day = new Date(d); day <= monthEnd && day <= today; day = addDays(day, 1)) {
        const s = dayStats.get(iso(day));
        if (s) {
          dn += s.done;
          ex += s.expected;
        }
      }
      trend.push({ label: MONTHS_SHORT[d.getMonth()], pct: ex ? Math.round((dn / ex) * 100) : 0 });
    }

    const overallBest = Math.max(0, ...habits.map((h) => streaks[h.id].best));
    const overallCurrent = Math.max(0, ...habits.map((h) => streaks[h.id].current));
    const totalDone = logs.filter((l) => l.isDone).length;

    return { dayStats, streaks, done30, expected30, trend, overallBest, overallCurrent, totalDone };
  }, [habits, logs, today]);

  if (isLoading) return <div className="insight-empty">Loading your habit history…</div>;
  if (!analysis || !habits.length) {
    return (
      <div className="insight-empty">
        <span className="insight-empty-emoji">🌱</span>
        No active habits yet — add your first one and it’ll grow here.
        <div style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>+ Add habit</button>
        </div>
        {adding && <HabitFormModal habit={null} onClose={() => setAdding(false)} />}
      </div>
    );
  }

  const { dayStats, streaks, done30, expected30, trend, overallBest, overallCurrent, totalDone } = analysis;
  const pct30 = expected30 ? Math.round((done30 / expected30) * 100) : 0;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>+ Add habit</button>
      </div>
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-value">{pct30}%</div>
          <div className="stat-label">✅ Last 30 days</div>
          <div className="stat-sub">{done30}/{expected30} check-ins</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">🔥 {overallCurrent}</div>
          <div className="stat-label">Current best streak</div>
          <div className="stat-sub">consecutive scheduled days</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">🏆 {overallBest}</div>
          <div className="stat-label">Best streak (365d)</div>
          <div className="stat-sub">longest run on record</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">✅ {totalDone}</div>
          <div className="stat-label">Check-ins (365d)</div>
          <div className="stat-sub">across {habits.length} habit{habits.length === 1 ? '' : 's'}</div>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="calendar" size={15} strokeWidth={2.2} /></span> Year of rhythm</h2>
            <p className="panel-sub">Each square is a day — shade = share of scheduled habits done.</p>
          </div>
          <div className="habit-chips" role="group" aria-label="Choose habit">
            <button className={`habit-chip ${selected === 'all' ? 'active' : ''}`} onClick={() => setSelected('all')}>
              All
            </button>
            {habits.map((h) => (
              <button
                key={h.id}
                className={`habit-chip ${selected === h.id ? 'active' : ''}`}
                onClick={() => setSelected(h.id)}
                style={selected === h.id && h.color ? { borderColor: h.color } : undefined}
              >
                <span className="habit-dot" style={{ background: h.color ?? 'var(--accent)' }} />
                {h.name}
              </button>
            ))}
          </div>
        </div>
        <YearHeatmap
          today={today}
          dayStats={dayStats}
          habits={habits}
          doneKey={(habitId, date) => logs.some((l) => l.habitId === habitId && l.logDate.slice(0, 10) === date && l.isDone)}
          selected={selected}
        />
        <div className="year-legend">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <span key={lvl} className={`year-cell lvl-${lvl}`} />
          ))}
          <span>More</span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="chart-line" size={15} strokeWidth={2.2} /></span> 12-month trend</h2>
            <p className="panel-sub">Monthly completion of scheduled habits.</p>
          </div>
        </div>
        <TrendChart points={trend} />
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="flame" size={15} strokeWidth={2.2} /></span> Streaks</h2>
            <p className="panel-sub">Current run vs your best in the last year.</p>
          </div>
        </div>
        <div className="streak-list">
          {habits.map((h) => {
            const s = streaks[h.id];
            return (
              <div className="streak-row" key={h.id}>
                <span className="habit-dot" style={{ background: h.color ?? 'var(--accent)' }} />
                <span className="streak-name">{h.name}</span>
                <span className="streak-cur">🔥 {s.current}</span>
                <span className="streak-best muted">best {s.best}</span>
                <span className="streak-total muted">✓ {s.total}</span>
              </div>
            );
          })}
        </div>
      </section>

      {adding && <HabitFormModal habit={null} onClose={() => setAdding(false)} />}
    </>
  );
}

/** GitHub-style contribution grid (Monday-first columns). */
function YearHeatmap({
  today,
  dayStats,
  habits,
  doneKey,
  selected,
}: {
  today: Date;
  dayStats: Map<string, { done: number; expected: number }>;
  habits: HabitRow[];
  doneKey: (habitId: string, date: string) => boolean;
  selected: string;
}) {
  const habit = habits.find((h) => h.id === selected);
  // build weeks starting from the Monday on/before (today - 364)
  const start = addDays(today, -364);
  const shift = (start.getDay() + 6) % 7; // Monday-first offset
  const gridStart = addDays(start, -shift);
  const weeks: Date[][] = [];
  let week: Date[] = [];
  for (let i = 0; i < shift; i++) week.push(null as unknown as Date); // pad leading blanks
  for (let d = new Date(gridStart); ; d = addDays(d, 1)) {
    if (d > today) break;
    week.push(new Date(d));
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length) weeks.push(week);

  const level = (day: Date): number => {
    const key = iso(day);
    if (habit) return doneKey(habit.id, key) ? 4 : 0;
    const s = dayStats.get(key);
    if (!s || !s.expected) return 0;
    const r = s.done / s.expected;
    if (r >= 1) return 4;
    if (r >= 0.66) return 3;
    if (r >= 0.33) return 2;
    if (r > 0) return 1;
    return 0;
  };

  const title = (day: Date): string => {
    const key = iso(day);
    const s = dayStats.get(key);
    const base = day.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    if (habit) return `${base} — ${doneKey(habit.id, key) ? `${habit.name} ✓` : `${habit.name} · not done`}`;
    if (!s || !s.expected) return `${base} — nothing scheduled`;
    return `${base} — ${s.done}/${s.expected} done`;
  };

  return (
    <div className="year-heatmap" role="img" aria-label="Habit completion for the last 12 months">
      {weeks.map((w, wi) => (
        <div className="year-week" key={wi}>
          {w.map((d, di) =>
            d ? (
              <span
                key={di}
                className={`year-cell ${habit ? `habit-mode ${doneKey(habit.id, iso(d)) ? 'on' : 'off'}` : `lvl-${level(d)}`}`}
                style={
                  habit && habit.color && doneKey(habit.id, iso(d))
                    ? { background: habit.color }
                    : undefined
                }
                title={title(d)}
              />
            ) : (
              <span key={di} className="year-cell empty" />
            ),
          )}
        </div>
      ))}
    </div>
  );
}

/** Simple SVG line + area chart of monthly completion %. */
function TrendChart({ points }: { points: { label: string; pct: number }[] }) {
  const W = 640;
  const H = 190;
  const PAD_L = 34;
  const PAD_R = 12;
  const PAD_T = 14;
  const PAD_B = 28;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const x = (i: number) => PAD_L + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (pct: number) => PAD_T + innerH - (pct / 100) * innerH;

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${(PAD_T + innerH).toFixed(1)} L${x(0).toFixed(1)},${(PAD_T + innerH).toFixed(1)} Z`;

  return (
    <svg className="trend-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Monthly habit completion trend">
      <defs>
        <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0, 50, 100].map((g) => (
        <g key={g}>
          <line x1={PAD_L} x2={W - PAD_R} y1={y(g)} y2={y(g)} className="trend-grid" />
          <text x={PAD_L - 7} y={y(g) + 4} textAnchor="end" className="trend-tick">{g}%</text>
        </g>
      ))}
      <path d={area} fill="url(#trendFill)" />
      <path d={line} className="trend-line" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.pct)} r={3.5} className="trend-dot">
            <title>{`${p.label} — ${p.pct}%`}</title>
          </circle>
          <text x={x(i)} y={H - 8} textAnchor="middle" className="trend-tick">{p.label}</text>
        </g>
      ))}
    </svg>
  );
}

/* ================================================================ milestones */

const STATUS_META: Record<string, { label: string; color: string }> = {
  DONE: { label: 'Done', color: '#6fcf97' },
  IN_PROGRESS: { label: 'In progress', color: '#f2c94c' },
  PLANNED: { label: 'Planned', color: '#c9c3b8' },
};

function MilestonesInsight() {
  const { data: milestones, isLoading } = useAllMilestones();

  const stats = useMemo(() => {
    const rows = milestones ?? [];
    const byStatus: Record<string, number> = { DONE: 0, IN_PROGRESS: 0, PLANNED: 0 };
    rows.forEach((m) => {
      byStatus[m.status] = (byStatus[m.status] ?? 0) + 1;
    });

    // cumulative created vs completed by month (completion ≈ last update of DONE rows)
    const months: string[] = [];
    if (rows.length) {
      const first = new Date(Math.min(...rows.map((m) => new Date(m.createdAt).getTime())));
      const cursor = new Date(first.getFullYear(), first.getMonth(), 1);
      const last = new Date();
      while (cursor <= last && months.length < 24) {
        months.push(`${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}`);
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }
    const cumulative = months.map((key, i) => {
      const end = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0, 23, 59, 59);
      const created = rows.filter((m) => new Date(m.createdAt) <= end).length;
      const completed = rows.filter((m) => m.status === 'DONE' && new Date(m.updatedAt) <= end).length;
      return { label: MONTHS_SHORT[Number(key.slice(5, 7)) - 1], created, completed, i };
    });

    const byHorizon: { horizon: string; total: number; done: number; inProgress: number }[] = [];
    (['DAY', 'WEEK', 'MONTH', 'YEAR', 'LIFETIME'] as const).forEach((hz) => {
      const group = rows.filter((m) => m.horizon === hz);
      if (group.length) {
        byHorizon.push({
          horizon: hz,
          total: group.length,
          done: group.filter((m) => m.status === 'DONE').length,
          inProgress: group.filter((m) => m.status === 'IN_PROGRESS').length,
        });
      }
    });

    const recent = [...rows].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)).slice(0, 6);

    return { total: rows.length, byStatus, cumulative, byHorizon, recent };
  }, [milestones]);

  if (isLoading) return <div className="insight-empty">Loading milestones…</div>;
  if (!stats.total) {
    return (
      <div className="insight-empty">
        <span className="insight-empty-emoji">🏔️</span>
        No milestones yet — add them on the Month (🎯 Goals) or Year page and watch them move here.
      </div>
    );
  }

  const { byStatus, cumulative, byHorizon, recent } = stats;
  const donePct = stats.total ? Math.round(((byStatus.DONE ?? 0) / stats.total) * 100) : 0;

  return (
    <>
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-value">{donePct}%</div>
          <div className="stat-label">🏔️ Completed</div>
          <div className="stat-sub">{byStatus.DONE ?? 0} of {stats.total} milestones</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">◐ {byStatus.IN_PROGRESS ?? 0}</div>
          <div className="stat-label">In progress</div>
          <div className="stat-sub">moving right now</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">○ {byStatus.PLANNED ?? 0}</div>
          <div className="stat-label">Planned</div>
          <div className="stat-sub">still ahead of you</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">📅 {stats.total}</div>
          <div className="stat-label">Total tracked</div>
          <div className="stat-sub">across {byHorizon.length} horizon{byHorizon.length === 1 ? '' : 's'}</div>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="target" size={15} strokeWidth={2.2} /></span> Status mix</h2>
            <p className="panel-sub">Where your milestones stand today.</p>
          </div>
        </div>
        <div className="donut-wrap">
          <Donut segments={[
            { value: byStatus.DONE ?? 0, color: STATUS_META.DONE.color, label: 'Done' },
            { value: byStatus.IN_PROGRESS ?? 0, color: STATUS_META.IN_PROGRESS.color, label: 'In progress' },
            { value: byStatus.PLANNED ?? 0, color: STATUS_META.PLANNED.color, label: 'Planned' },
          ]} centerTop={`${donePct}%`} centerBottom="done" />
          <div className="donut-legend">
            {(['DONE', 'IN_PROGRESS', 'PLANNED'] as const).map((s) => (
              <div className="donut-legend-row" key={s}>
                <span className="legend-dot" style={{ background: STATUS_META[s].color }} />
                {STATUS_META[s].label}
                <strong>{byStatus[s] ?? 0}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="chart-line" size={15} strokeWidth={2.2} /></span> Created vs completed</h2>
            <p className="panel-sub">Cumulative movement over time (completion dated by last update).</p>
          </div>
        </div>
        <CumulativeChart points={cumulative} />
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="compass" size={15} strokeWidth={2.2} /></span> By horizon</h2>
            <p className="panel-sub">How far each part of life has moved.</p>
          </div>
        </div>
        <div className="horizon-bars">
          {byHorizon.map((h) => {
            const pct = Math.round((h.done / h.total) * 100);
            const meta = HORIZON_META[h.horizon];
            return (
              <div className="horizon-bar-row" key={h.horizon}>
                <span className="horizon-bar-label">{meta.emoji} {meta.label}</span>
                <div className="horizon-bar-track">
                  <div className="horizon-bar-fill" style={{ width: `${pct}%` }} />
                  <div
                    className="horizon-bar-progress"
                    style={{ left: `${pct}%`, width: `${Math.round((h.inProgress / h.total) * 100)}%` }}
                  />
                </div>
                <span className="horizon-bar-count">{h.done}/{h.total}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="refresh" size={15} strokeWidth={2.2} /></span> Recent movement</h2>
            <p className="panel-sub">The milestones you touched most recently.</p>
          </div>
        </div>
        <div className="mover-list">
          {recent.map((m) => {
            const meta = HORIZON_META[m.horizon];
            const st = STATUS_META[m.status] ?? STATUS_META.PLANNED;
            return (
              <div className="mover-row" key={m.id}>
                <span className="mover-horizon" title={meta.label}>{meta.emoji}</span>
                <span className="mover-title">{m.title}</span>
                <span className="mover-status" style={{ background: st.color }}>{st.label}</span>
                <span className="mover-date muted">
                  {new Date(m.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

function Donut({
  segments,
  centerTop,
  centerBottom,
}: {
  segments: { value: number; color: string; label: string }[];
  centerTop: string;
  centerBottom: string;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0) || 1;
  const R = 54;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <svg className="donut" viewBox="0 0 140 140" role="img" aria-label="Milestone status distribution">
      <circle cx="70" cy="70" r={R} className="donut-track" />
      {segments.filter((s) => s.value > 0).map((s) => {
        const len = (s.value / total) * C;
        const el = (
          <circle
            key={s.label}
            cx="70"
            cy="70"
            r={R}
            stroke={s.color}
            strokeDasharray={`${len} ${C - len}`}
            strokeDashoffset={-offset}
            className="donut-seg"
          >
            <title>{`${s.label}: ${s.value}`}</title>
          </circle>
        );
        offset += len;
        return el;
      })}
      <text x="70" y="66" textAnchor="middle" className="donut-center-top">{centerTop}</text>
      <text x="70" y="86" textAnchor="middle" className="donut-center-bottom">{centerBottom}</text>
    </svg>
  );
}

function CumulativeChart({ points }: { points: { label: string; created: number; completed: number }[] }) {
  if (points.length < 2) {
    return <div className="insight-empty" style={{ padding: '18px 0' }}>Not enough history yet — it grows as your milestones do.</div>;
  }
  const W = 640;
  const H = 190;
  const PAD_L = 30;
  const PAD_R = 12;
  const PAD_T = 14;
  const PAD_B = 28;
  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const maxV = Math.max(1, ...points.map((p) => p.created));
  const x = (i: number) => PAD_L + (i / (points.length - 1)) * innerW;
  const y = (v: number) => PAD_T + innerH - (v / maxV) * innerH;
  const path = (key: 'created' | 'completed') =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  const labelEvery = Math.ceil(points.length / 8);

  return (
    <svg className="trend-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Cumulative milestones created vs completed">
      <path d={path('created')} className="cum-line created" />
      <path d={path('completed')} className="cum-line completed" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.created)} r={3} className="cum-dot created">
            <title>{`${p.label} — created ${p.created}`}</title>
          </circle>
          <circle cx={x(i)} cy={y(p.completed)} r={3} className="cum-dot completed">
            <title>{`${p.label} — completed ${p.completed}`}</title>
          </circle>
          {i % labelEvery === 0 && (
            <text x={x(i)} y={H - 8} textAnchor="middle" className="trend-tick">{p.label}</text>
          )}
        </g>
      ))}
      <g className="cum-legend">
        <line x1={PAD_L} x2={PAD_L + 18} y1={PAD_T + 4} y2={PAD_T + 4} className="cum-line created" />
        <text x={PAD_L + 24} y={PAD_T + 8} className="trend-tick">created</text>
        <line x1={PAD_L + 84} x2={PAD_L + 102} y1={PAD_T + 4} y2={PAD_T + 4} className="cum-line completed" />
        <text x={PAD_L + 108} y={PAD_T + 8} className="trend-tick">completed</text>
      </g>
    </svg>
  );
}

/* ================================================================ moods */

function MoodsInsight() {
  const today = startOfDay(new Date());
  const from = iso(addDays(today, -179));
  const to = iso(today);
  const { data: entries, isLoading } = useMoodEntries(from, to);
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const byDate = useMemo(() => {
    const map = new Map<string, { mood: string; note: string | null }>();
    (entries ?? []).forEach((e) => {
      if (e.mood) map.set(e.entryDate.slice(0, 10), { mood: e.mood, note: e.moodNote });
    });
    return map;
  }, [entries]);

  const river = useMemo(() => {
    const days: { key: string; mood: string | null; note: string | null }[] = [];
    for (let i = 89; i >= 0; i--) {
      const key = iso(addDays(today, -i));
      const v = byDate.get(key);
      days.push({ key, mood: v?.mood ?? null, note: v?.note ?? null });
    }
    return days;
  }, [byDate, today]);

  const stats = useMemo(() => {
    const dist: Record<string, number> = {};
    MOODS.forEach((m) => (dist[m.id] = 0));
    let logged = 0;
    byDate.forEach((v) => {
      if (dist[v.mood] !== undefined) dist[v.mood]++;
      logged++;
    });
    const weekday = Array.from({ length: 7 }, () => ({ total: 0, counts: {} as Record<string, number> }));
    byDate.forEach((v, key) => {
      const wd = (new Date(`${key}T00:00:00`).getDay() + 6) % 7; // Monday-first
      weekday[wd].total++;
      weekday[wd].counts[v.mood] = (weekday[wd].counts[v.mood] ?? 0) + 1;
    });
    return { dist, logged, weekday };
  }, [byDate]);

  if (isLoading) return <div className="insight-empty">Loading your colours…</div>;

  const maxDist = Math.max(1, ...MOODS.map((m) => stats.dist[m.id]));
  const pctLogged = Math.round((stats.logged / 180) * 100);

  // calendar grid (Monday-first) for the selected month
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ];
  const canGoNext = month < new Date(today.getFullYear(), today.getMonth(), 1);

  return (
    <>
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-value">🎨 {stats.logged}</div>
          <div className="stat-label">Days with a mood</div>
          <div className="stat-sub">last 180 days · {pctLogged}%</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{stats.logged ? MOODS.reduce((a, b) => (stats.dist[b.id] > stats.dist[a.id] ? b : a)).emoji : '—'}</div>
          <div className="stat-label">Most common shade</div>
          <div className="stat-sub">
            {stats.logged
              ? MOODS.reduce((a, b) => (stats.dist[b.id] > stats.dist[a.id] ? b : a)).label
              : 'pick a mood on any Day page'}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-value">🗓️</div>
          <div className="stat-label">Colour of the week</div>
          <div className="stat-sub">see the river below</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">🌙</div>
          <div className="stat-label">Mood × weekday</div>
          <div className="stat-sub">patterns emerge below</div>
        </div>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="droplet" size={15} strokeWidth={2.2} /></span> Mood river</h2>
            <p className="panel-sub">The last 90 days as one gradient — hover any day for its story.</p>
          </div>
        </div>
        <div className="mood-river" role="img" aria-label="Mood colours for the last 90 days">
          {river.map((d) => (
            <span
              key={d.key}
              className={`river-cell ${d.mood ? '' : 'none'}`}
              style={d.mood ? { background: moodColor(d.mood) ?? undefined } : undefined}
              title={
                d.mood
                  ? `${new Date(`${d.key}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} — ${moodOf(d.mood)?.emoji} ${moodOf(d.mood)?.label}${d.note ? ` — ${d.note}` : ''}`
                  : `${new Date(`${d.key}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} — no mood`
              }
            />
          ))}
        </div>
        <div className="river-labels">
          {river.map((d, i) => (
            <span key={d.key} className="river-label">
              {d.key.endsWith('-01') || i === 0 ? MONTHS_SHORT[Number(d.key.slice(5, 7)) - 1] : ''}
            </span>
          ))}
        </div>
      </section>

      <div className="insight-split">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title"><span className="emoji"><Icon name="calendar" size={15} strokeWidth={2.2} /></span> Mood calendar</h2>
              <p className="panel-sub">Click a day to open it.</p>
            </div>
            <div className="month-nav">
              <button className="btn btn-small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button>
              <span className="month-nav-label">
                {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </span>
              <button className="btn btn-small" disabled={!canGoNext} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button>
            </div>
          </div>
          <div className="mood-cal">
            <div className="mood-cal-head">
              {WD_LABELS.map((w) => <span key={w}>{w}</span>)}
            </div>
            <div className="mood-cal-grid">
              {cells.map((d, i) => {
                if (!d) return <span key={`b${i}`} className="mood-cal-cell blank" />;
                const key = iso(d);
                const v = byDate.get(key);
                const color = v ? moodColor(v.mood) : null;
                const isToday = key === iso(today);
                return (
                  <button
                    key={key}
                    type="button"
                    className={`mood-cal-cell ${color ? 'filled' : ''} ${isToday ? 'today' : ''}`}
                    style={color ? { background: color } : undefined}
                    title={
                      v
                        ? `${moodOf(v.mood)?.label}${v.note ? ` — ${v.note}` : ''}`
                        : `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} — no mood`
                    }
                    onClick={() => navigate(`/day/${key}`)}
                  >
                    <span className="mood-cal-num">{d.getDate()}</span>
                    {v && <span className="mood-cal-emoji">{moodOf(v.mood)?.emoji ?? ''}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title"><span className="emoji"><Icon name="target" size={15} strokeWidth={2.2} /></span> Shade distribution</h2>
              <p className="panel-sub">How often each mood visited.</p>
            </div>
          </div>
          <div className="mood-dist">
            {MOODS.map((m) => (
              <div className="mood-dist-row" key={m.id}>
                <span className="mood-dist-label">{m.emoji} {m.label}</span>
                <div className="mood-dist-track">
                  <div className="mood-dist-fill" style={{ width: `${(stats.dist[m.id] / maxDist) * 100}%`, background: m.color }} />
                </div>
                <span className="mood-dist-count">{stats.dist[m.id]}</span>
              </div>
            ))}
            {!stats.logged && <div className="insight-empty" style={{ padding: '10px 0' }}>No moods logged yet — pick one on a Day page 🎨</div>}
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="grid" size={15} strokeWidth={2.2} /></span> Mood by weekday</h2>
            <p className="panel-sub">Do Mondays look different from Sundays?</p>
          </div>
        </div>
        <div className="weekday-bars">
          {stats.weekday.map((w, i) => {
            const dominant = MOODS.reduce((a, b) => ((w.counts[b.id] ?? 0) > (w.counts[a.id] ?? 0) ? b : a), MOODS[0]);
            return (
              <div className="weekday-row" key={WD_LABELS[i]}>
                <span className="weekday-label">{WD_LABELS[i]}</span>
                <div className="weekday-track">
                  {MOODS.filter((m) => (w.counts[m.id] ?? 0) > 0).map((m) => (
                    <span
                      key={m.id}
                      className="weekday-seg"
                      style={{ width: `${((w.counts[m.id] ?? 0) / Math.max(1, w.total)) * 100}%`, background: m.color }}
                      title={`${WD_LABELS[i]} — ${m.label}: ${w.counts[m.id]}`}
                    />
                  ))}
                  {w.total === 0 && <span className="weekday-empty">—</span>}
                </div>
                <span className="weekday-dom">{w.total ? dominant.emoji : ''}</span>
              </div>
            );
          })}
        </div>
        <div className="mood-legend">
          {MOODS.map((m) => (
            <span className="mood-legend-item" key={m.id}>
              <span className="legend-dot" style={{ background: m.color }} />
              {m.emoji} {m.label}
            </span>
          ))}
        </div>
      </section>
    </>
  );
}
