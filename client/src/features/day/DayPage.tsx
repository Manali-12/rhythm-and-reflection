import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Reorder, motion, useDragControls } from 'motion/react';
import { toast } from 'sonner';
import { TopBar, type SaveState } from '../../components/TopBar';
import { Icon } from '../../components/Icon';
import { RichTextarea } from '../../components/RichTextarea';
import { SectionTabs } from '../../components/SectionTabs';
import { EmojiPicker } from '../../components/EmojiPicker';
import { API_ORIGIN, api } from '../../api/client';
import { addDays, formatHumanDate, parseISODate, toISODate } from '../../api/dates';
import { MOODS } from '../../lib/moods';
import { compressPhoto } from '../../lib/image';

/* ------------------------------------------------------------------ types */

type DailyEntry = {
  memory: string;
  learned: string;
  mood: string;
  moodNote: string;
  highlights: string[];
  photo?: string | null;
  photoCaption?: string | null;
  photoEmoji?: string | null;
  photoFeeling?: string | null;
};

type TaskStatus = 'PLANNED' | 'PENDING' | 'DONE' | 'DROPPED';
type Task = { id: string; title: string; status: TaskStatus; periodStart: string; dueDate: string | null; notes: string; isPriority: boolean; sortOrder: number };
type TaskDay = { date: string; tasks: Task[]; carryOver: Task[] };
type TimeBlockKind = 'PLANNED' | 'ACTUAL';
type TimeBlockCategory = 'PRODUCTIVE' | 'REST' | 'NEUTRAL' | 'WASTE';
type TimeBlock = { id: string; kind: TimeBlockKind; startTime: string; endTime: string | null; title: string; category: TimeBlockCategory; notes: string };
type Habit = { id: string; name: string; type: 'CHECKBOX' | 'NUMERIC'; targetValue: number | null; unit: string | null; color: string | null; isActive: boolean };
type HabitLog = { id: string; habitId: string; logDate: string; valueNumeric: number | null; isDone: boolean };

const CATEGORIES: { value: TimeBlockCategory; label: string; emoji: string }[] = [
  { value: 'PRODUCTIVE', label: 'Productive', emoji: '🟢' },
  { value: 'REST', label: 'Rest', emoji: '🔵' },
  { value: 'NEUTRAL', label: 'Neutral', emoji: '🟡' },
  { value: 'WASTE', label: 'Wasted', emoji: '🔴' },
];

const DAY_PARTS = [
  { emoji: '🌙', label: 'Night', range: '00:00 – 06:00', from: 0, to: 6 },
  { emoji: '🌅', label: 'Morning', range: '06:00 – 12:00', from: 6, to: 12 },
  { emoji: '☀️', label: 'Afternoon', range: '12:00 – 18:00', from: 12, to: 18 },
  { emoji: '🌆', label: 'Evening', range: '18:00 – 24:00', from: 18, to: 24 },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

function useDebounced<T extends (...args: any[]) => void>(fn: T, delay: number) {
  const [timer, setTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  return (...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    setTimer(setTimeout(() => fn(...args), delay));
  };
}

/* ------------------------------------------------------- todo list row */

function TaskRow({
  task,
  onToggle,
  onProgress,
  onRename,
  onDelete,
}: {
  task: Task;
  onToggle: () => void;
  onProgress: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const controls = useDragControls();
  const [title, setTitle] = useState(task.title);
  useEffect(() => setTitle(task.title), [task.title]);
  const done = task.status === 'DONE';
  const inProgress = task.status === 'PENDING';

  return (
    <Reorder.Item
      value={task}
      dragListener={false}
      dragControls={controls}
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px rgba(47,42,36,0.16)', zIndex: 10 }}
      className={`todo-item ${done ? 'done' : ''} ${inProgress ? 'in-progress' : ''}`}
    >
      <span
        className="todo-handle"
        title="Drag to reorder"
        onPointerDown={(e) => controls.start(e)}
      >
        ⋮⋮
      </span>
      <button
        type="button"
        className={`todo-check ${done ? 'done' : ''}`}
        aria-label={done ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`}
        aria-pressed={done}
        onClick={onToggle}
      >
        {done ? '✓' : ''}
      </button>
      {task.isPriority && (
        <span className="todo-pin" title="Priority from your week plan" aria-label="Priority from your week plan">📌</span>
      )}
      <input
        className="todo-title"
        aria-label="To-do title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => {
          const next = title.trim();
          if (next && next !== task.title) onRename(next);
          else if (!next) setTitle(task.title);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      {!done && (
        <button
          type="button"
          className={`todo-progress ${inProgress ? 'on' : ''}`}
          aria-label={inProgress ? `Mark ${task.title} as not in progress` : `Mark ${task.title} as in progress`}
          aria-pressed={inProgress}
          onClick={onProgress}
        >
          ◐ In progress
        </button>
      )}
      <button type="button" className="todo-delete" aria-label="Delete task" onClick={onDelete}>
        ✕
      </button>
    </Reorder.Item>
  );
}

/* ---------------------------------------------------- one hour of the day */

type HabitPatch = { valueNumeric?: number | null; isDone?: boolean };

function HourRow({
  hour,
  kind,
  block,
  onSave,
  onDelete,
  onCategory,
  onMove,
  dropTarget,
  onDragOverRow,
  onDragLeaveRow,
  onDropBlock,
  onHourNudge,
}: {
  hour: number;
  kind: TimeBlockKind;
  block?: TimeBlock;
  onSave: (title: string, category: TimeBlockCategory) => void;
  onDelete: () => void;
  onCategory: (category: TimeBlockCategory) => void;
  onMove: () => void;
  /** This row is the current drop target while a stamp is being dragged. */
  dropTarget?: boolean;
  onDragOverRow?: () => void;
  onDragLeaveRow?: () => void;
  onDropBlock?: (blockId: string) => void;
  /** Keyboard alternative to dragging: move the stamp to another hour. */
  onHourNudge?: (blockId: string, hour: number) => void;
}) {
  const [title, setTitle] = useState(block?.title ?? '');
  const [category, setCategory] = useState<TimeBlockCategory>(block?.category ?? 'PRODUCTIVE');
  const blockId = block?.id;

  // Reset local fields when the block appears, disappears (moved) or is swapped.
  useEffect(() => {
    setTitle(block?.title ?? '');
    if (block?.category) setCategory(block.category);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockId]);

  const label = `${pad2(hour)}:00`;

  const commit = () => {
    const next = title.trim();
    if (!next) {
      if (block) onDelete();
      return;
    }
    if (next !== title) setTitle(next);
    if (!block) onSave(next, category);
    else if (next !== block.title) onSave(next, category);
  };

  const pickCategory = (next: TimeBlockCategory) => {
    setCategory(next);
    if (block) onCategory(next);
  };

  return (
    <motion.div
      layout="position"
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className={`hour-row ${block ? `filled cat-${category}` : 'empty'} ${dropTarget ? 'drop-target' : ''}`}
      onDragOver={(e) => {
        if (!onDropBlock) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragOverRow?.();
      }}
      onDragLeave={(e) => {
        // ignore child-to-child moves inside the row (keeps the highlight steady)
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        onDragLeaveRow?.();
      }}
      onDrop={(e) => {
        if (!onDropBlock) return;
        e.preventDefault();
        const id = e.dataTransfer.getData('text/plain');
        onDragLeaveRow?.();
        if (id) onDropBlock(id);
      }}
    >
      {block ? (
        <button
          type="button"
          className="hour-grip"
          data-block-id={block.id}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', block.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          title="Drag to another hour — or focus and press ↑ / ↓"
          aria-label={`Reschedule ${label}. Drag to another hour, or press the up and down arrow keys.`}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
            e.preventDefault();
            onHourNudge?.(block.id, hour + (e.key === 'ArrowUp' ? -1 : 1));
          }}
        >
          <Icon name="grip" size={13} strokeWidth={2} />
        </button>
      ) : (
        <span className="hour-grip-ghost" aria-hidden="true" />
      )}
      <span className="hour-time">{label}</span>
      <input
        className="hour-input"
        value={title}
        aria-label={`${label} ${kind === 'PLANNED' ? 'plan' : 'what I did'}`}
        placeholder={kind === 'PLANNED' ? 'Plan this hour…' : 'What did you do?'}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      <div className="cat-dots" role="group" aria-label={`${label} colour`}>
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            className={`cat-dot dot-${c.value} ${category === c.value ? 'on' : ''}`}
            title={c.label}
            aria-label={`${label} ${c.label}`}
            aria-pressed={block ? category === c.value : undefined}
            onClick={() => pickCategory(c.value)}
          />
        ))}
      </div>
      {block && kind === 'PLANNED' && (
        <button
          type="button"
          className="hour-move"
          title="Did it — move to what I actually did"
          aria-label={`Move ${label} to what I actually did`}
          onClick={onMove}
        >
          ✓
        </button>
      )}
      {block && kind === 'ACTUAL' && (
        <button
          type="button"
          className="hour-move back"
          title="Move back to planning"
          aria-label={`Move ${label} back to planning`}
          onClick={onMove}
        >
          ↩
        </button>
      )}
      {block ? (
        <button
          type="button"
          className="hour-remove"
          aria-label={`Clear ${label}`}
          onClick={() => {
            setTitle('');
            onDelete();
          }}
        >
          ✕
        </button>
      ) : (
        <span className="hour-remove-ghost" aria-hidden="true" />
      )}
    </motion.div>
  );
}

/* ---------------------------------------------------- habit check-in row */

function HabitDayRow({ habit, log, onSave }: { habit: Habit; log?: HabitLog; onSave: (patch: HabitPatch) => void }) {
  const numeric = habit.type === 'NUMERIC';
  const target = habit.targetValue ?? 0;
  const [draft, setDraft] = useState(log?.valueNumeric != null ? String(log.valueNumeric) : '');

  useEffect(() => {
    setDraft(log?.valueNumeric != null ? String(log.valueNumeric) : '');
  }, [log?.valueNumeric]);

  const done = Boolean(log?.isDone);

  const commit = () => {
    if (draft === '') {
      // Untouched empty field: don't create a stray log. Clearing a logged value unsets it.
      if (log?.valueNumeric != null) onSave({ valueNumeric: null });
      return;
    }
    const value = Number(draft);
    if (Number.isNaN(value)) return;
    if (value === log?.valueNumeric) return;
    // Hitting the target ticks the habit; a lower number never unticks a habit you chose to check.
    onSave({ valueNumeric: value, ...(value >= target ? { isDone: true } : {}) });
  };

  return (
    <div className={`habit-day-row ${done ? 'done' : ''}`}>
      <button
        type="button"
        className={`todo-check ${done ? 'done' : ''}`}
        aria-label={done ? `Mark ${habit.name} as not done` : `Mark ${habit.name} as done`}
        aria-pressed={done}
        onClick={() => onSave({ isDone: !done })}
      >
        {done ? '✓' : ''}
      </button>
      <div className="habit-day-info">
        <div className="habit-day-name">{habit.name}</div>
        <div className="habit-day-target">
          {numeric
            ? `Target: ${target} ${habit.unit || ''}${log?.valueNumeric != null ? ` · logged ${log.valueNumeric}` : ''}`
            : 'Daily habit'}
        </div>
      </div>
      {numeric && (
        <input
          className="habit-num"
          type="number"
          min={0}
          value={draft}
          placeholder={`${target}`}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          aria-label={`${habit.name} value (optional)`}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------ day page */

export function DayPage() {
  const { date: dateParam = 'today' } = useParams();
  const date = toISODate(parseISODate(dateParam));
  const qc = useQueryClient();

  /* page-level sections behind tabs (same pattern as Year/Month/Week) */
  // Page sections open on the first tab every time (no tab memory).
  const [dayTab, setDayTab] = useState<'today' | 'timeline' | 'reflect'>('today');

  /* ---------- daily reflection ---------- */
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [draft, setDraft] = useState<DailyEntry>({ memory: '', learned: '', mood: '', moodNote: '', highlights: [] });

  const { data: entry, isLoading, isError: entryError } = useQuery<DailyEntry | null>({
    queryKey: ['daily-entry', date],
    queryFn: () => api.get(`/daily-entries/${date}`),
  });

  useEffect(() => {
    if (entry)
      setDraft({
        memory: entry.memory || '',
        learned: entry.learned || '',
        mood: entry.mood || '',
        moodNote: entry.moodNote || '',
        highlights: entry.highlights || [],
      });
    else setDraft({ memory: '', learned: '', mood: '', moodNote: '', highlights: [] });
  }, [entry]);

  const entryMutation = useMutation({
    mutationFn: (value: DailyEntry) => api.put(`/daily-entries/${date}`, value),
    onMutate: () => setSaveState('saving'),
    onSuccess: () => {
      setSaveState('saved');
      qc.invalidateQueries({ queryKey: ['daily-entry', date] });
      qc.invalidateQueries({ queryKey: ['daily-entries-range'] });
    },
    onError: () => setSaveState('error'),
  });
  /* ---------- 📸 photo of the day (separate from the text draft: the image is big) ---------- */
  const [photoDraft, setPhotoDraft] = useState({ photo: '', photoCaption: '', photoEmoji: '', photoFeeling: '' });
  useEffect(() => {
    setPhotoDraft(
      entry
        ? {
            photo: entry.photo || '',
            photoCaption: entry.photoCaption || '',
            photoEmoji: entry.photoEmoji || '',
            photoFeeling: entry.photoFeeling || '',
          }
        : { photo: '', photoCaption: '', photoEmoji: '', photoFeeling: '' },
    );
  }, [entry]);

  // Only the photo fields are patched — the text draft rides along unchanged
  // (undefined fields are ignored server-side, so nothing else is touched).
  const photoMutation = useMutation({
    mutationFn: (patch: Partial<DailyEntry>) => api.put(`/daily-entries/${date}`, { ...draft, ...patch }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['daily-entry', date] });
      qc.invalidateQueries({ queryKey: ['daily-entries-range'] });
    },
    onError: () => toast.error('Could not save your photo'),
  });
  // Accumulate rapid edits across fields (emoji → caption → feeling within the
  // debounce window) so a later field's timer never drops an earlier field's value.
  const photoTextPatch = useRef<Partial<DailyEntry>>({});
  const savePhotoTextImmediate = useDebounced(() => {
    const patch = photoTextPatch.current;
    photoTextPatch.current = {};
    if (Object.keys(patch).length > 0) photoMutation.mutate(patch);
  }, 700);
  const savePhotoText = (patch: Partial<DailyEntry>) => {
    photoTextPatch.current = { ...photoTextPatch.current, ...patch };
    savePhotoTextImmediate();
  };

  const onPickPhoto = async (file: File) => {
    try {
      const dataUrl = await compressPhoto(file);
      setPhotoDraft((p) => ({ ...p, photo: dataUrl }));
      photoMutation.mutate({ photo: dataUrl });
      toast.success('Photo of the day saved 📸');
    } catch {
      toast.error('Could not read that image');
    }
  };

  const removePhoto = () => {
    setPhotoDraft((p) => ({ ...p, photo: '' }));
    photoMutation.mutate({ photo: null });
    toast.success('Photo removed');
  };

  const saveEntry = useDebounced((value: DailyEntry) => entryMutation.mutate(value), 700);
  const updateEntry = (patch: Partial<DailyEntry>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    saveEntry(next);
  };

  /* ---------- tasks / priorities ---------- */
  const { data: taskDay, isError: tasksError } = useQuery<TaskDay>({
    queryKey: ['day-tasks', date],
    queryFn: () => api.get(`/tasks/day/${date}`),
  });
  const [items, setItems] = useState<Task[]>([]);
  const pendingOrderRef = useRef(false);
  const reorderTimer = useRef<number | null>(null);
  const [newTask, setNewTask] = useState('');

  useEffect(() => {
    if (!pendingOrderRef.current && taskDay) setItems(taskDay.tasks);
  }, [taskDay]);

  const createTask = useMutation({
    mutationFn: (title: string) => api.post('/tasks', { title, horizon: 'DAY', periodStart: date }),
    onSuccess: () => {
      setNewTask('');
      qc.invalidateQueries({ queryKey: ['day-tasks', date] });
    },
    onError: () => toast.error('Could not add task'),
  });

  const patchTask = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/tasks/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['day-tasks', date] }),
    onError: () => toast.error('Could not update task'),
  });

  const deleteTask = useMutation({
    mutationFn: (id: string) => api.del(`/tasks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['day-tasks', date] }),
  });

  const reorderMutation = useMutation({
    mutationFn: (ids: string[]) => api.patch('/tasks/reorder', { ids }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['day-tasks', date] }),
  });

  const handleReorder = (next: Task[]) => {
    setItems(next);
    pendingOrderRef.current = true;
    if (reorderTimer.current) window.clearTimeout(reorderTimer.current);
    reorderTimer.current = window.setTimeout(async () => {
      try {
        await reorderMutation.mutateAsync(next.map((t) => t.id));
      } finally {
        pendingOrderRef.current = false;
      }
    }, 450);
  };

  const toggleTask = (task: Task) => {
    const next: TaskStatus = task.status === 'DONE' ? 'PLANNED' : 'DONE';
    setItems((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
    patchTask.mutate({ id: task.id, patch: { status: next } });
  };

  const progressTask = (task: Task) => {
    const next: TaskStatus = task.status === 'PENDING' ? 'PLANNED' : 'PENDING';
    setItems((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: next } : t)));
    patchTask.mutate({ id: task.id, patch: { status: next } });
  };

  const carryOver = useMutation({
    mutationFn: (ids: string[]) => api.post('/tasks/carry-over', { ids, targetDate: date }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['day-tasks', date] });
      toast.success('Added to today’s list ✅');
    },
    onError: () => toast.error('Could not carry task over'),
  });

  const dropTask = (id: string) => {
    patchTask.mutate({ id, patch: { status: 'DROPPED' } });
  };

  const addTask = () => {
    const title = newTask.trim();
    if (!title) return;
    createTask.mutate(title);
  };

  /* ---------- time stamps (24-hour grid) ---------- */
  const [tab, setTab] = useState<TimeBlockKind>('PLANNED');
  const [showAllHours, setShowAllHours] = useState(() => localStorage.getItem('rr-hours-view') !== 'compact');

  useEffect(() => {
    localStorage.setItem('rr-hours-view', showAllHours ? 'all' : 'compact');
  }, [showAllHours]);

  // Hours the user explicitly asked to see in compact mode (no block yet) —
  // this is the "＋ Add time stamp" escape hatch when "Show all 24 hours" is off.
  const [extraHours, setExtraHours] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('rr-hours-extra');
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((h): h is number => typeof h === 'number' && h >= 0 && h < 24) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    localStorage.setItem('rr-hours-extra', JSON.stringify(extraHours));
  }, [extraHours]);

  const { data: blocks = [], isError: blocksError } = useQuery<TimeBlock[]>({
    queryKey: ['time-blocks', date],
    queryFn: () => api.get(`/time-blocks?date=${date}`),
  });

  const createBlock = useMutation({
    mutationFn: (payload: { hour: number; kind: TimeBlockKind; title: string; category: TimeBlockCategory }) =>
      api.post('/time-blocks', {
        date,
        kind: payload.kind,
        startTime: `${pad2(payload.hour)}:00`,
        endTime: payload.hour === 23 ? undefined : `${pad2(payload.hour + 1)}:00`,
        title: payload.title,
        category: payload.category,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['time-blocks', date] }),
    onError: () => toast.error('Could not save time stamp'),
  });

  const patchBlock = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/time-blocks/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['time-blocks', date] }),
    onError: () => toast.error('Could not update time block'),
  });

  const deleteBlock = useMutation({
    mutationFn: (id: string) => api.del(`/time-blocks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['time-blocks', date] }),
    onError: () => toast.error('Could not remove time block'),
  });

  const switchBlockKind = (block: TimeBlock) => {
    const nextKind: TimeBlockKind = block.kind === 'PLANNED' ? 'ACTUAL' : 'PLANNED';
    patchBlock.mutate({ id: block.id, patch: { kind: nextKind } });
    if (nextKind === 'ACTUAL') toast.success('Moved to what you actually did ✅');
  };

  // One block per hour per tab (old multi-hour blocks show under their start hour).
  const blockByHour: Record<string, TimeBlock> = {};
  for (const b of blocks) {
    const key = `${b.kind}:${Number(b.startTime.slice(0, 2))}`;
    if (!blockByHour[key]) blockByHour[key] = b;
  }
  const plannedBlocks = blocks.filter((b) => b.kind === 'PLANNED');
  const actualBlocks = blocks.filter((b) => b.kind === 'ACTUAL');
  const filledHours = Array.from({ length: 24 }, (_, h) => h).filter((h) => blockByHour[`${tab}:${h}`]);
  // Compact view: hours with a block + hours the user pinned with "＋ Add time stamp".
  const visibleHours = [...new Set([...filledHours, ...extraHours])].sort((a, b) => a - b);
  const hourLabel = (h: number) => `${pad2(h)}:00`;
  const addHour = (h: number) => setExtraHours((prev) => (prev.includes(h) ? prev : [...prev, h].sort((a, b) => a - b)));
  // Hours not currently visible — the picker only offers these.
  const availableHours = Array.from({ length: 24 }, (_, h) => h).filter((h) => !visibleHours.includes(h));

  /* ---------- drag-to-reschedule: snap a stamp onto another hour ---------- */
  const [dropHour, setDropHour] = useState<number | null>(null);

  const hhmmToMin = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
  const minToHHMM = (m: number) => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;

  const moveBlockToHour = (blockId: string, targetHour: number) => {
    setDropHour(null);
    if (targetHour < 0 || targetHour > 23) return;
    const block = blocks.find((b) => b.id === blockId);
    if (!block) return;
    const startMin = hhmmToMin(block.startTime);
    if (Math.floor(startMin / 60) === targetHour) return;

    const occupant = blockByHour[`${tab}:${targetHour}`];
    if (occupant && occupant.id !== blockId) {
      toast.error(`${hourLabel(targetHour)} already has a stamp`);
      return;
    }

    const duration = block.endTime ? Math.max(15, hhmmToMin(block.endTime) - startMin) : 60;
    const nextStart = targetHour * 60;
    const nextEnd = nextStart + duration;

    // optimistic: the row moves immediately, layout animates, then it persists
    addHour(targetHour);
    patchBlock.mutate(
      { id: block.id, patch: { startTime: minToHHMM(nextStart), endTime: nextEnd >= 1440 ? undefined : minToHHMM(nextEnd) } },
      {
        onSuccess: () => {
          // the target is filled now, so it doesn't need to stay pinned
          setExtraHours((prev) => prev.filter((x) => x !== targetHour));
          // keep focus with the stamp that just moved (keyboard users)
          window.setTimeout(() => {
            document.querySelector<HTMLElement>(`[data-block-id="${block.id}"]`)?.focus();
          }, 60);
        },
      },
    );
  };

  const renderHour = (h: number) => {
    const block = blockByHour[`${tab}:${h}`];
    return (
      <HourRow
        key={`${tab}-${h}`}
        hour={h}
        kind={tab}
        block={block}
        onSave={(title, category) => {
          if (block) patchBlock.mutate({ id: block.id, patch: { title, category } });
          else
            createBlock.mutate(
              { hour: h, kind: tab, title, category },
              {
                // The hour now has a block — it shows on its own, so drop the pin.
                onSuccess: () => setExtraHours((prev) => prev.filter((x) => x !== h)),
              },
            );
        }}
        onDelete={() => {
          if (block) deleteBlock.mutate(block.id);
        }}
        onCategory={(category) => {
          if (block) patchBlock.mutate({ id: block.id, patch: { category } });
        }}
        onMove={() => {
          if (block) switchBlockKind(block);
        }}
        dropTarget={dropHour === h}
        onDragOverRow={() => setDropHour((prev) => (prev === h ? prev : h))}
        onDragLeaveRow={() => setDropHour((prev) => (prev === h ? null : prev))}
        onDropBlock={(blockId) => moveBlockToHour(blockId, h)}
        onHourNudge={(blockId, nextHour) => moveBlockToHour(blockId, nextHour)}
      />
    );
  };

  /* ---------- habits for the day ---------- */
  const { data: habits = [], isError: habitsError } = useQuery<Habit[]>({ queryKey: ['habits'], queryFn: () => api.get('/habits') });
  const { data: habitLogs = [], isError: habitLogsError } = useQuery<HabitLog[]>({
    queryKey: ['habit-logs', date, date],
    queryFn: () => api.get(`/habit-logs?from=${date}&to=${date}`),
  });
  const hasLoadError = entryError || tasksError || blocksError || habitsError || habitLogsError;

  const logHabit = useMutation({
    mutationFn: ({ habit, patch }: { habit: Habit; patch: HabitPatch }) =>
      api.put(`/habits/${habit.id}/logs/${date}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['habit-logs'] });
      qc.invalidateQueries({ queryKey: ['habit-stats'] });
    },
    onError: () => toast.error('Could not save habit'),
  });

  const activeHabits = habits.filter((h) => h.isActive);
  const dayLogMap: Record<string, HabitLog> = {};
  for (const l of habitLogs) dayLogMap[l.habitId] = l;
  const habitsDone = activeHabits.filter((h) => dayLogMap[h.id]?.isDone).length;

  const d = parseISODate(date);

  return (
    <>
      <TopBar title={`Day · ${date}`} saveState={saveState} />
      <div className="content">
        <div className="page-header">
          <div>
            <div className="page-kicker page-kicker-today"><Icon name="clock" size={13} strokeWidth={2.2} /> Day horizon</div>
            <h1 className="page-title">{formatHumanDate(d)}</h1>
            <p className="page-subtitle">Plan the day, track what actually happened, and reflect on what you learned.</p>
          </div>
          <div className="page-nav">
            <button className="btn" onClick={() => (window.location.href = `/day/${toISODate(addDays(d, -1))}`)}>← Yesterday</button>
            <button className="btn" onClick={() => (window.location.href = `/day/${toISODate(new Date())}`)}>☀️ Today</button>
            <button className="btn" onClick={() => (window.location.href = `/day/${toISODate(addDays(d, 1))}`)}>Tomorrow →</button>
          </div>
        </div>

        <SectionTabs
          ariaLabel="Day sections"
          active={dayTab}
          onChange={setDayTab}
          tabs={[
            { id: 'today', icon: <Icon name="check-circle" size={14} strokeWidth={2.2} />, label: 'Today' },
            { id: 'timeline', icon: <Icon name="clock" size={14} strokeWidth={2.2} />, label: 'Timeline' },
            { id: 'reflect', icon: <Icon name="pencil" size={14} strokeWidth={2.2} />, label: 'Reflect' },
          ]}
        />

        {isLoading && <div className="panel"><div className="muted">Loading day…</div></div>}
        {hasLoadError && (
          <div className="panel load-error" role="alert" style={{ marginBottom: 16 }}>
            <div>
              <strong>⚠️ Some parts of this day didn’t load.</strong>
              <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                Make sure the API is running at {API_ORIGIN} — then try again.
              </div>
            </div>
            <button type="button" className="btn btn-small" onClick={() => qc.invalidateQueries()}>
              🔄 Retry
            </button>
          </div>
        )}

        <div className="stack">
          {dayTab === 'today' && (
            <>
          {taskDay && taskDay.carryOver.length > 0 && (
            <section className="panel carry-panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title"><span className="emoji"><Icon name="refresh" size={15} strokeWidth={2.2} /></span> Left over from earlier days</h2>
                  <p className="panel-sub">These weren’t completed. Add them to today or drop them.</p>
                </div>
                <button
                  className="btn btn-primary btn-small"
                  onClick={() => carryOver.mutate(taskDay.carryOver.map((t) => t.id))}
                >
                  ➕ Add all to today
                </button>
              </div>
              {taskDay.carryOver.map((t) => (
                <div key={t.id} className="carry-row">
                  <span className="carry-title">{t.title}</span>
                  <span className="muted" style={{ fontSize: 12 }}>{t.periodStart.slice(0, 10)}</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-small" onClick={() => carryOver.mutate([t.id])}>Add to today</button>
                    <button className="btn btn-small btn-ghost" onClick={() => dropTask(t.id)}>Drop</button>
                  </div>
                </div>
              ))}
            </section>
          )}

          <div className="grid-2">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title"><span className="emoji"><Icon name="target" size={15} strokeWidth={2.2} /></span> Priorities &amp; to-dos</h2>
                  <p className="panel-sub">Drag to reorder by priority · check when done, or mark in progress</p>
                </div>
                <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{items.filter((t) => t.status === 'DONE').length}/{items.length} done</span>
              </div>

              <div className="todo-add">
                <input
                  type="text"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addTask();
                  }}
                  placeholder="Add a to-do for today…"
                />
                <button className="btn btn-primary btn-small" onClick={addTask} disabled={!newTask.trim() || createTask.isPending}>
                  + Add
                </button>
              </div>

              {items.length === 0 ? (
                <div className="empty-note">📝 No to-dos yet. Add everything you want to get done today.</div>
              ) : (
                <Reorder.Group axis="y" values={items} onReorder={handleReorder} className="todo-list">
                  {items.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      onToggle={() => toggleTask(task)}
                      onProgress={() => progressTask(task)}
                      onRename={(title) => patchTask.mutate({ id: task.id, patch: { title } })}
                      onDelete={() => deleteTask.mutate(task.id)}
                    />
                  ))}
                </Reorder.Group>
              )}
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title"><span className="emoji"><Icon name="check-circle" size={15} strokeWidth={2.2} /></span> Habits for today</h2>
                  <p className="panel-sub">Tick the circle when done — typing a value is optional.</p>
                </div>
                <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{habitsDone}/{activeHabits.length} done</span>
              </div>
              {activeHabits.length === 0 ? (
                <div className="empty-note">🌱 No habits yet. Habits you create appear here every day.</div>
              ) : (
                activeHabits.map((h) => (
                  <HabitDayRow key={h.id} habit={h} log={dayLogMap[h.id]} onSave={(patch) => logHabit.mutate({ habit: h, patch })} />
                ))
              )}
            </section>
          </div>

          <section className="panel photo-panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title"><span className="emoji"><Icon name="image" size={15} strokeWidth={2.2} /></span> Photo of the day</h2>
                <p className="panel-sub">One photo, a caption, an emoji — and how it made you feel.</p>
              </div>
              {photoDraft.photo && (
                <div className="photo-actions">
                  <label className="btn btn-small" title="Replace the photo">
                    🔄 Change
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void onPickPhoto(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button type="button" className="btn btn-small btn-ghost" onClick={removePhoto}>
                    🗑 Remove
                  </button>
                </div>
              )}
            </div>

            {!photoDraft.photo ? (
              <label className="photo-drop">
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onPickPhoto(f);
                    e.target.value = '';
                  }}
                />
                <span className="photo-drop-emoji">🖼️</span>
                <span className="photo-drop-main">Add a photo of the day</span>
                <span className="muted">Saved with today’s entry and included in your Drive backup.</span>
              </label>
            ) : (
              <div className="photo-body">
                <img className="photo-preview" src={photoDraft.photo} alt={photoDraft.photoCaption || 'Photo of the day'} />
                <div className="photo-fields">
                  <EmojiPicker
                    className="photo-emoji"
                    value={photoDraft.photoEmoji}
                    label="Emoji for this photo"
                    onChange={(photoEmoji) => {
                      setPhotoDraft((p) => ({ ...p, photoEmoji }));
                      savePhotoText({ photoEmoji });
                    }}
                  />
                  <input
                    value={photoDraft.photoCaption}
                    maxLength={300}
                    placeholder="Caption — what happened here?"
                    aria-label="Photo caption"
                    onChange={(e) => {
                      const photoCaption = e.target.value;
                      setPhotoDraft((p) => ({ ...p, photoCaption }));
                      savePhotoText({ photoCaption });
                    }}
                  />
                  <input
                    value={photoDraft.photoFeeling}
                    maxLength={300}
                    placeholder="How did it make you feel?"
                    aria-label="How the photo made you feel"
                    onChange={(e) => {
                      const photoFeeling = e.target.value;
                      setPhotoDraft((p) => ({ ...p, photoFeeling }));
                      savePhotoText({ photoFeeling });
                    }}
                  />
                </div>
              </div>
            )}
          </section>
            </>
          )}

          {dayTab === 'timeline' && (
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title"><span className="emoji"><Icon name="clock" size={15} strokeWidth={2.2} /></span> Time stamps</h2>
                <p className="panel-sub">A 24-hour timeline — fill in the hours you want, pick a colour, and move planned hours to “actually did”. Drag a stamp by its grip to reschedule it (or focus the grip and press ↑ / ↓).</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showAllHours}
                className={`switch ${showAllHours ? 'on' : ''}`}
                onClick={() => setShowAllHours((v) => !v)}
              >
                <span className="switch-track"><span className="switch-thumb" /></span>
                <span>Show all 24 hours</span>
              </button>
            </div>

            <div className="ts-bar">
              <div className="tabs" role="tablist">
                <button
                  role="tab"
                  aria-selected={tab === 'PLANNED'}
                  className={`tab ${tab === 'PLANNED' ? 'active' : ''}`}
                  onClick={() => setTab('PLANNED')}
                >
                  🗓️ Planning <span className="tab-count">{plannedBlocks.length}</span>
                </button>
                <button
                  role="tab"
                  aria-selected={tab === 'ACTUAL'}
                  className={`tab ${tab === 'ACTUAL' ? 'active' : ''}`}
                  onClick={() => setTab('ACTUAL')}
                >
                  ✅ What I actually did <span className="tab-count">{actualBlocks.length}</span>
                </button>
              </div>

              <div className="cat-legend" aria-label="Colour legend">
                {CATEGORIES.map((c) => (
                  <span key={c.value} className="cat-legend-item">
                    <span className={`cat-dot dot-${c.value} on`} aria-hidden="true" />
                    {c.label}
                  </span>
                ))}
              </div>
            </div>

            {tab === 'PLANNED' ? (
              <p className="muted ts-hint">
                Type in the hours you have a plan for. When an hour is done, tap <strong>✓</strong> to move it into “What I actually did”.
              </p>
            ) : (
              <p className="muted ts-hint">
                Planned something you did? Tap <strong>✓</strong> on that hour in Planning — it lands here. Or fill in any other hour below.
              </p>
            )}

            {!showAllHours && (availableHours.length > 0 || extraHours.length > 0) && (
              <div className="ts-add">
                <label className="ts-add-label" htmlFor="ts-add-hour">＋ Add time stamp</label>
                <select
                  id="ts-add-hour"
                  className="ts-add-select"
                  value=""
                  disabled={availableHours.length === 0}
                  onChange={(e) => {
                    if (e.target.value !== '') addHour(Number(e.target.value));
                  }}
                >
                  <option value="">{availableHours.length === 0 ? 'All 24 hours shown' : 'Choose an hour…'}</option>
                  {availableHours.map((h) => (
                    <option key={h} value={h}>{hourLabel(h)}</option>
                  ))}
                </select>
                {extraHours.length > 0 && (
                  <div className="ts-pins" role="group" aria-label="Hours you added">
                    {extraHours.map((h) => (
                      <button
                        key={h}
                        type="button"
                        className="ts-pin"
                        title={`Stop showing ${hourLabel(h)}`}
                        onClick={() => setExtraHours((prev) => prev.filter((x) => x !== h))}
                      >
                        {hourLabel(h)} <span aria-hidden="true">×</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {showAllHours ? (
              DAY_PARTS.map((part) => (
                <div className="hour-group" key={part.label}>
                  <div className="hour-group-label">
                    {part.emoji} {part.label} <span>{part.range}</span>
                  </div>
                  <div className="hour-list">
                    {Array.from({ length: part.to - part.from }, (_, i) => renderHour(part.from + i))}
                  </div>
                </div>
              ))
            ) : visibleHours.length === 0 ? (
              <div className="empty-note">
                {tab === 'PLANNED'
                  ? '🗓️ No hours planned yet. Pick an hour with “＋ Add time stamp” above, or turn on “Show all 24 hours”.'
                  : '✅ No hours recorded yet. Pick an hour with “＋ Add time stamp” above, or turn on “Show all 24 hours”.'}
              </div>
            ) : (
              <div className="hour-list">{visibleHours.map((h) => renderHour(h))}</div>
            )}
          </section>
          )}

          {dayTab === 'reflect' && (
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title"><span className="emoji"><Icon name="pencil" size={15} strokeWidth={2.2} /></span> Reflect</h2>
              <span className="muted" style={{ fontSize: 12 }}>Linked to Week</span>
            </div>
            <div className="grid-2">
              <div>
                <div className="field">
                  <label>🎨 Mood of the day</label>
                  <div className="mood-picker" role="radiogroup" aria-label="Mood of the day">
                    {MOODS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="radio"
                        aria-checked={draft.mood === m.id}
                        className={`mood-chip ${draft.mood === m.id ? 'active' : ''}`}
                        style={{ '--mood': m.color } as CSSProperties}
                        title={m.blurb}
                        onClick={() => updateEntry({ mood: draft.mood === m.id ? '' : m.id, moodNote: draft.mood === m.id ? '' : draft.moodNote })}
                      >
                        <span className="mood-chip-emoji">{m.emoji}</span>
                        <span className="mood-chip-label">{m.label}</span>
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    className="mood-note"
                    placeholder="Optional note — what made it feel this way?"
                    maxLength={140}
                    value={draft.moodNote}
                    onChange={(e) => updateEntry({ moodNote: e.target.value })}
                    aria-label="Mood note"
                  />
                </div>
                <div className="field">
                  <label>🌤️ What happened today (memory to keep)</label>
                  <RichTextarea
                    value={draft.memory}
                    onChange={(v) => updateEntry({ memory: v })}
                    placeholder="A moment worth remembering…"
                    ariaLabel="Memory from today"
                  />
                </div>
              </div>
              <div>
                <div className="field">
                  <label>💡 What I learned</label>
                  <RichTextarea
                    value={draft.learned}
                    onChange={(v) => updateEntry({ learned: v })}
                    placeholder="One lesson from today…"
                    ariaLabel="Lesson from today"
                  />
                </div>
              </div>
            </div>
          </section>
          )}
        </div>
      </div>
    </>
  );
}
