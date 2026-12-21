// Calendar colors and look (George, 2026-12-01: "allow the user to customize their color schemes and everything just
// like they would on google calendar"). Each agent picks a color for each kind of event, can paint one event its own
// color, and picks how blocks look (soft or solid) and how tall the hours are. Saved with their own events
// (dispatch-events-<agent>), so it follows them to any computer. Pure, tested in test/calColors.test.ts.
import type { CalItem } from './events';

/** The eleven Google Calendar colors, same names. */
export const PALETTE = [
  { id: 'tomato', name: 'Tomato', hex: '#d50000' },
  { id: 'flamingo', name: 'Flamingo', hex: '#e67c73' },
  { id: 'tangerine', name: 'Tangerine', hex: '#f4511e' },
  { id: 'banana', name: 'Banana', hex: '#f6bf26' },
  { id: 'sage', name: 'Sage', hex: '#33b679' },
  { id: 'basil', name: 'Basil', hex: '#0b8043' },
  { id: 'peacock', name: 'Peacock', hex: '#039be5' },
  { id: 'blueberry', name: 'Blueberry', hex: '#3f51b5' },
  { id: 'lavender', name: 'Lavender', hex: '#7986cb' },
  { id: 'grape', name: 'Grape', hex: '#8e24aa' },
  { id: 'graphite', name: 'Graphite', hex: '#616161' },
] as const;
export type ColorId = typeof PALETTE[number]['id'];
/** Google's own color numbers for its eleven colors (src/calendar/colors.ts PALETTE). */
export const GOOGLE_COLOR: Record<string, string> = { lavender: '1', sage: '2', grape: '3', flamingo: '4', banana: '5', tangerine: '6', peacock: '7', graphite: '8', blueberry: '9', basil: '10', tomato: '11' };

/** Every kind of thing on the calendar that can have its own color. */
export type ColorKind = 'appt' | 'confirmed' | 'callback' | 'followup' | 'sold' | 'presented' | 'noshow' | 'mine' | 'gcal' | 'team';
export const KIND_LABEL: Record<ColorKind, string> = {
  appt: 'Appointments', confirmed: 'Confirmed appointments', callback: 'Callbacks', followup: 'Follow-ups', sold: 'Sold',
  presented: 'Presented', noshow: 'No-shows', mine: 'My own events', gcal: 'Google Calendar events', team: 'Team calendar',
};
export const DEFAULT_KIND: Record<ColorKind, ColorId> = {
  appt: 'blueberry', confirmed: 'peacock', callback: 'flamingo', followup: 'graphite', sold: 'basil', presented: 'grape',
  noshow: 'tomato', mine: 'lavender', gcal: 'graphite', team: 'sage',
};
/** Ready-made sets, like Google's color themes: one click repaints every kind. */
export const SCHEMES: { id: string; name: string; kinds: Record<ColorKind, ColorId> }[] = [
  { id: 'classic', name: 'Classic', kinds: DEFAULT_KIND },
  { id: 'calm', name: 'Calm', kinds: { appt: 'peacock', confirmed: 'sage', callback: 'lavender', followup: 'graphite', sold: 'basil', presented: 'blueberry', noshow: 'flamingo', mine: 'graphite', gcal: 'graphite', team: 'lavender' } },
  { id: 'bold', name: 'Bold', kinds: { appt: 'tomato', confirmed: 'basil', callback: 'tangerine', followup: 'graphite', sold: 'sage', presented: 'grape', noshow: 'graphite', mine: 'blueberry', gcal: 'graphite', team: 'peacock' } },
  { id: 'warm', name: 'Warm', kinds: { appt: 'tangerine', confirmed: 'banana', callback: 'flamingo', followup: 'graphite', sold: 'basil', presented: 'grape', noshow: 'tomato', mine: 'lavender', gcal: 'graphite', team: 'sage' } },
];

export type BlockStyle = 'soft' | 'solid';
export type Density = 'comfy' | 'compact' | 'roomy';
export interface CalLook {
  kinds?: Partial<Record<ColorKind, ColorId>>;
  /** One event painted its own color: calendar key ('a' + contact id, 'c' + contact id, 'g' + Google id) → color. */
  events?: Record<string, ColorId>;
  /** Team calendar: a color per agent. */
  agents?: Record<string, ColorId>;
  style?: BlockStyle;
  density?: Density;
  /** Week starts on Monday (default) or Sunday. */
  weekStart?: 1 | 0;
  /** Minutes before an appointment to pop a reminder (default 10). */
  apptAlerts?: number[];
}

export const hexOf = (id: string | undefined): string => PALETTE.find(p => p.id === id)?.hex ?? PALETTE[7].hex;
export const kindColor = (look: CalLook | undefined, k: ColorKind): ColorId => look?.kinds?.[k] ?? DEFAULT_KIND[k];

/** Which color kind a calendar card is. */
export const colorKindOf = (it: Pick<CalItem, 'kind' | 'label'>): ColorKind => it.kind === 'appt' && it.label === 'Confirmed' ? 'confirmed' : it.kind;

/** The color a block shows: its own color if it has one, else its kind's. */
export function colorFor(look: CalLook | undefined, kind: ColorKind, key?: string, own?: string): string {
  const id = own ?? (key ? look?.events?.[key] : undefined) ?? kindColor(look, kind);
  return hexOf(id);
}

/** Team calendar: each agent keeps the same color (their pick, else the next color in order). */
export function agentColor(look: CalLook | undefined, agents: string[], id: string): string {
  const set = look?.agents?.[id];
  if (set) return hexOf(set);
  const order: ColorId[] = ['peacock', 'tangerine', 'sage', 'grape', 'flamingo', 'banana', 'blueberry', 'basil', 'lavender', 'tomato', 'graphite'];
  const i = Math.max(0, agents.indexOf(id));
  return hexOf(order[i % order.length]);
}

/** Pixel height of a half hour for each density. */
export const SLOT_HEIGHT: Record<Density, number> = { compact: 20, comfy: 26, roomy: 36 };

export const ALERT_CHOICES = [5, 10, 15, 30, 60, 120, 1440];
export const alertLabel = (m: number) => m >= 1440 ? `${m / 1440} day${m === 1440 ? '' : 's'} before` : m >= 60 ? `${m / 60} hour${m === 60 ? '' : 's'} before` : `${m} minutes before`;

/** Black or white text, whichever reads better on a solid block of this color. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62 ? '#1f1f1f' : '#ffffff';
}
