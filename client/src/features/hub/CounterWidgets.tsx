import { useEffect, useState, type CSSProperties } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { api } from '../../api/client';
import { useSaveSetting, useSettings, type AppSettings } from '../../api/settings';

/**
 * 🎛️ Dashboard counter widgets (Home page row): 💧 water, 🚶 steps,
 * 📚 study, 💊 medicines, 🧹 chores, 📝 job applications — plus a ⚙️ picker
 * so the user chooses which of them they actually want to track.
 *
 * All counters are stored in `daily_entries.counters` (one JSON object per
 * day), so they ride along with the Google Drive backup/restore for free.
 * Each widget owns a distinct visual — a filling glass, a 10-bar path, a
 * progress ring, capsules, tiles and a 10-application path.
 */

type Counters = Record<string, number>;
type EntryRow = { counters?: Counters | null };

/** The fixed starter set — the ⚙️ picker toggles which of these are shown (order = display order). */
export const WIDGETS = [
  { id: 'water', emoji: '💧', name: 'Water' },
  { id: 'steps', emoji: '🚶', name: 'Steps' },
  { id: 'study', emoji: '📚', name: 'Study' },
  { id: 'meds', emoji: '💊', name: 'Medicines' },
  { id: 'chores', emoji: '🧹', name: 'Chores' },
  { id: 'jobs', emoji: '📝', name: 'Job applications' },
] as const;
type WidgetId = (typeof WIDGETS)[number]['id'];
const ALL_IDS: WidgetId[] = WIDGETS.map((w) => w.id);

/** Fixed goals for the starter set (visual targets — going over shows a badge). */
const GOALS = { water: 8, steps: 10_000, study: 120, meds: 3, chores: 5, jobs: 10 } as const;

const fmtStudy = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}` : `${min}m`);

export function CounterWidgets({ date }: { date: string }) {
  const qc = useQueryClient();
  const { data: row } = useQuery<EntryRow | null>({
    queryKey: ['daily-counters', date],
    queryFn: () => api.get(`/daily-entries/${date}`),
  });
  const counters: Counters = row?.counters ?? {};

  /* ---------- which widgets are shown (⚙️ picker, persisted in settings) ---------- */
  const { data: settings } = useSettings();
  const saveSetting = useSaveSetting();
  const [pickerOpen, setPickerOpen] = useState(false);
  const stored = settings?.widgets;
  const enabled: string[] = stored && stored.length > 0 ? stored : ALL_IDS;
  const show = (id: WidgetId) => enabled.includes(id);

  const toggle = (id: WidgetId) => {
    const next = enabled.includes(id)
      ? enabled.filter((x) => x !== id)
      : ALL_IDS.filter((x) => enabled.includes(x) || x === id); // keep display order
    if (next.length === 0) {
      toast.error('Keep at least one widget to track');
      return;
    }
    // optimistic: flip the checkbox immediately, roll back if the save fails
    qc.setQueryData<AppSettings>(['settings'], (old) => ({ ...(old ?? {}), widgets: next }));
    saveSetting.mutate(
      { key: 'widgets', value: next },
      {
        onError: () => {
          qc.invalidateQueries({ queryKey: ['settings'] });
          toast.error('Could not save your widget choice');
        },
      },
    );
  };

  // close the picker on outside click / Escape
  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.cw-gear')) setPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  /* ---------- responsive column count (grid var; ≤1240px is handled in CSS) ---------- */
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1500px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1500px)');
    const onChange = () => setWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const cols = Math.min(enabled.length + 1, wide ? 7 : 5); // +1 = the ⚙️ card

  const save = useMutation({
    /** Merge only the changed keys — the server does an atomic `jsonb ||`. */
    mutationFn: (patch: Counters) => api.put(`/daily-entries/${date}/counters`, { counters: patch }),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ['daily-counters', date] });
      const prev = qc.getQueryData<EntryRow | null>(['daily-counters', date]);
      qc.setQueryData<EntryRow | null>(['daily-counters', date], (old) =>
        old
          ? { ...old, counters: { ...(old.counters ?? {}), ...patch } }
          : { counters: patch },
      );
      return { prev };
    },
    onError: (_e, _patch, ctx) => {
      if (ctx?.prev) qc.setQueryData(['daily-counters', date], ctx.prev);
      toast.error('Could not save widget');
    },
    onSuccess: () => {
      // 🔗 the server mirrors widget changes into linked habit logs
      qc.invalidateQueries({ queryKey: ['habit-logs'] });
      qc.invalidateQueries({ queryKey: ['habit-stats'] });
      qc.invalidateQueries({ queryKey: ['habit-history'] });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['daily-counters', date] }),
  });

  /** Latest counters straight from the cache (clicks can land between renders). */
  const current = (): Counters => qc.getQueryData<EntryRow | null>(['daily-counters', date])?.counters ?? counters;

  /** Merge a patch into today's counters. */
  const patch = (p: Counters) => save.mutate(p);
  /** Add/subtract from one counter (never below 0). */
  const bump = (key: keyof typeof GOALS, delta: number) => {
    const cur = current();
    patch({ [key]: Math.max(0, (cur[key] ?? 0) + delta) });
  };
  /** Click tile/bar i → set the value to that mark (or step back if already there). */
  const setTo = (key: keyof typeof GOALS, value: number) => {
    const cur = current();
    patch({ [key]: (cur[key] ?? 0) === value ? Math.max(0, value - 1) : value });
  };

  const water = counters.water ?? 0;
  const steps = counters.steps ?? 0;
  const study = counters.study ?? 0;
  const meds = counters.meds ?? 0;
  const chores = counters.chores ?? 0;
  const jobs = counters.jobs ?? 0;

  const over = (v: number, goal: number) => (v > goal ? `+${v - goal} over` : '');

  return (
    <div
      className="counter-row"
      style={{ '--cw-cols': cols } as CSSProperties}
      aria-label="Daily widgets"
    >
      {/* 💧 water — a glass that fills as you drink */}
      {show('water') && (
        <motion.section
          className="panel cw-card"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <div className="cw-head">
            <span className="cw-title">💧 Water</span>
            <span className="cw-goal">{water}/{GOALS.water} glasses</span>
          </div>
          <button
            type="button"
            className="cw-glass"
            aria-label={`Add a glass of water (${water} of ${GOALS.water})`}
            onClick={() => bump('water', 1)}
          >
            <svg viewBox="0 0 64 88" role="img" aria-hidden="true">
              <defs>
                <clipPath id="cw-glass-clip">
                  <path d="M13 7 h38 l-5.5 74 h-27 z" />
                </clipPath>
              </defs>
              <g clipPath="url(#cw-glass-clip)">
                <rect x="0" y="0" width="64" height="88" fill="var(--bg-softer)" />
                <rect
                  className="cw-water-fill"
                  x="0"
                  y="0"
                  width="64"
                  height="88"
                  fill="#6fb7e9"
                  style={{ transform: `translateY(${(1 - Math.min(water / GOALS.water, 1)) * 88}px)` }}
                />
                <rect
                  className="cw-water-fill"
                  x="0"
                  y="0"
                  width="64"
                  height="6"
                  fill="#9ed3f5"
                  style={{ transform: `translateY(${(1 - Math.min(water / GOALS.water, 1)) * 88}px)` }}
                />
              </g>
              <path
                d="M13 7 h38 l-5.5 74 h-27 z"
                fill="none"
                stroke="var(--line)"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className="cw-sub">
            {water === 0 ? 'Tap the glass to log one' : water < GOALS.water ? `${GOALS.water - water} to go` : 'Goal reached 🎉'}
            {over(water, GOALS.water) && <span className="cw-over"> · {over(water, GOALS.water)}</span>}
          </div>
          <div className="cw-controls">
            <button type="button" className="cw-btn" aria-label="Remove a glass" onClick={() => bump('water', -1)}>−</button>
            <button type="button" className="cw-btn cw-btn-main" onClick={() => bump('water', 1)}>+1 glass</button>
          </div>
        </motion.section>
      )}

      {/* 🚶 steps — 10 bars, a full path = 10K */}
      {show('steps') && (
        <motion.section
          className="panel cw-card"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05, duration: 0.3 }}
        >
          <div className="cw-head">
            <span className="cw-title">🚶 Steps</span>
            <span className="cw-goal">{steps.toLocaleString()} / 10,000</span>
          </div>
          <div className="cw-steps" role="group" aria-label="Step path — each bar is 1,000 steps">
            {Array.from({ length: 10 }, (_, i) => {
              const mark = (i + 1) * 1000;
              const on = steps >= mark;
              return (
                <button
                  key={mark}
                  type="button"
                  className={`cw-step-bar ${on ? 'on' : ''}`}
                  style={{ height: `${34 + i * 6.6}%` }}
                  aria-label={`${mark.toLocaleString()} steps`}
                  title={`${mark.toLocaleString()} steps`}
                  onClick={() => (i === 9 && steps >= 10_000 ? bump('steps', 1000) : setTo('steps', mark))}
                />
              );
            })}
          </div>
          <div className="cw-sub">
            {steps === 0 ? 'Tap a bar to log 1K' : steps < 10_000 ? `${((steps / 10_000) * 100).toFixed(0)}% of 10K` : `${steps.toLocaleString()} — goal done 🎉`}
            {over(steps, GOALS.steps) && <span className="cw-over"> · {over(steps, GOALS.steps)}</span>}
          </div>
          <div className="cw-controls">
            <button type="button" className="cw-btn" aria-label="Remove 1,000 steps" onClick={() => bump('steps', -1000)}>−1K</button>
            <button type="button" className="cw-btn cw-btn-main" onClick={() => bump('steps', 1000)}>+1K</button>
          </div>
        </motion.section>
      )}

      {/* 📚 study — a ring that fills toward 2h */}
      {show('study') && (
        <motion.section
          className="panel cw-card"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.3 }}
        >
          <div className="cw-head">
            <span className="cw-title">📚 Study</span>
            <span className="cw-goal">goal 2h</span>
          </div>
          <button
            type="button"
            className="cw-ring"
            aria-label={`Add 30 minutes of study (currently ${fmtStudy(study)})`}
            onClick={() => bump('study', 30)}
          >
            <svg viewBox="0 0 86 86" aria-hidden="true">
              <circle cx="43" cy="43" r="34" className="cw-ring-track" />
              <circle
                cx="43"
                cy="43"
                r="34"
                className="cw-ring-fill"
                strokeDasharray={2 * Math.PI * 34}
                strokeDashoffset={2 * Math.PI * 34 * (1 - Math.min(study / GOALS.study, 1))}
              />
            </svg>
            <span className="cw-ring-label">{fmtStudy(study)}</span>
          </button>
          <div className="cw-sub">
            {study === 0 ? 'Tap the ring for +30 min' : study < GOALS.study ? `${fmtStudy(GOALS.study - study)} to goal` : 'Goal reached 🎉'}
            {over(study, GOALS.study) && <span className="cw-over"> · {over(study, GOALS.study)}</span>}
          </div>
          <div className="cw-controls">
            <button type="button" className="cw-btn" aria-label="Remove 30 minutes" onClick={() => bump('study', -30)}>−30m</button>
            <button type="button" className="cw-btn cw-btn-main" onClick={() => bump('study', 30)}>+30 min</button>
          </div>
        </motion.section>
      )}

      {/* 💊 medicines — capsules for each dose */}
      {show('meds') && (
        <motion.section
          className="panel cw-card"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.3 }}
        >
          <div className="cw-head">
            <span className="cw-title">💊 Medicines</span>
            <span className="cw-goal">{meds}/{GOALS.meds} doses</span>
          </div>
          <div className="cw-pills" role="group" aria-label="Doses taken today">
            {Array.from({ length: GOALS.meds }, (_, i) => {
              const on = meds > i;
              return (
                <button
                  key={i}
                  type="button"
                  className={`cw-pill ${on ? 'on' : ''}`}
                  aria-label={`Dose ${i + 1} ${on ? 'taken — tap to undo' : 'not taken — tap to log'}`}
                  aria-pressed={on}
                  onClick={() => setTo('meds', i + 1)}
                />
              );
            })}
            {meds > GOALS.meds && <span className="cw-over">+{meds - GOALS.meds} extra</span>}
          </div>
          <div className="cw-sub">
            {meds === 0 ? 'Tap a capsule when you take one' : meds < GOALS.meds ? `${GOALS.meds - meds} dose${GOALS.meds - meds === 1 ? '' : 's'} left` : 'All done today 💪'}
          </div>
          <div className="cw-controls">
            <button type="button" className="cw-btn" aria-label="Undo a dose" onClick={() => bump('meds', -1)}>−</button>
            <button type="button" className="cw-btn cw-btn-main" onClick={() => bump('meds', 1)}>+1 dose</button>
          </div>
        </motion.section>
      )}

      {/* 🧹 chores — tiles you knock out one by one */}
      {show('chores') && (
        <motion.section
          className="panel cw-card"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.3 }}
        >
          <div className="cw-head">
            <span className="cw-title">🧹 Chores</span>
            <span className="cw-goal">{chores}/{GOALS.chores} done</span>
          </div>
          <div className="cw-tiles" role="group" aria-label="Chores done today">
            {Array.from({ length: GOALS.chores }, (_, i) => {
              const on = chores > i;
              return (
                <button
                  key={i}
                  type="button"
                  className={`cw-tile ${on ? 'on' : ''}`}
                  aria-label={`Chore ${i + 1} ${on ? 'done — tap to undo' : 'tap when done'}`}
                  aria-pressed={on}
                  onClick={() => setTo('chores', i + 1)}
                >
                  {on ? '✓' : i + 1}
                </button>
              );
            })}
            {chores > GOALS.chores && <span className="cw-over">+{chores - GOALS.chores} extra</span>}
          </div>
          <div className="cw-sub">
            {chores === 0 ? 'Tap a tile when a chore is done' : chores < GOALS.chores ? `${GOALS.chores - chores} to go` : 'All chores done ✨'}
          </div>
          <div className="cw-controls">
            <button type="button" className="cw-btn" aria-label="Undo a chore" onClick={() => bump('chores', -1)}>−</button>
            <button type="button" className="cw-btn cw-btn-main" onClick={() => bump('chores', 1)}>+1 chore</button>
          </div>
        </motion.section>
      )}

      {/* 📝 job applications — 10 bars, one per application (same path visual as steps) */}
      {show('jobs') && (
        <motion.section
          className="panel cw-card"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25, duration: 0.3 }}
        >
          <div className="cw-head">
            <span className="cw-title">📝 Jobs</span>
            <span className="cw-goal">{jobs}/{GOALS.jobs} sent</span>
          </div>
          <div className="cw-steps" role="group" aria-label="Job applications — each bar is one application">
            {Array.from({ length: 10 }, (_, i) => {
              const mark = i + 1;
              const on = jobs >= mark;
              return (
                <button
                  key={mark}
                  type="button"
                  className={`cw-step-bar ${on ? 'on' : ''}`}
                  style={{ height: `${34 + i * 6.6}%` }}
                  aria-label={`${mark} application${mark === 1 ? '' : 's'}`}
                  title={`${mark} application${mark === 1 ? '' : 's'}`}
                  onClick={() => (i === 9 && jobs >= GOALS.jobs ? bump('jobs', 1) : setTo('jobs', mark))}
                />
              );
            })}
          </div>
          <div className="cw-sub">
            {jobs === 0 ? 'Tap a bar to log one' : jobs < GOALS.jobs ? `${GOALS.jobs - jobs} to goal` : `${jobs} sent — goal done 🎉`}
            {over(jobs, GOALS.jobs) && <span className="cw-over"> · {over(jobs, GOALS.jobs)}</span>}
          </div>
          <div className="cw-controls">
            <button type="button" className="cw-btn" aria-label="Remove an application" onClick={() => bump('jobs', -1)}>−1</button>
            <button type="button" className="cw-btn cw-btn-main" onClick={() => bump('jobs', 1)}>+1 app</button>
          </div>
        </motion.section>
      )}

      {/* ⚙️ picker — choose which widgets you actually track */}
      <motion.section
        className="panel cw-card cw-gear"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3, duration: 0.3 }}
      >
        <div className="cw-head">
          <span className="cw-title">⚙️ Track</span>
        </div>
        <div className="cw-picker-visual" aria-hidden="true">
          <span>✨</span>
        </div>
        <div className="cw-sub">Pick the widgets you want</div>
        <div className="cw-controls">
          <button
            type="button"
            className="cw-btn cw-btn-main"
            aria-expanded={pickerOpen}
            aria-haspopup="true"
            onClick={() => setPickerOpen((v) => !v)}
          >
            {pickerOpen ? 'Done' : 'Choose widgets'}
          </button>
        </div>
        {pickerOpen && (
          <div className="cw-picker" role="group" aria-label="Choose which widgets to track">
            <div className="cw-picker-title">Show on your dashboard</div>
            {WIDGETS.map((w) => (
              <label className="cw-opt" key={w.id}>
                <input type="checkbox" checked={show(w.id)} onChange={() => toggle(w.id)} />
                <span aria-hidden="true">{w.emoji}</span>
                <span className="cw-opt-name">{w.name}</span>
              </label>
            ))}
          </div>
        )}
      </motion.section>
    </div>
  );
}
