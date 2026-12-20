import type { Checkin, Goal } from '../types';
import { addDays, dayKey, parseDay, startOfWeek, weekKey } from './date';

export interface GoalProgress {
  percent: number;
  doneToday: boolean;
  streak: number;
  total: number;
}

export interface TodayItem {
  goal: Goal;
  done: boolean;
}

export interface DayActivity {
  key: string;
  label: string;
  count: number;
  isToday: boolean;
}

const DAY_MS = 86400000;

function diffDays(a: Date, b: Date): number {
  const A = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const B = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((A - B) / DAY_MS);
}

export function goalDoneNow(goal: Goal, checkins: Checkin[], now: Date = new Date()): boolean {
  const mine = checkins.filter((c) => c.goalId === goal.id);
  if (goal.cadence === 'daily') return mine.some((c) => c.date === dayKey(now));
  if (goal.cadence === 'weekly') return mine.some((c) => weekKey(parseDay(c.date)) === weekKey(now));
  return mine.length > 0;
}

export function goalProgress(goal: Goal, checkins: Checkin[], now: Date = new Date()): GoalProgress {
  const mine = checkins.filter((c) => c.goalId === goal.id);
  const doneToday = goalDoneNow(goal, checkins, now);

  if (goal.cadence === 'once') {
    const done = mine.length > 0;
    return { percent: done ? 100 : 0, doneToday: done, streak: 0, total: mine.length };
  }

  if (goal.cadence === 'daily') {
    const since = Math.max(0, diffDays(now, new Date(goal.createdAt)));
    const windowDays = Math.min(30, since + 1);
    const startKey = dayKey(addDays(now, -(windowDays - 1)));
    const todayKey = dayKey(now);
    const doneDays = new Set(mine.map((c) => c.date).filter((d) => d >= startKey && d <= todayKey));
    const percent = Math.min(100, Math.round((doneDays.size / windowDays) * 100));

    const all = new Set(mine.map((c) => c.date));
    let d = new Date(now);
    let streak = 0;
    if (!all.has(dayKey(d))) d = addDays(d, -1);
    while (all.has(dayKey(d))) {
      streak++;
      d = addDays(d, -1);
    }
    return { percent, doneToday, streak, total: mine.length };
  }

  // weekly
  const firstWeek = startOfWeek(new Date(goal.createdAt));
  const thisWeek = startOfWeek(now);
  const weeks = Math.max(1, Math.round((thisWeek.getTime() - firstWeek.getTime()) / (7 * DAY_MS)) + 1);
  const windowWeeks = Math.min(12, weeks);
  const startWeek = addDays(thisWeek, -7 * (windowWeeks - 1));
  const doneWeeks = new Set(
    mine.map((c) => weekKey(parseDay(c.date))).filter((w) => w >= dayKey(startWeek) && w <= weekKey(now))
  );
  const percent = Math.min(100, Math.round((doneWeeks.size / windowWeeks) * 100));
  return { percent, doneToday, streak: 0, total: mine.length };
}

export function dayStreak(checkins: Checkin[], now: Date = new Date()): number {
  const set = new Set(checkins.map((c) => c.date));
  let d = new Date(now);
  let streak = 0;
  if (!set.has(dayKey(d))) d = addDays(d, -1);
  while (set.has(dayKey(d))) {
    streak++;
    d = addDays(d, -1);
  }
  return streak;
}

export function weekCheckinCount(checkins: Checkin[], now: Date = new Date()): number {
  const wk = weekKey(now);
  return checkins.filter((c) => weekKey(parseDay(c.date)) === wk).length;
}

export function activity14(checkins: Checkin[], now: Date = new Date()): DayActivity[] {
  const counts = new Map<string, number>();
  for (const c of checkins) counts.set(c.date, (counts.get(c.date) || 0) + 1);
  const out: DayActivity[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(now, -i);
    const k = dayKey(d);
    out.push({
      key: k,
      label: d.toLocaleDateString('en-US', { weekday: 'narrow' }),
      count: counts.get(k) || 0,
      isToday: i === 0,
    });
  }
  return out;
}

/** Goals shown in the "Today's focus" checklist: daily goals and open one-time goals. */
export function todayItems(goals: Goal[], checkins: Checkin[], now: Date = new Date()): TodayItem[] {
  const items = goals
    .filter((g) => !g.archived)
    .filter((g) => g.cadence === 'daily' || (g.cadence === 'once' && !goalDoneNow(g, checkins, now)))
    .map((g) => ({ goal: g, done: goalDoneNow(g, checkins, now) }));
  return [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
}

export function weeklyItems(goals: Goal[], checkins: Checkin[], now: Date = new Date()): TodayItem[] {
  const items = goals
    .filter((g) => !g.archived && g.cadence === 'weekly')
    .map((g) => ({ goal: g, done: goalDoneNow(g, checkins, now) }));
  return [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
}
