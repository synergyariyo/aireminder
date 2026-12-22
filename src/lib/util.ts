import type { Cadence, Category, Goal, TimeSlot } from '../types';

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export const CATEGORY_COLORS: Record<Category, string> = {
  Business: '#4f46e5',
  Health: '#10b981',
  Faith: '#f59e0b',
  Learning: '#0ea5e9',
  Finance: '#8b5cf6',
  Personal: '#ec4899',
};

export const TIME_SLOT_ORDER: TimeSlot[] = ['morning', 'afternoon', 'evening', 'longterm'];

export const TIME_SLOT_LABEL: Record<TimeSlot, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  longterm: 'Long-term',
};

/** Pick a part of the day from the reminder time, the repeat and words in the title. */
export function inferTimeOfDay(title: string, targetTime?: string, cadence?: Cadence): TimeSlot {
  if (cadence === 'yearly' || cadence === 'every10years') return 'longterm';
  const t = (title || '').toLowerCase();
  if (/\byear\b|\blong[\s-]?term\b|\b10[\s-]?year\b/.test(t)) return 'longterm';
  if (targetTime && /^\d{2}:\d{2}$/.test(targetTime)) {
    const h = Number(targetTime.slice(0, 2));
    if (h < 12) return 'morning';
    if (h < 17) return 'afternoon';
    return 'evening';
  }
  if (/\bsleep\b|\bdinner\b|\bnight\b|\bevening\b|\breview\b|\bplanning\b|\bwind down\b|\bdiscipleship\b|\bsoul winning\b|\beducation\b|\bstudy\b/.test(t)) return 'evening';
  if (/\blunch\b|\bafternoon\b|\bclients?\b|\bbusiness\b|\bnoon\b/.test(t)) return 'afternoon';
  if (/\bmorning\b|\bwake\b|\bbreakfast\b|\bexercise\b|\bjog\b|\bbath\b|\bfreshen\b|\bshower\b|\bdevotion/.test(t)) return 'morning';
  return 'morning';
}

/** The saved part of the day, or a guess when an old goal has none. */
export function goalTimeOfDay(g: Goal): TimeSlot {
  return g.timeOfDay || inferTimeOfDay(g.title, g.targetTime, g.cadence);
}

export const CADENCE_LABEL: Record<string, string> = {
 daily: 'Every day',
 weekly: 'Every week',
 monthly: 'Every month',
 yearly: 'Every year',
 every10years: 'Every 10 years',
 custom: 'Custom repeat',
 once: 'One-time',
};

/** What "done" covers for each cadence. */
export const CADENCE_SPAN: Record<string, string> = {
 daily: 'today',
 weekly: 'this week',
 monthly: 'this month',
 yearly: 'this year',
 every10years: 'in this 10-year period',
 custom: 'for this period',
 once: 'already',
};
