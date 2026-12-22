/**
 * The six daily moods — each is a COLOUR, so a range of days can be rendered
 * as colour shades (the Insights → 🎨 Moods river/calendar).
 *
 * Stored in `daily_entries.mood` as the id; optional free text in `moodNote`.
 * Shared by the Day page picker and the Insights moods tab.
 */
export type MoodId = 'sunny' | 'calm' | 'tense' | 'low' | 'reflective' | 'foggy';

export type Mood = {
  id: MoodId;
  emoji: string;
  label: string;
  /** Shade used for chips, calendar cells and the mood river. */
  color: string;
  blurb: string;
};

export const MOODS: Mood[] = [
  { id: 'sunny', emoji: '🌞', label: 'Sunny', color: '#f2c94c', blurb: 'Bright & energised' },
  { id: 'calm', emoji: '😌', label: 'Calm', color: '#6fcf97', blurb: 'Steady & at ease' },
  { id: 'tense', emoji: '😖', label: 'Tense', color: '#eb6b5d', blurb: 'Wired & pressured' },
  { id: 'low', emoji: '😔', label: 'Low', color: '#6f9fd8', blurb: 'Heavy & drained' },
  { id: 'reflective', emoji: '🌙', label: 'Reflective', color: '#a78bd9', blurb: 'Quiet & inward' },
  { id: 'foggy', emoji: '🌫️', label: 'Foggy', color: '#b0aba2', blurb: 'Blurred & unfocused' },
];

export const MOOD_BY_ID: Record<string, Mood> = Object.fromEntries(MOODS.map((m) => [m.id, m]));

/** Colour for a stored mood id (unknown/legacy ids → null, rendered as neutral). */
export function moodColor(id: string | null | undefined): string | null {
  if (!id) return null;
  return MOOD_BY_ID[id]?.color ?? null;
}

export function moodOf(id: string | null | undefined): Mood | null {
  if (!id) return null;
  return MOOD_BY_ID[id] ?? null;
}
