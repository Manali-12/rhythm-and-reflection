import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Reorder, motion, useDragControls } from 'motion/react';
import { toast } from 'sonner';
import { TopBar } from '../../components/TopBar';
import { api } from '../../api/client';
import { addDays, formatShortDate, parseISODate, startOfWeek, toISODate } from '../../api/dates';
import { SectionTabs } from '../../components/SectionTabs';
import { RichTextarea } from '../../components/RichTextarea';
import { Icon } from '../../components/Icon';
import { WeekCalendar } from './WeekCalendar';
import { GoalMountain } from './GoalMountain';

const WEEK_TABS = [
  { id: 'calendar', icon: <Icon name="calendar" size={14} strokeWidth={2.2} />, label: 'Calendar' },
  { id: 'plan', icon: <Icon name="target" size={14} strokeWidth={2.2} />, label: 'Plan' },
  { id: 'reflect', icon: <Icon name="pencil" size={14} strokeWidth={2.2} />, label: 'Reflect' },
  { id: 'overview', icon: <Icon name="layers" size={14} strokeWidth={2.2} />, label: 'Overview' },
] as const;
type WeekTab = (typeof WEEK_TABS)[number]['id'];

type DailyEntry = { entryDate: string; memory: string; learned: string; mood: string | null };
type GoalStatus = 'PLANNED' | 'IN_PROGRESS' | 'DONE' | 'DROPPED';
type Goal = { id: string; title: string; status: GoalStatus; periodStart: string; periodEnd: string | null; notes: string; sortOrder: number };
type TaskStatus = 'PLANNED' | 'PENDING' | 'DONE' | 'DROPPED';
type Task = { id: string; title: string; status: TaskStatus; periodStart: string; isPriority: boolean; sortOrder: number };
type WeeklyReview = { weekStart: string; focus: string; wins: string; lessons: string };
type ReviewDraft = { focus: string; wins: string; lessons: string };

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const MONTH_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function useDebounced<T extends (...args: any[]) => void>(fn: T, delay: number) {
  const timer = useRef<number | null>(null);
  return (...args: Parameters<T>) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => fn(...args), delay);
  };
}

/* ------------------------------------------------------- weekly goal row */

function GoalRow({
  goal,
  onToggle,
  onProgress,
  onRename,
  onDelete,
}: {
  goal: Goal;
  onToggle: () => void;
  onProgress: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const controls = useDragControls();
  const [title, setTitle] = useState(goal.title);
  useEffect(() => setTitle(goal.title), [goal.title]);
  const done = goal.status === 'DONE';
  const inProgress = goal.status === 'IN_PROGRESS';

  return (
    <Reorder.Item
      value={goal}
      dragListener={false}
      dragControls={controls}
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px rgba(47,42,36,0.16)', zIndex: 10 }}
      className={`todo-item ${done ? 'done' : ''} ${inProgress ? 'in-progress' : ''}`}
    >
      <span className="todo-handle" title="Drag to reorder" onPointerDown={(e) => controls.start(e)}>
        ⋮⋮
      </span>
      <button
        type="button"
        className={`todo-check ${done ? 'done' : ''}`}
        aria-label={done ? `Mark ${goal.title} as not done` : `Mark ${goal.title} as done`}
        aria-pressed={done}
        onClick={onToggle}
      >
        {done ? '✓' : ''}
      </button>
      <input
        className="todo-title"
        value={title}
        aria-label="Weekly goal"
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => {
          const next = title.trim();
          if (next && next !== goal.title) onRename(next);
          else if (!next) setTitle(goal.title);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      {!done && (
        <button
          type="button"
          className={`todo-progress ${inProgress ? 'on' : ''}`}
          aria-label={inProgress ? `Mark ${goal.title} as not in progress` : `Mark ${goal.title} as in progress`}
          aria-pressed={inProgress}
          onClick={onProgress}
        >
          ◐ In progress
        </button>
      )}
      <button type="button" className="todo-delete" aria-label="Delete goal" onClick={onDelete}>
        ✕
      </button>
    </Reorder.Item>
  );
}

/* --------------------------------------------------- daily priority row */

function PriorityRow({ day, task, onSave }: { day: Date; task?: Task; onSave: (title: string) => void }) {
  const iso = toISODate(day);
  const [title, setTitle] = useState(task?.title ?? '');
  const taskKey = `${task?.id ?? ''}:${task?.title ?? ''}`;
  useEffect(() => {
    setTitle(task?.title ?? '');
  }, [taskKey]);

  const commit = () => {
    const next = title.trim();
    if (next === (task?.title ?? '')) {
      if (next !== title) setTitle(next);
      return;
    }
    onSave(next);
  };

  return (
    <div className={`priority-row ${task ? 'has-priority' : ''}`}>
      <div className="priority-day">
        <span className="priority-dow">{WEEKDAY.format(day)}</span>
        <span className="priority-date">{MONTH_DAY.format(day)}</span>
      </div>
      <input
        className="priority-input"
        value={title}
        placeholder="Top priority for this day…"
        aria-label={`Priority for ${iso}`}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      {task?.status === 'DONE' && <span className="priority-chip done">✓ Done</span>}
      {task?.status === 'PENDING' && <span className="priority-chip doing">◐ In progress</span>}
      <Link className="priority-open" to={`/day/${iso}`} aria-label={`Open day ${iso}`} title="Open this day">
        →
      </Link>
    </div>
  );
}

/* ------------------------------------------------------------ week page */

export function WeekPage() {
  const { start: startParam = 'current' } = useParams();
  const start = startOfWeek(parseISODate(startParam));
  const end = addDays(start, 6);
  const from = toISODate(start);
  const to = toISODate(end);
  const qc = useQueryClient();
  const [tab, setTab] = useState<WeekTab>('calendar');

  /* ---------- shared 7-day reflection (memory + learned) ---------- */
  const { data = [], isError } = useQuery<DailyEntry[]>({
    queryKey: ['daily-entries-range', from, to],
    queryFn: () => api.get(`/daily-entries?from=${from}&to=${to}`),
  });

  const mutation = useMutation({
    mutationFn: (entry: DailyEntry) => api.put(`/daily-entries/${entry.entryDate}`, { memory: entry.memory, learned: entry.learned, mood: entry.mood || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['daily-entries-range'] });
      qc.invalidateQueries({ queryKey: ['daily-entry'] });
    },
  });

  const save = useDebounced((entry: DailyEntry) => mutation.mutate(entry), 700);
  const [edits, setEdits] = useState<Record<string, Partial<DailyEntry>>>({});

  useEffect(() => setEdits({}), [from, to]);

  const entriesByDate: Record<string, DailyEntry> = {};
  for (const e of data) entriesByDate[e.entryDate?.slice(0, 10)] = e;

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const get = (d: Date, key: 'memory' | 'learned') => {
    const iso = toISODate(d);
    return edits[iso]?.[key] ?? entriesByDate[iso]?.[key] ?? '';
  };
  const set = (d: Date, key: 'memory' | 'learned', value: string) => {
    const iso = toISODate(d);
    const base = entriesByDate[iso] || { entryDate: iso, memory: '', learned: '', mood: null };
    const next = { ...base, ...edits[iso], [key]: value } as DailyEntry;
    setEdits((prev) => ({ ...prev, [iso]: { ...prev[iso], [key]: value } }));
    save(next);
  };

  /* ---------- weekly focus + review ---------- */
  const { data: review } = useQuery<WeeklyReview | null>({
    queryKey: ['weekly-review', from],
    queryFn: () => api.get(`/weekly-reviews/${from}`),
  });
  const [reviewDraft, setReviewDraft] = useState<ReviewDraft>({ focus: '', wins: '', lessons: '' });
  const loadedReviewWeek = useRef<string | null>(null);

  useEffect(() => {
    loadedReviewWeek.current = null;
    setReviewDraft({ focus: '', wins: '', lessons: '' });
  }, [from]);

  useEffect(() => {
    if (review === undefined || loadedReviewWeek.current === from) return;
    loadedReviewWeek.current = from;
    setReviewDraft({ focus: review?.focus ?? '', wins: review?.wins ?? '', lessons: review?.lessons ?? '' });
  }, [from, review]);

  const reviewMutation = useMutation({
    mutationFn: (payload: ReviewDraft) => api.put(`/weekly-reviews/${from}`, payload),
    onError: () => toast.error('Could not save weekly review'),
  });
  const saveReview = useDebounced((payload: ReviewDraft) => reviewMutation.mutate(payload), 700);
  const updateReview = (patch: Partial<ReviewDraft>) => {
    const next = { ...reviewDraft, ...patch };
    setReviewDraft(next);
    saveReview(next);
  };

  /* ---------- weekly goals (drag to reorder by priority) ---------- */
  const { data: goalsData } = useQuery<Goal[]>({
    queryKey: ['week-goals', from],
    queryFn: () => api.get(`/goals?horizon=WEEK&periodStart=${from}`),
  });
  const [goals, setGoals] = useState<Goal[]>([]);
  const [newGoal, setNewGoal] = useState('');
  const pendingOrderRef = useRef(false);
  const reorderTimer = useRef<number | null>(null);

  useEffect(() => {
    setGoals([]);
    setNewGoal('');
    pendingOrderRef.current = false;
  }, [from]);

  useEffect(() => {
    if (!pendingOrderRef.current && goalsData) setGoals(goalsData);
  }, [goalsData]);

  const createGoal = useMutation({
    mutationFn: (title: string) =>
      api.post('/goals', { title, horizon: 'WEEK', periodStart: from, periodEnd: to }),
    onSuccess: () => {
      setNewGoal('');
      qc.invalidateQueries({ queryKey: ['week-goals', from] });
    },
    onError: () => toast.error('Could not add goal'),
  });

  const patchGoal = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/goals/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['week-goals', from] }),
    onError: () => toast.error('Could not update goal'),
  });

  const deleteGoal = useMutation({
    mutationFn: (id: string) => api.del(`/goals/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['week-goals', from] }),
    onError: () => toast.error('Could not delete goal'),
  });

  const reorderGoals = useMutation({
    mutationFn: (ids: string[]) => api.patch('/goals/reorder', { ids }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['week-goals', from] }),
    onError: () => toast.error('Could not save goal order'),
  });

  const handleReorder = (next: Goal[]) => {
    setGoals(next);
    pendingOrderRef.current = true;
    if (reorderTimer.current) window.clearTimeout(reorderTimer.current);
    reorderTimer.current = window.setTimeout(async () => {
      try {
        await reorderGoals.mutateAsync(next.map((g) => g.id));
      } finally {
        pendingOrderRef.current = false;
      }
    }, 450);
  };

  const setGoalStatus = (goal: Goal, status: GoalStatus) => {
    setGoals((prev) => prev.map((g) => (g.id === goal.id ? { ...g, status } : g)));
    patchGoal.mutate({ id: goal.id, patch: { status } });
  };

  const toggleGoal = (goal: Goal) => setGoalStatus(goal, goal.status === 'DONE' ? 'PLANNED' : 'DONE');
  const progressGoal = (goal: Goal) => setGoalStatus(goal, goal.status === 'IN_PROGRESS' ? 'PLANNED' : 'IN_PROGRESS');

  const removeGoal = (goal: Goal) => {
    setGoals((prev) => prev.filter((g) => g.id !== goal.id));
    deleteGoal.mutate(goal.id);
  };

  const addGoal = () => {
    const title = newGoal.trim();
    if (!title) return;
    createGoal.mutate(title);
  };

  /* ---------- daily priorities (flow into each day's to-dos) ---------- */
  const [showPriorities, setShowPriorities] = useState(false);

  useEffect(() => {
    if (!showPriorities) return;
    const id = window.setTimeout(() => {
      document.getElementById('daily-priorities')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
    return () => window.clearTimeout(id);
  }, [showPriorities]);

  const { data: priorities = [] } = useQuery<Task[]>({
    queryKey: ['week-priorities', from, to],
    queryFn: () => api.get(`/tasks/priorities?from=${from}&to=${to}`),
  });
  const priorityByDate: Record<string, Task> = {};
  for (const t of priorities) {
    const key = t.periodStart.slice(0, 10);
    if (!priorityByDate[key]) priorityByDate[key] = t;
  }

  const setPriority = useMutation({
    mutationFn: ({ date, title }: { date: string; title: string }) => api.put('/tasks/priority', { date, title }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['week-priorities'] });
      qc.invalidateQueries({ queryKey: ['day-tasks'] });
    },
    onError: () => toast.error('Could not save priority'),
  });

  const goalsDone = goals.filter((g) => g.status === 'DONE').length;

  return (
    <>
      <TopBar title={`Week · ${from}`} />
      <div className="content">
        <div className="page-header">
          <div>
            <div className="page-kicker page-kicker-plans">
              <Icon name="calendar" size={13} strokeWidth={2.2} /> Week horizon
            </div>
            <h1 className="page-title">Week of {formatShortDate(start)}</h1>
            <p className="page-subtitle">Set the week’s goals and each day’s top priority, then reflect on how it went.</p>
          </div>
          <div className="page-nav">
            <Link className="btn" to={`/week/${toISODate(addDays(start, -7))}`}>← Previous</Link>
            <Link className="btn" to={`/week/${toISODate(startOfWeek(new Date()))}`}>🗓️ Current</Link>
            <Link className="btn" to={`/week/${toISODate(addDays(start, 7))}`}>Next →</Link>
          </div>
        </div>

        {isError && <div className="panel" style={{ marginBottom: 16 }}><div className="muted">Could not load daily entries. Is the API running?</div></div>}

        <SectionTabs tabs={WEEK_TABS} active={tab} onChange={setTab} ariaLabel="Week sections" />

        {tab === 'calendar' && <WeekCalendar weekStart={from} priorityByDate={priorityByDate} />}

        {tab === 'plan' && (
          <>
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title"><span className="icon-chip icon-chip-plans"><Icon name="target" size={15} strokeWidth={2.2} /></span> Plan</h2>
                <p className="panel-sub">Weekly focus &amp; goals — drag the handle to reorder by priority.</p>
              </div>
              <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{goalsDone}/{goals.length} done</span>
            </div>

            <div className="field">
              <label>Weekly focus</label>
              <RichTextarea
                singleLine
                value={reviewDraft.focus}
                onChange={(v) => updateReview({ focus: v })}
                placeholder="What is this week about?"
                ariaLabel="Weekly focus"
              />
            </div>

            {/* goals as a climb — the scene reads the same list as the rows below */}
            <GoalMountain goals={goals} />

            <div className="section-label">Goals</div>
            <div className="todo-add">
              <input
                type="text"
                value={newGoal}
                aria-label="New weekly goal"
                onChange={(e) => setNewGoal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addGoal();
                }}
                placeholder="Add a weekly goal…"
              />
              <button className="btn btn-primary btn-small" onClick={addGoal} disabled={!newGoal.trim() || createGoal.isPending}>
                + Add
              </button>
            </div>

            {goals.length === 0 ? (
              <div className="empty-note">🎯 No goals yet. Add what you want this week to be about.</div>
            ) : (
              <Reorder.Group axis="y" values={goals} onReorder={handleReorder} className="todo-list">
                {goals.map((goal) => (
                  <GoalRow
                    key={goal.id}
                    goal={goal}
                    onToggle={() => toggleGoal(goal)}
                    onProgress={() => progressGoal(goal)}
                    onRename={(title) => patchGoal.mutate({ id: goal.id, patch: { title } })}
                    onDelete={() => removeGoal(goal)}
                  />
                ))}
              </Reorder.Group>
            )}

            <button
              type="button"
              className={`btn priorities-toggle ${showPriorities ? 'open' : ''}`}
              aria-expanded={showPriorities}
              aria-controls="daily-priorities"
              onClick={() => setShowPriorities((v) => !v)}
            >
              📌 {showPriorities ? 'Hide daily priorities' : 'Set daily priorities'}
              <span className="priorities-chevron" aria-hidden="true">{showPriorities ? '▲' : '▼'}</span>
            </button>
          </section>
          </>
        )}

        {tab === 'reflect' && (
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title"><span className="emoji"><Icon name="pencil" size={15} strokeWidth={2.2} /></span> Reflect</h2>
                <p className="panel-sub">Weekly review — saved automatically.</p>
              </div>
            </div>
            <div className="field">
              <label>🏆 Wins &amp; highlights</label>
              <RichTextarea
                value={reviewDraft.wins}
                onChange={(v) => updateReview({ wins: v })}
                placeholder="What went well?"
                ariaLabel="Wins and highlights"
              />
            </div>
            <div className="field">
              <label>💡 Lessons</label>
              <RichTextarea
                className="small"
                value={reviewDraft.lessons}
                onChange={(v) => updateReview({ lessons: v })}
                placeholder="What did this week teach you?"
                ariaLabel="Lessons"
              />
            </div>
          </section>
        )}

        {tab === 'plan' && showPriorities && (
          <motion.section
            id="daily-priorities"
            className="panel priorities-panel"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="panel-header">
              <div>
                <h2 className="panel-title"><span className="emoji"><Icon name="flag" size={15} strokeWidth={2.2} /></span> Daily priorities</h2>
                <p className="panel-sub">One priority for each day. It lands at the top of that day’s to-dos automatically.</p>
              </div>
              <button
                type="button"
                className="todo-delete"
                aria-label="Close daily priorities"
                onClick={() => setShowPriorities(false)}
              >
                ✕
              </button>
            </div>
            <div className="priority-list">
              {days.map((d) => {
                const iso = toISODate(d);
                return (
                  <PriorityRow
                    key={iso}
                    day={d}
                    task={priorityByDate[iso]}
                    onSave={(title) => setPriority.mutate({ date: iso, title })}
                  />
                );
              })}
            </div>
          </motion.section>
        )}

        {tab === 'overview' && (
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title"><span className="emoji"><Icon name="calendar" size={15} strokeWidth={2.2} /></span> 7-day overview</h2>
            <span className="muted" style={{ fontSize: 12 }}>Memory + learned are linked to Day</span>
          </div>
          <div className="week-rows">
            {days.map((d) => (
              <div className="week-row" key={toISODate(d)}>
                <div className="week-day">
                  <div className="week-day-name">{formatShortDate(d)}</div>
                  <div className="week-day-date">{toISODate(d)}</div>
                  <Link className="week-day-link" to={`/day/${toISODate(d)}`}>Open day →</Link>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>🌤️ Memory to keep</label>
                  <RichTextarea className="small" value={get(d, 'memory')} onChange={(v) => set(d, 'memory', v)} placeholder="What happened?" ariaLabel="Memory to keep" />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>💡 What I learned</label>
                  <RichTextarea className="small" value={get(d, 'learned')} onChange={(v) => set(d, 'learned', v)} placeholder="Lesson learned…" ariaLabel="What I learned" />
                </div>
              </div>
            ))}
          </div>
        </section>
        )}
      </div>
    </>
  );
}
