import { useRef, useState, type CSSProperties } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RichTextarea } from '../../components/RichTextarea';
import { useSaveSetting, useSettings, type AppSettings, type VisionArea } from '../../api/settings';
import { useDebounced } from '../../hooks/useDebounced';

/* ------------------------------------------------------------------ defaults */

/** The 6 life areas the board starts with (users can rename/recolor/emoji them). */
export const DEFAULT_VISION: VisionArea[] = [
  { id: 'health', emoji: '💪', name: 'Health & vitality', color: '#4f8a5c', targetYear: null, intention: '' },
  { id: 'mind', emoji: '🧠', name: 'Learning & mind', color: '#3f7fc4', targetYear: null, intention: '' },
  { id: 'work', emoji: '🚀', name: 'Work & contribution', color: '#d97757', targetYear: null, intention: '' },
  { id: 'people', emoji: '🤝', name: 'Relationships', color: '#c85f86', targetYear: null, intention: '' },
  { id: 'home', emoji: '🏡', name: 'Home & environment', color: '#b08968', targetYear: null, intention: '' },
  { id: 'legacy', emoji: '🕊️', name: 'Meaning & legacy', color: '#7a63c9', targetYear: null, intention: '' },
];

const EMOJI_CHOICES = [
  '💪', '🧠', '🚀', '🤝', '🏡', '🕊️', '🌈', '⭐', '🔥', '🎨',
  '🌱', '💰', '❤️', '🎯', '📚', '✈️', '🧘', '🎓', '🏠', '👨‍👩‍👧',
];
const COLORS = ['#4f8a5c', '#3f7fc4', '#d97757', '#c85f86', '#7a63c9', '#b08968', '#2f9e8f', '#e0a83c'];

/* ------------------------------------------------------------------ persistence */

/**
 * Shared settings-object store: local state wins immediately (optimistic),
 * a 700ms-debounced whole-object save follows, rollback + refetch on error.
 * Both the Vision board and the Plan/Reflect fields use this so edits made
 * seconds apart in different fields never overwrite each other.
 */
function usePersistedSettingObject<K extends 'visionBoard' | 'lifetimeReflect', T extends object>(key: K, fallback: T) {
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const save = useSaveSetting();

  const [local, setLocal] = useState<T | null>(null);
  const pending = useRef<T | null>(null);

  const stored = (settings?.[key] as T | undefined) ?? fallback;
  const value = local ?? stored;

  const flush = useDebounced(() => {
    const next = pending.current;
    pending.current = null;
    if (!next) return;
    save.mutate(
      { key, value: next },
      {
        onError: () => {
          qc.invalidateQueries({ queryKey: ['settings'] });
          toast.error('Could not save — check your connection');
        },
      },
    );
  }, 700);

  const set = (updater: (prev: T) => T) => {
    const next = updater(value);
    setLocal(next);
    pending.current = next;
    flush();
  };

  return { value, set };
}

/** 🖼️ Vision board areas (also powers the 🧭 Plan tab's text fields). */
export function useVisionBoard() {
  const { value, set } = usePersistedSettingObject('visionBoard', DEFAULT_VISION);
  const areas = Array.isArray(value) && value.length > 0 ? value : DEFAULT_VISION;
  const update = (id: string, patch: Partial<VisionArea>) =>
    set((prev) => (Array.isArray(prev) ? prev.map((a) => (a.id === id ? { ...a, ...patch } : a)) : DEFAULT_VISION));
  return { areas, update };
}

/** 💭 Reflect tab fields (values / legacy) — same store pattern, own key. */
export function useLifetimeReflect() {
  const { value, set } = usePersistedSettingObject('lifetimeReflect', { values: '', legacy: '' });
  const draft = (k: 'values' | 'legacy') => value[k] ?? '';
  const setDraft = (k: 'values' | 'legacy') => (v: string) => set((prev) => ({ ...prev, [k]: v }));
  return { draft, setDraft };
}

/* ------------------------------------------------------------------ board UI */

export function VisionBoardPanel({ areas, update }: { areas: VisionArea[]; update: (id: string, patch: Partial<VisionArea>) => void }) {
  const [emojiFor, setEmojiFor] = useState<string | null>(null);

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title"><span className="emoji">🖼️</span> Vision board</h2>
          <p className="panel-sub">Colour-coded life areas with a target year — tap the emoji or a swatch to personalise. Saved to your account.</p>
        </div>
        <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{areas.length} areas</span>
      </div>

      <div className="vb-grid">
        {areas.map((a) => (
          <div className="vb-card" key={a.id} style={{ '--vb-accent': a.color } as CSSProperties}>
            <div className="vb-head">
              <button
                type="button"
                className="vb-emoji"
                aria-label={`Change the emoji for ${a.name}`}
                onClick={() => setEmojiFor((cur) => (cur === a.id ? null : a.id))}
              >
                {a.emoji}
              </button>
              <input
                className="vb-name"
                value={a.name}
                maxLength={60}
                aria-label="Area name"
                onChange={(e) => update(a.id, { name: e.target.value })}
              />
              <input
                className="vb-year"
                type="number"
                min={2020}
                max={2100}
                placeholder="Year"
                aria-label={`Target year for ${a.name}`}
                value={a.targetYear ?? ''}
                onChange={(e) => update(a.id, { targetYear: e.target.value === '' ? null : Number(e.target.value) })}
              />
            </div>

            {emojiFor === a.id && (
              <>
                <button type="button" className="vb-pop-backdrop" aria-label="Close emoji picker" onClick={() => setEmojiFor(null)} />
                <div className="vb-pop" role="listbox" aria-label="Pick an emoji">
                  {EMOJI_CHOICES.map((e) => (
                    <button
                      type="button"
                      key={e}
                      className={`vb-pop-opt ${e === a.emoji ? 'on' : ''}`}
                      onClick={() => {
                        update(a.id, { emoji: e });
                        setEmojiFor(null);
                      }}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="vb-body">
              <div className="vb-accent-bar" />
              <RichTextarea
                className="small vb-intention"
                value={a.intention}
                onChange={(v) => update(a.id, { intention: v })}
                placeholder={`Long-term intention for ${a.name.toLowerCase()}…`}
                ariaLabel={`${a.name} intention`}
              />
            </div>

            <div className="vb-swatches" role="group" aria-label={`Colours for ${a.name}`}>
              {COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`vb-swatch ${a.color === c ? 'on' : ''}`}
                  style={{ background: c }}
                  aria-label={`Set colour`}
                  onClick={() => update(a.id, { color: c })}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Type re-export so consumers don't need the settings module for board props. */
export type { VisionArea, AppSettings };
