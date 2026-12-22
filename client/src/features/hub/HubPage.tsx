import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { toast } from 'sonner';
import { TopBar } from '../../components/TopBar';
import { RichTextarea } from '../../components/RichTextarea';
import { api } from '../../api/client';
import { addDays, toISODate } from '../../api/dates';
import { useDebounced } from '../../hooks/useDebounced';
import { useHorizonIcons, useSaveSetting, useSettings, type AppSettings, type HorizonId, type SavedSpark } from '../../api/settings';
import { CounterWidgets } from './CounterWidgets';

type TaskStatus = 'PLANNED' | 'PENDING' | 'DONE' | 'DROPPED';
type Task = { id: string; title: string; status: TaskStatus; periodStart: string; isPriority: boolean; sortOrder: number };
type DayResponse = { date: string; tasks: Task[]; carryOver: Task[] };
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
type DailyEntry = { memory: string; learned: string; mood: string; highlights: string[] };

type Part = 'morning' | 'afternoon' | 'evening' | 'night';

const BLOCK_EMOJI: Record<TimeBlock['category'], string> = {
  PRODUCTIVE: '🟢',
  REST: '🔵',
  NEUTRAL: '🟡',
  WASTE: '🔴',
};

const GREETINGS: Record<Part, { line: string; emoji: string }> = {
  morning: { line: 'Good morning', emoji: '🌅' },
  afternoon: { line: 'Good afternoon', emoji: '☀️' },
  evening: { line: 'Good evening', emoji: '🌆' },
  night: { line: 'Good night', emoji: '🌙' },
};

function partOfDay(hour: number): Part {
  if (hour >= 22 || hour < 5) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

/** `?widgets=morning|evening` forces a set (handy for previews); otherwise time decides. */
function forcedWidgetSet(): Part | null {
  try {
    const param = new URLSearchParams(window.location.search).get('widgets');
    return param === 'morning' || param === 'evening' ? param : null;
  } catch {
    return null;
  }
}

const HORIZON_CHIPS: { id: HorizonId; name: string; to: string }[] = [
  { id: 'day', name: 'Day', to: '/day/today' },
  { id: 'week', name: 'Week', to: '/week/current' },
  { id: 'month', name: 'Month', to: '/month/current' },
  { id: 'year', name: 'Year', to: '/year/current' },
  { id: 'lifetime', name: 'Lifetime', to: '/lifetime' },
];

/* ---------- daily spark: quote/joke of the day ---------- */

type Spark = { kind: 'quote' | 'joke'; text: string; by: string };

/** Bundled fallbacks so the hero always has a spark (offline / API blocked). */
const FALLBACK_QUOTES: Spark[] = [
  { kind: 'quote', text: 'The secret of getting ahead is getting started.', by: '— Mark Twain' },
  { kind: 'quote', text: 'It does not matter how slowly you go as long as you do not stop.', by: '— Confucius' },
  { kind: 'quote', text: 'What we do every day matters more than what we do once in a while.', by: '— Gretchen Rubin' },
  { kind: 'quote', text: 'Well done is better than well said.', by: '— Benjamin Franklin' },
  { kind: 'quote', text: 'The journey of a thousand miles begins with a single step.', by: '— Lao Tzu' },
  { kind: 'quote', text: 'You don’t have to be great to start, but you have to start to be great.', by: '— Zig Ziglar' },
  { kind: 'quote', text: 'Fall in love with the process, and the results will come.', by: '— Eric Thomas' },
  { kind: 'quote', text: 'Discipline is choosing between what you want now and what you want most.', by: '— Abraham Lincoln' },
  { kind: 'quote', text: 'Reflection turns experience into insight.', by: '— John C. Maxwell' },
  { kind: 'quote', text: 'An unexamined life is not worth living.', by: '— Socrates' },
  { kind: 'quote', text: 'How we spend our days is, of course, how we spend our lives.', by: '— Annie Dillard' },
  { kind: 'quote', text: 'Small steps every day add up to big changes.', by: '— Rhythm & Reflection' },
];

const FALLBACK_JOKES: Spark[] = [
  { kind: 'joke', text: 'Why do programmers prefer dark mode? Because light attracts bugs.', by: '— joke of the day' },
  { kind: 'joke', text: 'Why did the scarecrow get a promotion? Because he was outstanding in his field.', by: '— joke of the day' },
  { kind: 'joke', text: 'What do you call a bear with no teeth? A gummy bear.', by: '— joke of the day' },
  { kind: 'joke', text: 'Why don’t scientists trust atoms? Because they make up everything.', by: '— joke of the day' },
  { kind: 'joke', text: 'What did the ocean say to the beach? Nothing, it just waved.', by: '— joke of the day' },
  { kind: 'joke', text: 'Why did the math book look sad? Because it had too many problems.', by: '— joke of the day' },
  { kind: 'joke', text: 'What do you call a dog that does magic? A labracadabrador.', by: '— joke of the day' },
  { kind: 'joke', text: 'Why was the calendar looking forward to retirement? Because it finally had some free days.', by: '— joke of the day' },
  { kind: 'joke', text: 'What did one wall say to the other? I’ll meet you at the corner.', by: '— joke of the day' },
  { kind: 'joke', text: 'Why did the bicycle fall over? Because it was two-tired.', by: '— joke of the day' },
  { kind: 'joke', text: 'How does a penguin build its house? Igloos it together.', by: '— joke of the day' },
  { kind: 'joke', text: 'What do you call a lazy kangaroo? A pouch potato.', by: '— joke of the day' },
];

function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime()) / 86400000);
}

export function HubPage() {
  const qc = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const today = toISODate(now);
  const tomorrow = toISODate(addDays(now, 1));
  const part = forcedWidgetSet() ?? partOfDay(now.getHours());
  const isEveningSet = part === 'evening' || part === 'night';
  const icons = useHorizonIcons();

  /* ---------- birthday ---------- */
  const { data: settings, isError: settingsError } = useSettings();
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

  /* ---------- mutations ---------- */
  const patchTask = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) => api.patch(`/tasks/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['day-tasks'] });
      qc.invalidateQueries({ queryKey: ['tasks-range'] });
    },
    onError: () => toast.error('Could not update task'),
  });

  /* ---------- evening reflect (debounced autosave) ---------- */  const [entryDraft, setEntryDraft] = useState<DailyEntry>({ memory: '', learned: '', mood: '', highlights: [] });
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

  const reminderTasks = tasks.slice(0, 4);
  const reminderBlocks = blocks.slice(0, 3);
  const hasReminders = reminderTasks.length > 0 || reminderBlocks.length > 0 || carryOver.length > 0;

  const greeting = GREETINGS[part];

  /* ---------- daily spark + hero photo ---------- */
  const doy = dayOfYear(now);
  const isJokeDay = doy % 2 === 0;
  const fallbackSpark = isJokeDay ? FALLBACK_JOKES[doy % FALLBACK_JOKES.length] : FALLBACK_QUOTES[doy % FALLBACK_QUOTES.length];
  const [spark, setSpark] = useState<Spark>(fallbackSpark);
  const saveSetting = useSaveSetting();

  // One fetch attempt per day: read the stored spark through a ref so later
  // `/settings` refetches (theme, widgets, …) never abort an in-flight fetch.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const settingsReady = settings !== undefined || settingsError;
  const sparkFetchedFor = useRef<string | null>(null);

  // The day's quote/joke: reuse `settings.dailySpark` when it's already for
  // today (no network at all), otherwise fetch once and persist it — so the
  // internet is hit at most once per calendar day, not on every page load.
  useEffect(() => {
    if (!settingsReady) return; // wait for /settings before deciding
    const stored = settingsRef.current?.dailySpark;
    if (stored?.date === today) {
      setSpark({ kind: stored.kind, text: stored.text, by: stored.by });
      return;
    }
    if (sparkFetchedFor.current === today) return;
    sparkFetchedFor.current = today;
    setSpark(fallbackSpark); // show today's bundled pick while we try the internet
    let alive = true;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 5000);
    (async () => {
      let next: Spark = fallbackSpark;
      try {
        if (isJokeDay) {
          const res = await fetch('https://icanhazdadjoke.com/', {
            headers: { Accept: 'application/json' },
            signal: ctrl.signal,
          });
          const data = await res.json();
          if (data?.joke) next = { kind: 'joke', text: data.joke, by: '— joke of the day' };
        } else {
          const res = await fetch('https://dummyjson.com/quotes/random', { signal: ctrl.signal });
          const data = await res.json();
          if (data?.quote) next = { kind: 'quote', text: data.quote, by: data.author ? `— ${data.author}` : '' };
        }
      } catch {
        /* offline or blocked — the bundled fallback stays */
      } finally {
        window.clearTimeout(timer);
      }
      if (!alive) return;
      setSpark(next);
      // remember it for the rest of the day (rides along in the Drive backup)
      saveSetting.mutate({ key: 'dailySpark', value: { date: today, ...next } });
    })();
    return () => {
      alive = false;
      ctrl.abort();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady, today, isJokeDay]);

  /* ---------- ⭐ favorites: save today's spark and browse the kept ones ---------- */
  const savedSparks: SavedSpark[] = settings?.savedSparks ?? [];
  const isSparkSaved = savedSparks.some((s) => s.text === spark.text);
  const [sparkListOpen, setSparkListOpen] = useState(false);

  const persistSaved = (next: SavedSpark[]) => {
    // optimistic — flip the list immediately, roll back if the save fails
    qc.setQueryData<AppSettings>(['settings'], (old) => ({ ...(old ?? {}), savedSparks: next }));
    saveSetting.mutate(
      { key: 'savedSparks', value: next },
      {
        onError: () => {
          qc.invalidateQueries({ queryKey: ['settings'] });
          toast.error('Could not save your favorite');
        },
      },
    );
  };

  const toggleSaveSpark = () => {
    const next: SavedSpark[] = isSparkSaved
      ? savedSparks.filter((s) => s.text !== spark.text)
      : [{ date: today, kind: spark.kind, text: spark.text, by: spark.by, savedAt: new Date().toISOString() }, ...savedSparks].slice(0, 100);
    persistSaved(next);
    if (!isSparkSaved) toast.success('Kept in your favorites ✨');
  };

  const removeSavedSpark = (target: SavedSpark) => persistSaved(savedSparks.filter((s) => s.savedAt !== target.savedAt));

  // Escape closes the favorites overlay
  useEffect(() => {
    if (!sparkListOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSparkListOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sparkListOpen]);

  // Background photo changes every day (same seed = same image all day; falls back to the gradient).
  const [heroImgOk, setHeroImgOk] = useState(true);
  const heroImg = `https://picsum.photos/seed/rr-${today}/1600/700`;

  return (
    <>
      <TopBar title="Rhythm Hub" />
      <div className="content">
        {/* compact quick-jump chips instead of the old horizon cards */}
        <div className="hub-chips" aria-label="Horizons">
          {HORIZON_CHIPS.map((h, i) => (
            <motion.div
              key={h.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.03 * i, duration: 0.25 }}
            >
              <Link className="hub-chip" to={h.to}>
                <span aria-hidden="true">{icons[h.id]}</span> {h.name}
              </Link>
            </motion.div>
          ))}
        </div>

        {/* ---------- greeting hero: full-width banner (daily photo + quote/joke) ---------- */}
        <motion.section
          className={`greeting-hero hero-${part}`}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          {heroImgOk && (
            <>
              <img className="hero-bg" src={heroImg} alt="" aria-hidden="true" onError={() => setHeroImgOk(false)} />
              <div className="hero-overlay" />
            </>
          )}

          <div className="hero-left">
            <div className="hero-topline">
              <span className="hero-date">{dateString}</span>
              <span className="hero-timezone">🕐 {timezone}</span>
            </div>

            <div className="hero-clock" aria-live="off">{timeString}</div>

            <div className="hero-greet">
              {isBirthday ? (
                <>
                  <h1 className="hero-title">🎉 Happy birthday{age != null ? ` — ${age} today` : ''}!</h1>
                  <p className="hero-sub">Wishing you a wonderful year ahead 🥳🎈</p>
                </>
              ) : (
                <>
                  <h1 className="hero-title">{greeting.line} {greeting.emoji}</h1>
                  <p className="hero-sub">{isEveningSet ? 'Wind down and reflect on the day.' : 'Let’s make today count.'}</p>
                </>
              )}
            </div>

            <Link className="hero-cta" to={`/day/${today}`}>☀️ Open today’s page →</Link>
          </div>

          <div className="hero-right">
            <div className="hero-reminders">
              <div className="hero-reminders-title">📌 Today’s reminders</div>
              {hasReminders ? (
                <div className="hero-reminder-list">
                  {carryOver.length > 0 && (
                    <div className="hero-reminder carry">
                      ↩️ {carryOver.length} unfinished from earlier {carryOver.length === 1 ? 'day' : 'days'}
                    </div>
                  )}
                  {reminderTasks.map((t) => (
                    <div className="hero-reminder" key={t.id}>
                      <button
                        type="button"
                        className={`todo-check ${t.status === 'DONE' ? 'done' : ''}`}
                        aria-label={`Mark ${t.title} as ${t.status === 'DONE' ? 'not done' : 'done'}`}
                        aria-pressed={t.status === 'DONE'}
                        onClick={() => patchTask.mutate({ id: t.id, patch: { status: t.status === 'DONE' ? 'PLANNED' : 'DONE' } })}
                      >
                        {t.status === 'DONE' ? '✓' : ''}
                      </button>
                      <span className={`hero-reminder-text ${t.status === 'DONE' ? 'done' : ''}`}>
                        {t.isPriority && '📌 '}{t.title}
                      </span>
                    </div>
                  ))}
                  {reminderBlocks.map((b) => (
                    <div className="hero-reminder" key={b.id}>
                      <span aria-hidden="true">{BLOCK_EMOJI[b.category]}</span>
                      <span className="hero-reminder-text">
                        {b.startTime}{b.endTime ? `–${b.endTime}` : ''} · {b.title}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="hero-reminder empty">✨ Nothing planned yet — enjoy the calm.</div>
              )}
            </div>

            <div className="hero-spark" aria-label={spark.kind === 'joke' ? 'Joke of the day' : 'Quote of the day'}>
              <div className="hero-spark-top">
                <span className="hero-spark-title">✨ {spark.kind === 'joke' ? 'Joke of the day' : 'Quote of the day'}</span>
                <span className="hero-spark-actions">
                  <button
                    type="button"
                    className={`hero-spark-fav ${isSparkSaved ? 'on' : ''}`}
                    aria-pressed={isSparkSaved}
                    aria-label={isSparkSaved ? 'Remove from your favorites' : `Favorite this ${spark.kind}`}
                    title={isSparkSaved ? 'Saved — tap to remove' : 'Keep this one for later'}
                    onClick={toggleSaveSpark}
                  >
                    ⭐
                  </button>
                  <button type="button" className="hero-spark-saved" onClick={() => setSparkListOpen(true)}>
                    ✨ Saved{savedSparks.length > 0 && <span className="hero-spark-count">{savedSparks.length}</span>}
                  </button>
                </span>
              </div>
              <span className="hero-spark-text">{spark.text}</span>
              {spark.by && <span className="hero-spark-by">{spark.by}</span>}
            </div>
          </div>
        </motion.section>

        {/* ---------- 🎛️ daily counter widgets (pickable set + ⚙️ picker) ---------- */}
        <CounterWidgets date={today} />

        {/* ---------- widgets: two columns below the banner (habits live on the Day/Insights pages) ---------- */}
        <div className="hub-widgets" aria-label={isEveningSet ? 'Evening widgets' : 'Morning widgets'}>
            {!isEveningSet ? (
              <>
                {/* 🌅 morning set: plan the day */}
                <motion.section className="panel widget-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06, duration: 0.3 }}>
                  <div className="panel-header">
                    <h2 className="panel-title"><span className="emoji">📌</span> Today’s plan</h2>
                    <Link className="btn btn-small" to={`/day/${today}`}>Open day →</Link>
                  </div>
                  {tasks.length === 0 && carryOver.length === 0 && (
                    <div className="empty-note">No plans yet — add your first to-do on the day page.</div>
                  )}
                  <div className="milestone-list">
                    {tasks.map((t) => (
                      <div className={`day-task-row ${t.status === 'DONE' ? 'done' : ''}`} key={t.id}>
                        <button
                          type="button"
                          className={`todo-check ${t.status === 'DONE' ? 'done' : ''}`}
                          aria-label={`Mark ${t.title} as ${t.status === 'DONE' ? 'not done' : 'done'}`}
                          aria-pressed={t.status === 'DONE'}
                          onClick={() => patchTask.mutate({ id: t.id, patch: { status: t.status === 'DONE' ? 'PLANNED' : 'DONE' } })}
                        >
                          {t.status === 'DONE' ? '✓' : ''}
                        </button>
                        <span className="todo-title" style={{ cursor: 'default' }}>
                          {t.isPriority && '📌 '}{t.title}
                        </span>
                      </div>
                    ))}
                    {carryOver.map((t) => (
                      <div className="day-task-row carry" key={`c-${t.id}`}>
                        <span aria-hidden="true" style={{ width: 22, textAlign: 'center' }}>↩️</span>
                        <span className="todo-title muted" style={{ cursor: 'default', fontSize: 13 }}>{t.title}</span>
                      </div>
                    ))}
                  </div>
                </motion.section>

                <motion.section className="panel widget-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18, duration: 0.3 }}>
                  <div className="panel-header">
                    <h2 className="panel-title"><span className="emoji">🗓️</span> Time blocks</h2>
                    <Link className="btn btn-small" to="/week/current">Week grid →</Link>
                  </div>
                  {blocks.length === 0 && <div className="empty-note">No time blocks for today yet.</div>}
                  <div className="milestone-list">
                    {blocks.map((b) => (
                      <div className="widget-row" key={b.id}>
                        <span aria-hidden="true">{BLOCK_EMOJI[b.category]}</span>
                        <span className="widget-row-time">{b.startTime}{b.endTime ? `–${b.endTime}` : ''}</span>
                        <span className="widget-row-title">{b.kind === 'PLANNED' ? '🗓️ ' : ''}{b.title}</span>
                      </div>
                    ))}
                  </div>
                </motion.section>
              </>
            ) : (
              <>
                {/* 🌆 evening set: reflect + check in + prep tomorrow */}
                <motion.section className="panel widget-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06, duration: 0.3 }}>
                  <div className="panel-header">
                    <h2 className="panel-title"><span className="emoji">🪞</span> Wind-down reflection</h2>
                    <span className="muted" style={{ fontSize: 12 }}>Saved automatically</span>
                  </div>
                  <div className="field">
                    <label>🌤️ A moment worth remembering</label>
                    <RichTextarea
                      rows={3}
                      value={entryDraft.memory}
                      onChange={(v) => updateEntry({ memory: v })}
                      placeholder="What made today good?"
                      ariaLabel="A moment worth remembering"
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>💡 One thing I learned</label>
                    <RichTextarea
                      rows={3}
                      value={entryDraft.learned}
                      onChange={(v) => updateEntry({ learned: v })}
                      placeholder="What will you carry into tomorrow?"
                      ariaLabel="One thing I learned"
                    />
                  </div>
                </motion.section>

                <motion.section className="panel widget-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.18, duration: 0.3 }}>
                  <div className="panel-header">
                    <h2 className="panel-title"><span className="emoji">➡️</span> Tomorrow</h2>
                    <Link className="btn btn-small" to={`/day/${tomorrow}`}>Plan tomorrow →</Link>
                  </div>
                  {tomorrowTasks.length === 0 && <div className="empty-note">Tomorrow is a blank page 📄</div>}
                  <div className="milestone-list">
                    {tomorrowTasks.slice(0, 5).map((t) => (
                      <div className="widget-row" key={t.id}>
                        <span aria-hidden="true">{t.status === 'DONE' ? '✅' : '○'}</span>
                        <span className="widget-row-title">{t.isPriority && '📌 '}{t.title}</span>
                      </div>
                    ))}
                  </div>
                </motion.section>
              </>
            )}
          </div>

        {/* ---------- ✨ saved quotes & jokes (favorites from the hero card) ---------- */}
        <AnimatePresence>
          {sparkListOpen && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSparkListOpen(false)}
            >
              <motion.div
                className="modal spark-modal"
                initial={{ y: 14, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 10, opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-label="Saved quotes and jokes"
              >
                <div className="spark-modal-head">
                  <h2>✨ Saved quotes &amp; jokes</h2>
                  <button type="button" className="spark-close" aria-label="Close" onClick={() => setSparkListOpen(false)}>
                    ✕
                  </button>
                </div>
                <div className="spark-list">
                  {savedSparks.length === 0 && (
                    <div className="empty-note">Nothing saved yet — tap ⭐ on the hero card to keep a quote or joke.</div>
                  )}
                  {savedSparks.map((s) => (
                    <div className="spark-item" key={s.savedAt}>
                      <div className="spark-item-meta">
                        <span>{s.kind === 'joke' ? '😂 Joke' : '✨ Quote'}</span>
                        <span>
                          {new Date(`${s.date}T00:00:00`).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </div>
                      <p className="spark-item-text">{s.text}</p>
                      {s.by && <div className="spark-item-by">{s.by}</div>}
                      <button type="button" className="spark-item-del" onClick={() => removeSavedSpark(s)}>
                        🗑 Remove
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
