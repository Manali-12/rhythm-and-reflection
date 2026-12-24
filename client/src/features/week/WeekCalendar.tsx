import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import { api } from '../../api/client';
import { addDays, parseISODate, toISODate } from '../../api/dates';
import { Icon } from '../../components/Icon';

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
type PriorityTask = { id: string; title: string; isPriority: boolean };

const HOUR_H = 44;
const DAY_MIN = 24 * 60;

const pad = (n: number) => `${n}`.padStart(2, '0');
const parseTime = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
const fmtTime = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

const DOW_SHORT = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const MON_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

const KIND_OPTIONS = [
  { id: 'PLANNED', label: '🗓️ Planned' },
  { id: 'ACTUAL', label: '✅ Actual' },
] as const;

const CATEGORY_OPTIONS = [
  { id: 'PRODUCTIVE', label: '🟢 Productive' },
  { id: 'NEUTRAL', label: '🟡 Neutral' },
  { id: 'REST', label: '🔵 Rest' },
  { id: 'WASTE', label: '🔴 Wasted' },
] as const;

const selectStyle = { padding: 7, borderRadius: 9, border: 0, background: 'var(--bg-softer)', fontSize: 13 };

/* ---------------------------------------------------------- event modal */

function EventModal({
  block,
  date,
  hour,
  onSave,
  onDelete,
  onClose,
}: {
  block?: TimeBlock;
  date: string;
  hour?: number;
  onSave: (payload: Record<string, unknown>) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(block?.title ?? '');
  const [kind, setKind] = useState<string>(block?.kind ?? 'PLANNED');
  const [category, setCategory] = useState<string>(block?.category ?? 'PRODUCTIVE');
  const [startTime, setStartTime] = useState(block?.startTime ?? `${pad(hour ?? 0)}:00`);
  const [endTime, setEndTime] = useState(block?.endTime ?? (hour != null && hour < 23 ? `${pad(hour + 1)}:00` : ''));

  const save = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const payload: Record<string, unknown> = block
      ? { title: trimmed, kind, category, startTime, endTime: endTime || null }
      : { date, kind, title: trimmed, startTime, endTime: endTime || undefined, category };
    onSave(payload);
  };

  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="modal"
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 style={{ marginTop: 0 }}>{block ? '✏️ Edit event' : `➕ New event · ${MON_DAY.format(parseISODate(date))}`}</h2>
        <div className="field">
          <label>Title</label>
          <input
            type="text"
            value={title}
            autoFocus
            placeholder="What is happening?"
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
            }}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="field">
            <label>Start</label>
            <input type="time" step={60} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </div>
          <div className="field">
            <label>End (optional)</label>
            <input type="time" step={60} value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </div>
          <div className="field">
            <label>Kind</label>
            <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: '100%', ...selectStyle }}>
              {KIND_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: '100%', ...selectStyle }}>
              {CATEGORY_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {block && onDelete && (
              <button className="btn" onClick={onDelete} style={{ color: '#b0525f' }}>
                🗑 Delete
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={!title.trim()}>
              {block ? 'Save' : 'Add event'}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* -------------------------------------------------------- week calendar */

export function WeekCalendar({
  weekStart,
  priorityByDate,
}: {
  weekStart: string;
  priorityByDate: Record<string, PriorityTask>;
}) {
  const qc = useQueryClient();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(parseISODate(weekStart), i)), [weekStart]);
  const to = toISODate(days[6]);
  const today = toISODate(new Date());

  const { data: blocks = [] } = useQuery<TimeBlock[]>({
    queryKey: ['time-blocks-range', weekStart],
    queryFn: () => api.get(`/time-blocks?from=${weekStart}&to=${to}`),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['time-blocks-range'] });
    qc.invalidateQueries({ queryKey: ['time-blocks'] });
  };
  const createBlock = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post('/time-blocks', payload),
    onSuccess: invalidate,
    onError: () => toast.error('Could not add event'),
  });
  const patchBlock = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/time-blocks/${id}`, patch),
    onSuccess: invalidate,
    onError: () => {
      toast.error('Could not update event');
      invalidate();
    },
  });
  const deleteBlock = useMutation({
    mutationFn: (id: string) => api.del(`/time-blocks/${id}`),
    onSuccess: invalidate,
    onError: () => {
      toast.error('Could not delete event');
      invalidate();
    },
  });

  const [dragId, setDragId] = useState<string | null>(null);
  const [overCell, setOverCell] = useState<string | null>(null);
  const [editing, setEditing] = useState<TimeBlock | null>(null);
  const [creating, setCreating] = useState<{ date: string; hour: number } | null>(null);

  const handleDrop = (iso: string, hour: number) => {
    const id = dragId;
    setDragId(null);
    setOverCell(null);
    if (!id) return;
    const block = blocks.find((b) => b.id === id);
    if (!block) return;
    const oldStart = parseTime(block.startTime);
    const newStart = hour * 60;
    if (iso === block.entryDate.slice(0, 10) && newStart === oldStart) return;

    const patch: Record<string, unknown> = { date: iso, startTime: fmtTime(newStart) };
    if (block.endTime) {
      const oldEnd = parseTime(block.endTime);
      const duration = oldEnd > oldStart ? oldEnd - oldStart : DAY_MIN - oldStart;
      patch.endTime = fmtTime(Math.max(Math.min(newStart + duration, DAY_MIN - 1), newStart + 1));
    }
    patchBlock.mutate({ id, patch });
  };

  const layout = (b: TimeBlock) => {
    const s = Math.min(parseTime(b.startTime), DAY_MIN - 1);
    const rawEnd = b.endTime ? parseTime(b.endTime) : s + 60;
    const end = rawEnd > s ? Math.min(rawEnd, DAY_MIN) : DAY_MIN;
    return { top: (s / 60) * HOUR_H, height: Math.max(((end - s) / 60) * HOUR_H, 22) };
  };

  const blocksByDay: Record<string, TimeBlock[]> = {};
  for (const b of blocks) (blocksByDay[b.entryDate.slice(0, 10)] ??= []).push(b);

  return (
    <>
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title"><span className="emoji"><Icon name="calendar" size={15} strokeWidth={2.2} /></span> Week calendar</h2>
            <p className="panel-sub">Drag an event to another time or day to reschedule · click one to expand · click any hour to add.</p>
          </div>
          <div className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{blocks.length} events</div>
        </div>

        {blocks.length === 0 && (
          <div className="empty-note">🗓️ No events this week yet — click any hour cell to add one. 📌 daily priorities appear in each day’s header.</div>
        )}

        <div className="week-cal-scroll">
          <div className="week-cal-inner">
            <div className="week-cal-head">
              <div className="week-cal-corner" aria-hidden="true" />
              {days.map((d) => {
                const iso = toISODate(d);
                const priority = priorityByDate[iso];
                return (
                  <Link
                    key={iso}
                    to={`/day/${iso}`}
                    className={`week-cal-dayhead ${iso === today ? 'today' : ''}`}
                    title={priority ? `📌 ${priority.title} — open this day` : `Open ${iso}`}
                  >
                    <div className="week-cal-dow">{DOW_SHORT.format(d)}</div>
                    <div className="week-cal-date">{MON_DAY.format(d)}</div>
                    {priority && <div className="week-cal-priority">📌 {priority.title}</div>}
                  </Link>
                );
              })}
            </div>

            <div className="week-cal-body">
              <div className="week-cal-gutter" aria-hidden="true">
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="week-cal-hour-label">{pad(h)}:00</div>
                ))}
              </div>

              {days.map((d) => {
                const iso = toISODate(d);
                return (
                  <div key={iso} className="week-cal-day">
                    {Array.from({ length: 24 }, (_, h) => (
                      <div
                        key={h}
                        className={`week-cal-hour ${overCell === `${iso}:${h}` ? 'over' : ''}`}
                        role="button"
                        tabIndex={-1}
                        aria-label={`Add event on ${iso} at ${pad(h)}:00`}
                        title={`Add an event at ${pad(h)}:00`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          setOverCell(`${iso}:${h}`);
                        }}
                        onDragLeave={() => setOverCell((c) => (c === `${iso}:${h}` ? null : c))}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDrop(iso, h);
                        }}
                        onClick={() => setCreating({ date: iso, hour: h })}
                      />
                    ))}
                    {(blocksByDay[iso] ?? []).map((b) => {
                      const { top, height } = layout(b);
                      return (
                        <div
                          key={b.id}
                          className={`cal-event cat-${b.category} ${b.kind === 'PLANNED' ? 'kind-planned' : ''} ${dragId === b.id ? 'dragging' : ''}`}
                          style={{ top, height }}
                          draggable
                          title={`${b.title} · ${b.startTime}${b.endTime ? `–${b.endTime}` : ''} — drag to reschedule, click to edit`}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', b.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDragId(b.id);
                          }}
                          onDragEnd={() => {
                            setDragId(null);
                            setOverCell(null);
                          }}
                          onClick={() => setEditing(b)}
                        >
                          <span className="cal-event-time">{b.startTime}</span>
                          <span className="cal-event-title">{b.title}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="muted" style={{ fontSize: 11.5, marginTop: 10 }}>
          🟢 productive · 🔵 rest · 🟡 neutral · 🔴 wasted — dashed outline = planned, solid = actual.
        </div>
      </section>

      <AnimatePresence>
        {editing && (
          <EventModal
            key="edit"
            block={editing}
            date={editing.entryDate.slice(0, 10)}
            onSave={(payload) => {
              patchBlock.mutate(
                { id: editing.id, patch: payload },
                { onSuccess: () => setEditing(null) },
              );
            }}
            onDelete={() =>
              deleteBlock.mutate(editing.id, {
                onSuccess: () => setEditing(null),
              })
            }
            onClose={() => setEditing(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {creating && (
          <EventModal
            key="create"
            date={creating.date}
            hour={creating.hour}
            onSave={(payload) => {
              createBlock.mutate(payload, {
                onSuccess: () => setCreating(null),
              });
            }}
            onClose={() => setCreating(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
