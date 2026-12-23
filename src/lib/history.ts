import type { Checkin, Goal } from '../types';
import type { SentReminder } from './cloud';
import { addDays, dayKey, hhmm, parseDay } from './date';

export interface HistoryRow {
  key: string;
  title: string;
  /** Time of day, format HH:MM. Empty when it is not known. */
  time: string;
  /** True for a reminder that was sent. False for a goal the user answered without a reminder. */
  reminded: boolean;
  answered: boolean;
}

export interface HistoryDay {
  date: string;
  label: string;
  rows: HistoryRow[];
}

function dayLabel(date: string, now: Date): string {
  if (date === dayKey(now)) return 'Today';
  if (date === dayKey(addDays(now, -1))) return 'Yesterday';
  const d = parseDay(date);
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-US', sameYear ? { weekday: 'short', month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Group sent reminders and answered goals by day. Newest day first. */
export function buildHistoryDays(
  sent: SentReminder[],
  goals: Goal[],
  checkins: Checkin[],
  now: Date = new Date()
): HistoryDay[] {
  const titles = new Map(goals.map((g) => [g.id, g.title]));
  const answered = new Set(checkins.map((c) => `${c.goalId}|${c.date}`));
  const byDay = new Map<string, HistoryRow[]>();
  const seen = new Set<string>();

  const add = (date: string, row: HistoryRow) => {
    if (seen.has(row.key)) return;
    seen.add(row.key);
    const list = byDay.get(date);
    if (list) list.push(row);
    else byDay.set(date, [row]);
  };

  for (const s of [...sent].sort((a, b) => a.at - b.at)) {
    const pair = `${s.goalId}|${s.date}`;
    add(s.date, {
      key: pair,
      title: s.title || titles.get(s.goalId) || 'Goal',
      time: s.at > 0 ? hhmm(new Date(s.at)) : '',
      reminded: true,
      answered: answered.has(pair),
    });
  }

  for (const c of checkins) {
    const pair = `${c.goalId}|${c.date}`;
    add(c.date, {
      key: pair,
      title: titles.get(c.goalId) || 'Goal',
      time: typeof c.ts === 'number' && c.ts > 0 ? hhmm(new Date(c.ts)) : '',
      reminded: false,
      answered: true,
    });
  }

  const days: HistoryDay[] = [];
  for (const [date, rows] of byDay) {
    rows.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
    days.push({ date, label: dayLabel(date, now), rows });
  }
  days.sort((a, b) => b.date.localeCompare(a.date));
  return days;
}

/** Simple streak count: days in a row with at least one answered goal. */
export function answerStreaks(checkins: Checkin[], now: Date = new Date()): { current: number; best: number } {
  const dates = [...new Set(checkins.map((c) => c.date))].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const d of dates) {
    const cur = parseDay(d);
    if (prev && Math.round((cur.getTime() - prev.getTime()) / 86400000) === 1) run++;
    else run = 1;
    if (run > best) best = run;
    prev = cur;
  }

  const set = new Set(dates);
  let d = new Date(now);
  if (!set.has(dayKey(d))) d = addDays(d, -1);
  let current = 0;
  while (set.has(dayKey(d))) {
    current++;
    d = addDays(d, -1);
  }
  return { current, best: Math.max(best, current) };
}
