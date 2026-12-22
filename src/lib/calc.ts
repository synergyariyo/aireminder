import type { Checkin, Goal } from '../types';
import { addDays, dayKey, parseDay, startOfWeek, weekKey } from './date';
import { TIME_SLOT_ORDER, goalTimeOfDay } from './util';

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

/** Length of one repeat period, in days, for the non-daily/weekly cadences. */
export function periodDays(goal: Goal): number {
 if (goal.cadence === 'monthly') return 30;
 if (goal.cadence === 'yearly') return 365;
 if (goal.cadence === 'every10years') return 3650;
 if (goal.cadence === 'custom') return Math.max(1, goal.intervalDays || 7);
 return 1;
}

function monthKey(d: Date): string {
 return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Index of the current period, counted from the goal start date. */
function periodIndex(goal: Goal, d: Date): number {
 return Math.floor(diffDays(new Date(goal.createdAt), d) / periodDays(goal));
}

export function goalDoneNow(goal: Goal, checkins: Checkin[], now: Date = new Date()): boolean {
 const mine = checkins.filter((c) => c.goalId === goal.id);
 switch (goal.cadence) {
 case 'daily':
 return mine.some((c) => c.date === dayKey(now));
 case 'weekly':
 return mine.some((c) => weekKey(parseDay(c.date)) === weekKey(now));
 case 'monthly':
 return mine.some((c) => monthKey(parseDay(c.date)) === monthKey(now));
 case 'yearly':
 return mine.some((c) => parseDay(c.date).getFullYear() === now.getFullYear());
 case 'every10years':
 return mine.some((c) => periodIndex(goal, parseDay(c.date)) === periodIndex(goal, now));
 case 'custom': {
 const back = periodDays(goal);
 const start = dayKey(addDays(now, -back));
 return mine.some((c) => c.date >= start && c.date <= dayKey(now));
 }
 default:
 return mine.length > 0;
 }
}

export function goalProgress(goal: Goal, checkins: Checkin[], now: Date = new Date()): GoalProgress {
  const mine = checkins.filter((c) => c.goalId === goal.id);
  const doneToday = goalDoneNow(goal, checkins, now);

   if (goal.cadence === 'once') {
 const done = mine.length > 0;
 return { percent: done ? 100 : 0, doneToday: done, streak: 0, total: mine.length };
 }

 if (goal.cadence === 'monthly' || goal.cadence === 'yearly' || goal.cadence === 'every10years' || goal.cadence === 'custom') {
 const span = periodDays(goal);
 const cap = goal.cadence === 'custom' ? 30 : goal.cadence === 'monthly' ? 12 : goal.cadence === 'yearly' ? 10 : 3;
 const elapsed = Math.max(1, Math.floor(diffDays(new Date(goal.createdAt), now) / span) + 1);
 const window = Math.min(cap, elapsed);
 const nowIndex = periodIndex(goal, now);
 const doneIndexes = new Set(mine.map((c) => periodIndex(goal, parseDay(c.date))));
 let doneInWindow = 0;
 for (let i = Math.max(0, nowIndex - window + 1); i <= nowIndex; i++) {
 if (doneIndexes.has(i)) doneInWindow++;
 }
 const percent = Math.min(100, Math.round((doneInWindow / window) * 100));
 return { percent, doneToday, streak: 0, total: mine.length };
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

/** Milestone progress for a goal: how many are done and how many remain. */
export function milestoneProgress(goal: Goal): { done: number; total: number; percent: number } {
 const list = goal.milestones || [];
 const done = list.filter((m) => m.done).length;
 return { done, total: list.length, percent: list.length ? Math.round((done / list.length) * 100) : 0 };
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

/** Goals shown in the "Today's focus" checklist: daily goals and open one-time or custom goals. */
export function todayItems(goals: Goal[], checkins: Checkin[], now: Date = new Date()): TodayItem[] {
 const items = goals
 .filter((g) => !g.archived)
 .filter((g) => g.cadence === 'daily' || ((g.cadence === 'once' || g.cadence === 'custom') && !goalDoneNow(g, checkins, now)))
    .map((g) => ({ goal: g, done: goalDoneNow(g, checkins, now) }));
  // Show morning goals first, then afternoon, evening and long-term. Order inside a part of the day stays as the user set it.
  const sorted = [...items].sort(
    (a, b) => TIME_SLOT_ORDER.indexOf(goalTimeOfDay(a.goal)) - TIME_SLOT_ORDER.indexOf(goalTimeOfDay(b.goal))
  );
  return [...sorted.filter((i) => !i.done), ...sorted.filter((i) => i.done)];
}

export function weeklyItems(goals: Goal[], checkins: Checkin[], now: Date = new Date()): TodayItem[] {
  const items = goals
    .filter((g) => !g.archived && g.cadence === 'weekly')
    .map((g) => ({ goal: g, done: goalDoneNow(g, checkins, now) }));
  return [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
}
