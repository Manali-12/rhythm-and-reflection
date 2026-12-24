import { useState } from 'react';
import { motion } from 'motion/react';
import { TopBar } from '../../components/TopBar';
import { SectionTabs } from '../../components/SectionTabs';
import { RichTextarea } from '../../components/RichTextarea';
import { CollagePanel, VisionBoardPanel, useLifetimeReflect, useVisionBoard, useVisionPhotos } from './VisionBoard';
import { Icon } from '../../components/Icon';

const LIFETIME_TABS = [
  { id: 'plan', icon: <Icon name="compass" size={14} strokeWidth={2.2} />, label: 'Plan' },
  { id: 'vision', icon: <Icon name="image" size={14} strokeWidth={2.2} />, label: 'Vision board' },
  { id: 'collage', icon: <Icon name="layers" size={14} strokeWidth={2.2} />, label: 'Collage' },
  { id: 'reflect', icon: <Icon name="pencil" size={14} strokeWidth={2.2} />, label: 'Reflect' },
  { id: 'milestones', icon: <Icon name="mountain" size={14} strokeWidth={2.2} />, label: 'Milestones' },
] as const;
type LifetimeTab = (typeof LIFETIME_TABS)[number]['id'];

const MILESTONE_CATEGORIES = [
  { emoji: '🏃', name: 'Fitness' },
  { emoji: '📚', name: 'Learning' },
  { emoji: '💼', name: 'Career' },
  { emoji: '🌱', name: 'Personal' },
];

export function LifetimePage() {
  const [tab, setTab] = useState<LifetimeTab>('plan');
  // One shared store for the vision fields — Plan and Vision board are two
  // views of the same saved data (the old component-state drafts are gone).
  const { areas, update } = useVisionBoard();
  const photos = useVisionPhotos();
  const { draft, setDraft } = useLifetimeReflect();

  return (
    <>
      <TopBar title="Lifetime" />
      <div className="content">
        <div className="page-header">
          <div>
            <div className="page-kicker page-kicker-plans"><Icon name="mountain" size={13} strokeWidth={2.2} /> Lifetime horizon</div>
            <h1 className="page-title">The long view</h1>
            <p className="page-subtitle">Life areas, values, long-term vision and major milestones.</p>
          </div>
        </div>

        <SectionTabs tabs={LIFETIME_TABS} active={tab} onChange={setTab} ariaLabel="Lifetime sections" />

        <div className="stack">
          {tab === 'plan' && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><span className="emoji"><Icon name="compass" size={15} strokeWidth={2.2} /></span> Plan</h2>
                <span className="muted" style={{ fontSize: 12 }}>Vision &amp; big goals · autosaved</span>
              </div>
              {areas.map((a) => (
                <div className="field" key={a.id}>
                  <label>{a.emoji} {a.name}{a.targetYear ? ` · by ${a.targetYear}` : ''}</label>
                  <RichTextarea
                    className="small"
                    value={a.intention}
                    onChange={(v) => update(a.id, { intention: v })}
                    placeholder={`Long-term intention for ${a.name.toLowerCase()}…`}
                    ariaLabel={a.name}
                  />
                </div>
              ))}
            </section>
          )}

          {tab === 'vision' && <VisionBoardPanel areas={areas} update={update} photos={photos} />}

          {tab === 'collage' && <CollagePanel areas={areas} photos={photos} />}

          {tab === 'reflect' && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title"><span className="emoji"><Icon name="journal" size={15} strokeWidth={2.2} /></span> Reflect</h2>
                <span className="muted" style={{ fontSize: 12 }}>Values &amp; legacy</span>
              </div>
              <div className="field"><label>🌟 Values I want to live by</label><RichTextarea value={draft('values')} onChange={setDraft('values')} placeholder="What matters most?" ariaLabel="Values I want to live by" /></div>
              <div className="field"><label>🕊️ Legacy / meaning</label><RichTextarea className="small" value={draft('legacy')} onChange={setDraft('legacy')} placeholder="What do you want your life to stand for?" ariaLabel="Legacy and meaning" /></div>
            </section>
          )}

          {tab === 'milestones' && (
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title"><span className="emoji"><Icon name="mountain" size={15} strokeWidth={2.2} /></span> Milestone timeline</h2>
                  <p className="panel-sub">Defining moments across categories.</p>
                </div>
                <button className="btn">+ Add milestone</button>
              </div>
              <div className="grid-3">
                {MILESTONE_CATEGORIES.map((c, i) => (
                  <motion.div
                    key={c.name}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.04 * i, duration: 0.25 }}
                    className="habit-card"
                  >
                    <div className="section-label" style={{ marginBottom: 6 }}>{c.emoji} {c.name}</div>
                    <div className="muted" style={{ fontSize: 13 }}>No milestones yet.</div>
                  </motion.div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
