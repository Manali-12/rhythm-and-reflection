import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { TopBar } from '../../components/TopBar';
import { api } from '../../api/client';
import { currentYearParam } from '../../api/dates';
import { useDebounced } from '../../hooks/useDebounced';
import { EMOJI_CHOICES, MILESTONE_COLORS, MilestoneRow, colorById, type Milestone } from '../milestones/MilestoneRow';
import { useMilestones } from '../milestones/useMilestones';
import { ReflectList, toStringArray, type ReflectItem } from '../reflect/ReflectList';
import { SectionTabs } from '../../components/SectionTabs';
import { RichTextarea } from '../../components/RichTextarea';
import { renderRich } from '../../lib/rich';
import { VisionBoardPanel, useVisionBoard, useVisionPhotos } from '../lifetime/VisionBoard';
import { Icon } from '../../components/Icon';

const YEAR_TABS = [
  { id: 'plan', icon: <Icon name="target" size={14} strokeWidth={2.2} />, label: 'Plan' },
  { id: 'board', icon: <Icon name="image" size={14} strokeWidth={2.2} />, label: 'Board' },
  { id: 'reflect', icon: <Icon name="pencil" size={14} strokeWidth={2.2} />, label: 'Reflect' },
  { id: 'glance', icon: <Icon name="calendar" size={14} strokeWidth={2.2} />, label: 'At a glance' },
] as const;
type YearTab = (typeof YEAR_TABS)[number]['id'];

type YearlyReview = {
  id?: string;
  year: string;
  theme: string;
  topGoal: string;
  quarters: unknown;
  wins: unknown;
  lessons: unknown;
};
type MonthlyReview = { id?: string; month: string; focus: string; wins: unknown; lessons: unknown };

const MONTHS = [
  { n: 1, emoji: '🌱', name: 'January' },
  { n: 2, emoji: '🌿', name: 'February' },
  { n: 3, emoji: '🍃', name: 'March' },
  { n: 4, emoji: '🌷', name: 'April' },
  { n: 5, emoji: '🌼', name: 'May' },
  { n: 6, emoji: '☀️', name: 'June' },
  { n: 7, emoji: '🏖️', name: 'July' },
  { n: 8, emoji: '🌾', name: 'August' },
  { n: 9, emoji: '🍂', name: 'September' },
  { n: 10, emoji: '🍁', name: 'October' },
  { n: 11, emoji: '🌰', name: 'November' },
  { n: 12, emoji: '❄️', name: 'December' },
];

const QUARTERS = [
  { id: 'Q1', label: '🌟 Q1 · Jan–Mar' },
  { id: 'Q2', label: '🌟 Q2 · Apr–Jun' },
  { id: 'Q3', label: '🌟 Q3 · Jul–Sep' },
  { id: 'Q4', label: '🌟 Q4 · Oct–Dec' },
];

const toMonthKey = (year: string, n: number) => `${year}-${`${n}`.padStart(2, '0')}`;

/** Coerce stored quarters JSON into exactly four positional strings (Q1..Q4). */
function toQuarters(value: unknown): string[] {
  const arr = Array.isArray(value) ? value : [];
  return [0, 1, 2, 3].map((i) => (typeof arr[i] === 'string' ? (arr[i] as string) : ''));
}

export function YearPage() {
  const { year: yearParam = 'current' } = useParams();
  const year = yearParam === 'current' ? currentYearParam() : yearParam;
  const qc = useQueryClient();
  const [tab, setTab] = useState<YearTab>('plan');
  // 🖼️ Board tab = the vision board (shared store with Lifetime, same data).
  const { areas, update } = useVisionBoard();
  const photos = useVisionPhotos();

  /* ---------- yearly review (theme, top goal, quarters, wins, lessons) ---------- */
  const { data: yearlyReview } = useQuery<YearlyReview | null>({
    queryKey: ['yearly-review', year],
    queryFn: () => api.get(`/yearly-reviews/${year}`),
  });
  const [themeDraft, setThemeDraft] = useState('');
  const [topGoalDraft, setTopGoalDraft] = useState('');
  const [quartersDraft, setQuartersDraft] = useState(['', '', '', '']);
  const [myWins, setMyWins] = useState<string[]>([]);
  const [myLessons, setMyLessons] = useState<string[]>([]);
  const loadedYear = useRef<string | null>(null);

  useEffect(() => {
    loadedYear.current = null;
    setThemeDraft('');
    setTopGoalDraft('');
    setQuartersDraft(['', '', '', '']);
    setMyWins([]);
    setMyLessons([]);
  }, [year]);

  useEffect(() => {
    if (yearlyReview === undefined || loadedYear.current === year) return;
    loadedYear.current = year;
    setThemeDraft(yearlyReview?.theme ?? '');
    setTopGoalDraft(yearlyReview?.topGoal ?? '');
    setQuartersDraft(toQuarters(yearlyReview?.quarters));
    setMyWins(toStringArray(yearlyReview?.wins));
    setMyLessons(toStringArray(yearlyReview?.lessons));
  }, [year, yearlyReview]);

  const saveYearly = useMutation({
    mutationFn: (payload: { theme?: string; topGoal?: string; quarters?: string[]; wins?: string[]; lessons?: string[] }) =>
      api.put(`/yearly-reviews/${year}`, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['yearly-review', year] }),
    onError: () => {
      toast.error('Could not save year review');
      loadedYear.current = null;
      qc.invalidateQueries({ queryKey: ['yearly-review', year] });
    },
  });

  const saveTheme = useDebounced((theme: string) => saveYearly.mutate({ theme }), 700);
  const updateTheme = (value: string) => {
    setThemeDraft(value);
    saveTheme(value);
  };

  const saveTopGoal = useDebounced((topGoal: string) => saveYearly.mutate({ topGoal }), 700);
  const updateTopGoal = (value: string) => {
    setTopGoalDraft(value);
    saveTopGoal(value);
  };

  const saveQuarters = useDebounced((quarters: string[]) => saveYearly.mutate({ quarters }), 700);
  const updateQuarter = (index: number, value: string) => {
    const next = quartersDraft.map((q, i) => (i === index ? value : q));
    setQuartersDraft(next);
    saveQuarters(next);
  };

  const changeWins = (next: string[]) => {
    setMyWins(next);
    saveYearly.mutate({ wins: next });
  };
  const addWin = (text: string) => changeWins([...myWins, text]);
  const removeWin = (index: number) => changeWins(myWins.filter((_, i) => i !== index));
  const keepWin = (text: string) => {
    if (!myWins.includes(text)) changeWins([...myWins, text]);
  };

  const changeLessons = (next: string[]) => {
    setMyLessons(next);
    saveYearly.mutate({ lessons: next });
  };
  const addLesson = (text: string) => changeLessons([...myLessons, text]);
  const removeLesson = (index: number) => changeLessons(myLessons.filter((_, i) => i !== index));
  const keepLesson = (text: string) => {
    if (!myLessons.includes(text)) changeLessons([...myLessons, text]);
  };

  /* ---------- monthly reviews rolling up into the year ---------- */
  const from = `${year}-01`;
  const to = `${year}-12`;
  const { data: monthlyReviews = [] } = useQuery<MonthlyReview[]>({
    queryKey: ['monthly-reviews', 'year', year],
    queryFn: () => api.get(`/monthly-reviews?from=${from}&to=${to}`),
  });
  const monthTag = (month: string) => {
    const n = Number(month.slice(5, 7));
    const meta = MONTHS[n - 1];
    return `🌙 ${meta ? meta.name : month} ${year}`;
  };
  const monthWins: ReflectItem[] = monthlyReviews.flatMap((m) =>
    toStringArray(m.wins).map((text, i) => ({ text, tag: monthTag(m.month), key: `${m.id}-win-${i}` })),
  );
  const monthLessons: ReflectItem[] = monthlyReviews.flatMap((m) =>
    toStringArray(m.lessons).map((text, i) => ({ text, tag: monthTag(m.month), key: `${m.id}-lesson-${i}` })),
  );

  /* ---------- year goals (milestones with horizon=YEAR) ---------- */
  const msKey = ['milestones', 'year', year] as const;
  const {
    milestones,
    newMilestone,
    setNewMilestone,
    newColor,
    setNewColor,
    emojiOpen,
    setEmojiOpen,
    createMilestone,
    addMilestone,
    toggleMilestone,
    progressMilestone,
    renameMilestone,
    recolorMilestone,
    removeMilestone,
    moveMilestone,
    pickEmoji,
    milestonesDone,
  } = useMilestones({
    queryKey: msKey,
    listUrl: `/milestones?horizon=YEAR&periodDate=${year}-01-01`,
    createBody: { horizon: 'YEAR', periodDate: `${year}-01-01` },
  });

  /* ---------- year at a glance: monthly focus + milestone progress ---------- */
  const { data: monthMilestones = [] } = useQuery<Milestone[]>({
    queryKey: ['milestones', 'year-glance', year],
    queryFn: () => api.get(`/milestones?horizon=MONTH&from=${year}-01-01&to=${year}-12-31`),
  });
  const milestonesByMonth: Record<string, Milestone[]> = {};
  for (const ms of monthMilestones) {
    const key = ms.periodDate?.slice(0, 7);
    if (key) (milestonesByMonth[key] ??= []).push(ms);
  }
  const reviewsByMonth: Record<string, MonthlyReview> = {};
  for (const review of monthlyReviews) reviewsByMonth[review.month] = review;
  const monthsReviewed = monthlyReviews.filter((r) => (r.focus || '').trim() || toStringArray(r.wins).length > 0).length;

  const newColorSpec = colorById(newColor);

  return (
    <>
      <TopBar title={`Year · ${year}`} />
      <div className="content">
        <div className="page-header">
          <div>
            <div className="page-kicker page-kicker-plans"><Icon name="compass" size={13} strokeWidth={2.2} /> Year horizon</div>
            <h1 className="page-title">{year}</h1>
            <p className="page-subtitle">Set the theme and goals, keep the quarterly checkpoints, and reflect on the year.</p>
          </div>
          <div className="page-nav"><Link className="btn" to="/year/current">🌱 This year</Link></div>
        </div>

        <SectionTabs tabs={YEAR_TABS} active={tab} onChange={setTab} ariaLabel="Year sections" />

        <div className="stack">
          {tab === 'plan' && (
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title"><span className="emoji"><Icon name="target" size={15} strokeWidth={2.2} /></span> Plan</h2>
                  <p className="panel-sub">Saved automatically · emojis welcome ✨</p>
                </div>
                <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{milestonesDone}/{milestones.length} goals done</span>
              </div>

              <div className="field">
                <label>🌱 Year theme</label>
                <RichTextarea
                  singleLine
                  value={themeDraft}
                  onChange={updateTheme}
                  placeholder="One phrase for this year"
                  ariaLabel="Year theme"
                />
              </div>
              <div className="field">
                <label>🏔️ Top goal</label>
                <RichTextarea
                  singleLine
                  value={topGoalDraft}
                  onChange={updateTopGoal}
                  placeholder="What would make this year meaningful?"
                  ariaLabel="Top goal"
                />
              </div>

              <div className="section-label">🌟 Quarterly checkpoints</div>
              {QUARTERS.map((q, index) => (
                <div className="field" key={q.id}>
                  <label>{q.label}</label>
                  <RichTextarea
                    className="small"
                    value={quartersDraft[index] ?? ''}
                    onChange={(v) => updateQuarter(index, v)}
                    placeholder={`${q.id} focus and check-in…`}
                    ariaLabel={q.label}
                  />
                </div>
              ))}

              <div className="section-label">Year goals</div>
              <div className="todo-add">
                <input
                  type="text"
                  value={newMilestone}
                  aria-label="New year goal"
                  onChange={(e) => setNewMilestone(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') addMilestone();
                  }}
                  placeholder="Add a goal for the year… (emojis welcome 🏔️)"
                />
                <button
                  type="button"
                  className={`btn btn-small emoji-toggle ${emojiOpen ? 'open' : ''}`}
                  aria-label="Pick an emoji"
                  aria-expanded={emojiOpen}
                  title="Pick an emoji"
                  onClick={() => setEmojiOpen((v) => !v)}
                >
                  😊
                </button>
                <button
                  className="btn btn-primary btn-small"
                  onClick={addMilestone}
                  disabled={!newMilestone.trim() || createMilestone.isPending}
                >
                  + Add
                </button>
              </div>
              {emojiOpen && (
                <div className="emoji-picker" role="group" aria-label="Pick an emoji">
                  {EMOJI_CHOICES.map((emoji) => (
                    <button key={emoji} type="button" className="emoji-choice" onClick={() => pickEmoji(emoji)}>
                      {emoji}
                    </button>
                  ))}
                  <span className="muted" style={{ fontSize: 11, alignSelf: 'center' }}>…or type any emoji in the title</span>
                </div>
              )}
              <div className="color-pick-row">
                <span className="muted" style={{ fontSize: 12 }}>Box colour</span>
                {MILESTONE_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`color-swatch ${newColor === c.id ? 'active' : ''}`}
                    style={{ background: c.dot }}
                    title={c.label}
                    aria-label={`New goal colour: ${c.label}`}
                    aria-pressed={newColor === c.id}
                    onClick={() => setNewColor(c.id)}
                  />
                ))}
                <span className="color-preview" style={{ background: newColorSpec.bg }}>
                  Preview
                </span>
              </div>

              {milestones.length === 0 ? (
                <div className="empty-note">🏔️ No year goals yet. Add what you want to achieve this year and give it a colour.</div>
              ) : (
                <div className="milestone-list">
                  {milestones.map((ms, index) => (
                    <MilestoneRow
                      key={ms.id}
                      milestone={ms}
                      index={index}
                      total={milestones.length}
                      onToggle={() => toggleMilestone(ms)}
                      onProgress={() => progressMilestone(ms)}
                      onRename={(title) => renameMilestone(ms, title)}
                      onColor={(color) => recolorMilestone(ms, color)}
                      onMove={(direction) => moveMilestone(ms.id, direction)}
                      onDelete={() => removeMilestone(ms)}
                    />
                  ))}
                </div>
              )}
              <div className="muted" style={{ fontSize: 11.5, marginTop: 10 }}>
                Use ▲ ▼ to move goals up or down by priority · tap the colour dot on a box to recolour it.
              </div>
            </section>
          )}

          {tab === 'board' && <VisionBoardPanel areas={areas} update={update} photos={photos} />}

          {tab === 'reflect' && (
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title"><span className="emoji"><Icon name="pencil" size={15} strokeWidth={2.2} /></span> Reflect</h2>
                  <p className="panel-sub">Year in review — monthly wins &amp; lessons appear here automatically.</p>
                </div>
              </div>
              <div className="field">
                <label>🏆 Wins &amp; defining moments</label>
                <ReflectList
                  key={`${year}-wins`}
                  placeholder="Add a win from this year…"
                  items={myWins}
                  weekItems={monthWins}
                  onAdd={addWin}
                  onRemove={removeWin}
                  onKeep={keepWin}
                  emptyText="🏆 No wins yet — they’ll show up here from your monthly reviews, or add one now."
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>💡 Lessons</label>
                <ReflectList
                  key={`${year}-lessons`}
                  placeholder="Add a lesson from this year…"
                  items={myLessons}
                  weekItems={monthLessons}
                  onAdd={addLesson}
                  onRemove={removeLesson}
                  onKeep={keepLesson}
                  emptyText="💡 No lessons yet — monthly lessons flow in here, or add your own."
                />
              </div>
            </section>
          )}

          {tab === 'glance' && (
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title"><span className="emoji"><Icon name="calendar" size={15} strokeWidth={2.2} /></span> Year at a glance</h2>
                <p className="panel-sub">Every month of {year} — its focus and milestone progress.</p>
              </div>
              <div className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{monthsReviewed}/12 months with content</div>
            </div>
            <div className="grid-3">
              {MONTHS.map((m, i) => {
                const monthKey = toMonthKey(year, m.n);
                const review = reviewsByMonth[monthKey];
                const monthGoals = milestonesByMonth[monthKey] ?? [];
                const done = monthGoals.filter((ms) => ms.status === 'DONE').length;
                const focus = (review?.focus ?? '').trim();
                return (
                  <motion.div
                    key={monthKey}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.03 * i, duration: 0.25 }}
                    className="habit-card"
                    style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                  >
                    <div className="section-label" style={{ marginBottom: 0 }}>{m.emoji} {m.name}</div>
                    <div style={{ fontSize: 13, minHeight: 34 }}>
                      {focus ? renderRich(focus) : <span className="muted">No focus set yet.</span>}
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {monthGoals.length > 0 ? `${done}/${monthGoals.length} milestones done` : 'No milestones'}
                    </div>
                    <Link to={`/month/${monthKey}`} className="btn btn-small" style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                      Open month →
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          </section>
          )}
        </div>
      </div>
    </>
  );
}
