import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { TopBar } from '../../components/TopBar';
import { Icon } from '../../components/Icon';
import { api } from '../../api/client';
import { addDays, toISODate } from '../../api/dates';
import { useDebounced } from '../../hooks/useDebounced';
import { useSettings, type HorizonId } from '../../api/settings';
import { CounterWidgets } from './CounterWidgets';
import { SkyHero } from './SkyHero';
import { DayClock } from './DayClock';
import { DayWidgets } from './DayWidgets';
import { SparkCard } from './SparkCard';
import { partOfDay, type DailyEntry, type DayResponse, type Task, type TimeBlock } from './types';

/* -------------------------------------------------------------------------- */
/* Today — the "life on one screen" bento. Every card reads real data; nothing  */
/* here is demo content. Features preserved from v1: quick horizon chips, the   */
/* daily spark + favourites, morning/evening widget sets, tap-to-log counters,  */
/* the evening reflection and the birthday greeting.                            */
/* -------------------------------------------------------------------------- */

const HORIZON_CHIPS: { id: HorizonId; name: string; to: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'day', name: 'Day', to: '/day/today', icon: 'clock' },
  { id: 'week', name: 'Week', to: '/week/current', icon: 'calendar' },
  { id: 'month', name: 'Month', to: '/month/current', icon: 'grid' },
  { id: 'year', name: 'Year', to: '/year/current', icon: 'compass' },
  { id: 'lifetime', name: 'Lifetime', to: '/lifetime', icon: 'mountain' },
];

export function HubPage() {
  const qc = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const today = toISODate(now);
  const tomorrow = toISODate(addDays(now, 1));
  const part = partOfDay(now.getHours());

  /* ---------- birthday ---------- */
  const { data: settings } = useSettings();
  const birthday = settings?.birthday ?? '';
  const isBirthday = birthday.length >= 10 && birthday.slice(5) === today.slice(5);
  const birthYear = Number(birthday.slice(0, 4));
  const age = isBirthday && birthYear > 1900 && birthYear <= now.getFullYear() ? now.getFullYear() - birthYear : null;

  /* ---------- today's data ---------- */
  const { data: dayData } = useQuery<DayResponse>({
    queryKey: ['day-tasks', today],
    queryFn: () => api.get(`/tasks/day/${today}`),
  });
  const { data: blocks = [] } = useQuery<TimeBlock[]>({
    queryKey: ['time-blocks-range', today],
    queryFn: () => api.get(`/time-blocks?from=${today}&to=${today}`),
  });
  const { data: tomorrowTasks = [] } = useQuery<Task[]>({
    queryKey: ['tasks-range', tomorrow],
    queryFn: () => api.get(`/tasks?from=${tomorrow}&to=${tomorrow}`),
  });

  const tasks = dayData?.tasks ?? [];
  const carryOver = dayData?.carryOver ?? [];

  const patchTask = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/tasks/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['day-tasks'] });
      qc.invalidateQueries({ queryKey: ['tasks-range'] });
    },
    onError: () => toast.error('Could not update task'),
  });
  const toggleTask = (task: Task) =>
    patchTask.mutate({ id: task.id, patch: { status: task.status === 'DONE' ? 'PLANNED' : 'DONE' } });

  /* ---------- evening reflect (debounced autosave) ---------- */
  const [entryDraft, setEntryDraft] = useState<DailyEntry>({ memory: '', learned: '', mood: '', highlights: [] });
  const { data: entry } = useQuery<DailyEntry | null>({
    queryKey: ['daily-entry', today],
    queryFn: () => api.get(`/daily-entries/${today}`),
  });
  useEffect(() => {
    if (entry) setEntryDraft({ memory: entry.memory || '', learned: entry.learned || '', mood: entry.mood || '', highlights: entry.highlights || [] });
    else setEntryDraft({ memory: '', learned: '', mood: '', highlights: [] });
  }, [entry]);

  const entryMutation = useMutation({
    mutationFn: (value: DailyEntry) => api.put(`/daily-entries/${today}`, value),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['daily-entry', today] });
      qc.invalidateQueries({ queryKey: ['daily-entries-range'] });
    },
    onError: () => toast.error('Could not save reflection'),
  });
  const saveEntry = useDebounced((value: DailyEntry) => entryMutation.mutate(value), 700);
  const updateEntry = (patch: Partial<DailyEntry>) => {
    const next = { ...entryDraft, ...patch };
    setEntryDraft(next);
    saveEntry(next);
  };

  /* ---------- greeting clock ---------- */
  const timeString = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  const dateString = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <>
      <TopBar title="Today" />
      <div className="content">
        <div className="bento">
          {/* ---------- sky hero: greeting + the sky that follows you ---------- */}
          <div className="bento-span-12">
            <SkyHero
              now={now}
              part={part}
              dateStr={dateString}
              timeStr={timeString}
              timezone={timezone}
              isBirthday={isBirthday}
              age={age}
              tasks={tasks}
              carryOver={carryOver}
              blocks={blocks}
              onToggleTask={toggleTask}
            >
              <SparkCard today={today} />
            </SkyHero>
          </div>

          {/* ---------- day clock + the time-of-day widget set ---------- */}
          <div className="bento-span-4">
            <DayClock blocks={blocks} now={now} date={today} />
          </div>
          <div className="bento-span-8 bento-widget-pair">
            <DayWidgets
              part={part}
              date={today}
              tasks={tasks}
              carryOver={carryOver}
              blocks={blocks}
              tomorrow={tomorrowTasks}
              tomorrowDate={tomorrow}
              entryDraft={entryDraft}
              onPatchTask={toggleTask}
              onPatchEntry={updateEntry}
            />
          </div>

          {/* ---------- tap-to-log: real counters, optimistic + animated ---------- */}
          <div className="bento-span-12">
            <CounterWidgets date={today} />
          </div>
        </div>

        {/* ---------- quick jump across the horizons ---------- */}
        <div className="hub-chips" aria-label="Horizons">
          {HORIZON_CHIPS.map((h, i) => (
            <motion.div
              key={h.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.03 * i, duration: 0.25 }}
            >
              <Link className="hub-chip" to={h.to}>
                <span className="nav-chip">
                  <Icon name={h.icon} size={15} strokeWidth={2.2} />
                </span>
                {h.name}
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </>
  );
}
