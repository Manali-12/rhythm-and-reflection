import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

export type HorizonId = 'home' | 'day' | 'week' | 'month' | 'year' | 'lifetime' | 'insights' | 'gallery' | 'journal' | 'settings';

export type HorizonIcons = Partial<Record<HorizonId, string>>;

/** The six mood themes — each is a ~7-colour palette with a graded background and translucent sections. */
export const THEME_IDS = ['cream', 'dawn', 'ocean', 'forest', 'lavender', 'rose'] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export type AppSettings = {
  /** `YYYY-MM-DD` — powers the happy-birthday greeting on the home page. */
  birthday?: string;
  horizonIcons?: HorizonIcons;
  /** Active mood theme id; applied as `data-theme` on `<html>`. */
  theme?: ThemeId;
  /** Which dashboard counter widgets are shown on Home (ids from `CounterWidgets.tsx`, display order). */
  widgets?: string[];
  /** Today's quote/joke, fetched at most once per calendar day (`date` = `YYYY-MM-DD`). */
  dailySpark?: DailySpark;
  /** ⭐-favorited quotes/jokes (newest first, capped in the UI at 100). */
  savedSparks?: SavedSpark[];
  /** 🖼️ Lifetime → Vision board: one card per life area (emoji, colour, target year, intention). */
  visionBoard?: VisionArea[];
  /** 🖼️ Vision board photo collages: areaId → up to 4 compressed JPEG data-URLs. */
  visionPhotos?: Record<string, string[]>;
  /** 💭 Lifetime → Reflect tab text (was local draft-only before). */
  lifetimeReflect?: { values?: string; legacy?: string };
};

/** One card on the Lifetime → Vision board. */
export type VisionArea = {
  id: string;
  emoji: string;
  name: string;
  color: string;
  targetYear?: number | null;
  intention: string;
  /** ✅ "Already accomplished" — its photos flow into the Collage tab. */
  done?: boolean;
};

export type SparkKind = 'quote' | 'joke';
export type DailySpark = { date: string; kind: SparkKind; text: string; by: string };
export type SavedSpark = DailySpark & { savedAt: string };

/** Picker metadata: display name + the palette's three gradient stops (for the preview strip). */
export const THEMES: { id: ThemeId; name: string; emoji: string; stops: [string, string, string] }[] = [
  { id: 'cream', name: 'Cream', emoji: '🥛', stops: ['#fbf9f5', '#f6f1e9', '#f1eadd'] },
  { id: 'dawn', name: 'Dawn', emoji: '🌅', stops: ['#fff4ea', '#ffe6d4', '#ffdcd0'] },
  { id: 'ocean', name: 'Ocean', emoji: '🌊', stops: ['#f0f8ff', '#dcefff', '#cfe4ff'] },
  { id: 'forest', name: 'Forest', emoji: '🌲', stops: ['#f1f8f0', '#dceedd', '#cfe6d3'] },
  { id: 'lavender', name: 'Lavender', emoji: '💜', stops: ['#f5f1fd', '#e7def9', '#ddd2f6'] },
  { id: 'rose', name: 'Rose', emoji: '🌹', stops: ['#fff1f5', '#ffe1ea', '#ffd3e0'] },
];

/** Fallback emoji when the user hasn't customised one. */
export const DEFAULT_HORIZON_ICONS: Record<HorizonId, string> = {
  home: '🏠',
  day: '☀️',
  week: '🗓️',
  month: '🌙',
  year: '🌱',
  lifetime: '♾️',
  insights: '📊',
  gallery: '📷',
  journal: '📓',
  settings: '⚙️',
};

export function useSettings() {
  return useQuery<AppSettings>({
    queryKey: ['settings'],
    queryFn: () => api.get('/settings'),
  });
}

/** Merges stored overrides over the defaults. */
export function useHorizonIcons(): Record<HorizonId, string> {
  const { data } = useSettings();
  return { ...DEFAULT_HORIZON_ICONS, ...(data?.horizonIcons ?? {}) };
}

export function useSaveSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, value }: { key: keyof AppSettings; value: unknown }) =>
      api.put(`/settings/${key}`, { value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }),
  });
}
