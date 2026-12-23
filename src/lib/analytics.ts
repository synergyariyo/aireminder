import type { Checkin } from '../types';
import { addDays, dayKey, startOfWeek } from './date';

export interface MonthRow {
  key: string;
  label: string;
  checkins: number;
  activeDays: number;
  /** Days counted in the month so far (today's month stops at today). */
  days: number;
  percent: number;
}

/** Last N months of check-ins, oldest first. Used by the Pro analytics card. */
export function monthlyReport(checkins: Checkin[], now: Date = new Date(), months = 6): MonthRow[] {
  const out: MonthRow[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const first = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`;
    const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const days = i === 0 ? now.getDate() : lastDay;
    const picked = checkins.filter((c) => c.date.slice(0, 7) === key);
    const activeDays = new Set(picked.map((c) => c.date)).size;
    out.push({
      key,
      label: first.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      checkins: picked.length,
      activeDays,
      days,
      percent: days ? Math.round((activeDays / days) * 100) : 0,
    });
  }
  return out;
}

export interface HeatDay {
  key: string;
  count: number;
  level: 0 | 1 | 2 | 3;
  isToday: boolean;
  isFuture: boolean;
}

/** Day cells for the last N weeks (weeks run Monday to Sunday). */
export function streakHeatmap(checkins: Checkin[], now: Date = new Date(), weeks = 12): HeatDay[] {
  const counts = new Map<string, number>();
  for (const c of checkins) counts.set(c.date, (counts.get(c.date) || 0) + 1);
  const today = dayKey(now);
  const start = startOfWeek(addDays(now, -(weeks - 1) * 7));
  const out: HeatDay[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const key = dayKey(addDays(start, i));
    const count = counts.get(key) || 0;
    const level: HeatDay['level'] = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
    out.push({ key, count, level, isToday: key === today, isFuture: key > today });
  }
  return out;
}
