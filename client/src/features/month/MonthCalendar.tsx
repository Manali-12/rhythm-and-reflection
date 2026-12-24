import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import { api } from '../../api/client';
import { parseISODate, toISODate } from '../../api/dates';
import { Icon } from '../../components/Icon';

type TaskStatus = 'PLANNED' | 'PENDING' | 'DONE' | 'DROPPED';
type Task = { id: string; title: string; status: TaskStatus; periodStart: string; isPriority: boolean; sortOrder: number };
type TimeBlock = {
  id: string;
  entryDate: string;
  kind: 'PLANNED' | 'ACTUAL';
  startTime: string;
  endTime: string | null;
  title: string;
  category: 'PRODUCTIVE' | 'NEUTRAL' | 'REST' | 'WASTE';
  notes: string;
};

type Chip = { key: string; emoji: string; label: string };

const BLOCK_EMOJI: Record<TimeBlock['category'], string> = {
  PRODUCTIVE: '🟢',
  REST: '🔵',
  NEUTRAL: '🟡',
  WASTE: '🔴',
};

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_CHIPS = 4;

const pad = (n: number) => `${n}`.padStart(2, '0');
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(parseISODate(`${month}-01`));
const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(parseISODate(iso));

function taskChip(task: Task): string {
  if (task.status === 'DONE') return '✅';
  if (task.status === 'PENDING') return '◐';
  if (task.isPriority) return '📌';
  return '📝';
}

const modalMotion = {
  initial: { opacity: 0, scale: 0.96, y: 12 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, y: 8 },
  transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
};

/* ------------------------------------------------------------- task row */

function DayTaskRow({
  task,
  onPatch,
  onDelete,
}: {
  task: Task;
  onPatch: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  useEffect(() => setTitle(task.title), [task.title]);
  const done = task.status === 'DONE';

  const commit = () => {
    const next = title.trim();
    if (next && next !== task.title) onPatch({ title: next });
    else if (!next) setTitle(task.title);
  };

  return (
    <div className={`day-task-row ${done ? 'done' : ''}`}>
      <button
        type="button"
        className={`todo-check ${done ? 'done' : ''}`}
        aria-label={done ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`}
        aria-pressed={done}
        onClick={() => onPatch({ status: done ? 'PLANNED' : 'DONE' })}
      >
        {done ? '✓' : ''}
      </button>
      <input
        className="todo-title"
        value={title}
        aria-label="Event title"
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      <button
        type="button"
        className={`todo-progress ${task.isPriority ? 'on' : ''}`}
        aria-label={task.isPriority ? `Remove priority from ${task.title}` : `Make ${task.title} the day's priority`}
        aria-pressed={task.isPriority}
        title="Day priority"
        onClick={() => onPatch({ isPriority: !task.isPriority })}
      >
        📌
      </button>
      <button type="button" className="todo-delete" aria-label={`Delete ${task.title}`} onClick={onDelete}>
        ✕
      </button>
    </div>
  );
}

/* ---------------------------------------------------------- month calendar */

export function MonthCalendar({ month }: { month: string }) {
  const qc = useQueryClient();
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const from = `${month}-01`;
  const to = `${month}-${pad(daysInMonth)}`;
  const today = toISODate(new Date());

  const { data: tasks = [] } = useQuery<Task[]>({
    queryKey: ['tasks-range', month],
    queryFn: () => api.get(`/tasks?from=${from}&to=${to}`),
  });
  const { data: blocks = [] } = useQuery<TimeBlock[]>({
    queryKey: ['time-blocks-range', month],
    queryFn: () => api.get(`/time-blocks?from=${from}&to=${to}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['tasks-range'] });
    qc.invalidateQueries({ queryKey: ['day-tasks'] });
    qc.invalidateQueries({ queryKey: ['time-blocks-range'] });
    qc.invalidateQueries({ queryKey: ['time-blocks'] });
  };

  const createTask = useMutation({
    mutationFn: ({ date, title }: { date: string; title: string }) =>
      api.post('/tasks', { title, horizon: 'DAY', periodStart: date }),
    onSuccess: invalidate,
    onError: () => toast.error('Could not add event'),
  });
  const patchTask = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/tasks/${id}`, patch),
    onSuccess: invalidate,
    onError: () => {
      toast.error('Could not update event');
      invalidate();
    },
  });
  const deleteTask = useMutation({
    mutationFn: (id: string) => api.del(`/tasks/${id}`),
    onSuccess: invalidate,
    onError: () => {
      toast.error('Could not delete event');
      invalidate();
    },
  });

  /* ---------- grid (Monday-first, padded with dimmed adjacent months) ---------- */
  const isoFor = (yy: number, mm: number, dd: number) => `${yy}-${pad(mm)}-${pad(dd)}`;
  const cells: { iso: string; day: number; other: boolean }[] = [];
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const offset = (firstDow + 6) % 7;
  const prev = m === 1 ? { y: y - 1, mm: 12 } : { y, mm: m - 1 };
  const prevDays = new Date(Date.UTC(prev.y, prev.mm, 0)).getUTCDate();
  for (let i = offset; i > 0; i--) cells.push({ iso: isoFor(prev.y, prev.mm, prevDays - i + 1), day: prevDays - i + 1, other: true });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ iso: isoFor(y, m, d), day: d, other: false });
  const next = m === 12 ? { y: y + 1, mm: 1 } : { y, mm: m + 1 };
  let trailing = 1;
  while (cells.length % 7 !== 0) cells.push({ iso: isoFor(next.y, next.mm, trailing), day: trailing++, other: true });

  const tasksByDay: Record<string, Task[]> = {};
  for (const t of tasks) (tasksByDay[t.periodStart.slice(0, 10)] ??= []).push(t);
  const blocksByDay: Record<string, TimeBlock[]> = {};
  for (const b of blocks) (blocksByDay[b.entryDate.slice(0, 10)] ??= []).push(b);

  const chipsFor = (iso: string): Chip[] => [
    ...(tasksByDay[iso] ?? []).map((t) => ({ key: `t-${t.id}`, emoji: taskChip(t), label: t.title })),
    ...(blocksByDay[iso] ?? []).map((b) => ({
      key: `b-${b.id}`,
      emoji: BLOCK_EMOJI[b.category],
      label: `${b.title} · ${b.startTime}${b.endTime ? `–${b.endTime}` : ''}`,
    })),
  ];

  /* ---------- day modal ---------- */
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    setDraft('');
  }, [selected]);

  const selectedTasks = selected ? tasksByDay[selected] ?? [] : [];
  const selectedBlocks = selected ? blocksByDay[selected] ?? [] : [];

  const submitDraft = () => {
    const title = draft.trim();
    if (!title || !selected) return;
    createTask.mutate(
      { date: selected, title },
      { onSuccess: () => setDraft('') },
    );
  };

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="calendar" size={15} strokeWidth={2.2} /></span> {monthLabel(month)}</h2>
            <p className="panel-sub">Tap a day to add events or plans — each item shows as an emoji, full text on hover.</p>
          </div>
          <div className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
            {tasks.length} plans · {blocks.length} time blocks
          </div>
        </div>

        <div className="month-cal" role="grid" aria-label={`Calendar for ${monthLabel(month)}`}>
          {DOW.map((d) => (
            <div key={d} className="month-cal-dow" role="columnheader">{d}</div>
          ))}
          {cells.map((cell) => {
            const chips = chipsFor(cell.iso);
            const visible = chips.slice(0, MAX_CHIPS);
            const extra = chips.length - visible.length;
            return (
              <button
                type="button"
                key={cell.iso}
                role="gridcell"
                className={`month-cell ${cell.other ? 'other' : ''} ${cell.iso === today ? 'today' : ''}`}
                aria-label={`Open ${dayLabel(cell.iso)}`}
                onClick={() => setSelected(cell.iso)}
              >
                <span className="month-cell-num">
                  {cell.day}
                  {cell.iso === today && <span className="month-cell-today-dot" aria-hidden="true">•</span>}
                </span>
                <span className="cal-chips">
                  {visible.map((chip) => (
                    <span key={chip.key} className="cal-chip" title={chip.label}>
                      {chip.emoji}
                    </span>
                  ))}
                  {extra > 0 && (
                    <span className="cal-more" title={chips.slice(MAX_CHIPS).map((c) => c.label).join('\n')}>
                      +{extra}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="muted" style={{ fontSize: 11.5, marginTop: 10 }}>
          📌 priority · 📝 plan · ◐ in progress · ✅ done · 🟢🔵🟡🔴 time blocks — hover any emoji for the full text.
        </div>
      </section>

      <AnimatePresence>
        {selected && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSelected(null)}>
            <motion.div className="modal" {...modalMotion} onClick={(e) => e.stopPropagation()}>
              <h2 style={{ marginTop: 0 }}>📅 {dayLabel(selected)}</h2>

              <div className="section-label">Events &amp; plans</div>
              {selectedTasks.length === 0 && selectedBlocks.length === 0 && (
                <div className="empty-note">Nothing planned for this day yet.</div>
              )}
              <div className="milestone-list" style={{ marginBottom: 12 }}>
                {selectedTasks.map((task) => (
                  <DayTaskRow
                    key={task.id}
                    task={task}
                    onPatch={(patch) => patchTask.mutate({ id: task.id, patch })}
                    onDelete={() => deleteTask.mutate(task.id)}
                  />
                ))}
              </div>

              <div className="todo-add" style={{ marginBottom: 14 }}>
                <input
                  type="text"
                  value={draft}
                  aria-label={`New event for ${selected}`}
                  placeholder="Add an event or plan…"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitDraft();
                  }}
                />
                <button className="btn btn-primary btn-small" onClick={submitDraft} disabled={!draft.trim() || createTask.isPending}>
                  + Add
                </button>
              </div>

              {selectedBlocks.length > 0 && (
                <>
                  <div className="section-label">Time blocks</div>
                  <div className="milestone-list" style={{ marginBottom: 12 }}>
                    {selectedBlocks.map((b) => (
                      <div key={b.id} className="day-task-row" style={{ background: 'var(--bg-softer)' }}>
                        <span aria-hidden="true">{BLOCK_EMOJI[b.category]}</span>
                        <span className="todo-title" style={{ cursor: 'default' }}>{b.title}</span>
                        <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                          {b.startTime}{b.endTime ? `–${b.endTime}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <Link className="btn" to={`/day/${selected}`}>Open full day →</Link>
                <button className="btn" onClick={() => setSelected(null)}>Close</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
