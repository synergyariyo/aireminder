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

function checkinProgress(goal: Goal, checkins: Checkin[], now: Date = new Date()): GoalProgress {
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

/**
 * Progress for a goal card and reports. When a goal has milestones, its percentage
 * follows the milestones: 2 of 4 done shows 50%. Without milestones it follows check-ins.
 */
export function goalProgress(goal: Goal, checkins: Checkin[], now: Date = new Date()): GoalProgress {
  const p = checkinProgress(goal, checkins, now);
  const m = milestoneProgress(goal);
  return m.total > 0 ? { ...p, percent: m.percent } : p;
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
  // Morning first, then afternoon, evening and long-term. Inside a part of the day,
  // a goal with a reminder time comes in time order. Done goals keep their place.
  const order = (a: TodayItem, b: TodayItem) => {
    const bySlot = TIME_SLOT_ORDER.indexOf(goalTimeOfDay(a.goal)) - TIME_SLOT_ORDER.indexOf(goalTimeOfDay(b.goal));
    if (bySlot !== 0) return bySlot;
    const ta = a.goal.targetTime || '99:99';
    const tb = b.goal.targetTime || '99:99';
    return ta.localeCompare(tb);
  };
  return [...items].sort(order);
}

export type RangeKey = '30m' | '24h' | '7d' | '14d' | '30d' | '1y' | '10y' | 'all' | 'custom';

export interface ReportBucket {
  key: string;
  label: string;
  count: number;
  isNow: boolean;
}

export interface ReportData {
  total: number;
  activeDays: number;
  topGoal: { title: string; count: number } | null;
  buckets: ReportBucket[];
}

const HOUR_MS = 3600000;

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function startOfHour(d: Date): Date {
  const x = new Date(d);
  x.setMinutes(0, 0, 0);
  return x;
}

function finishReport(goals: Goal[], picked: Checkin[], buckets: ReportBucket[]): ReportData {
  const activeDays = new Set(picked.map((c) => c.date)).size;
  const byGoal = new Map<string, number>();
  for (const c of picked) byGoal.set(c.goalId, (byGoal.get(c.goalId) || 0) + 1);
  let topGoal: ReportData['topGoal'] = null;
  let best = 0;
  for (const [id, count] of byGoal) {
    if (count > best) {
      best = count;
      topGoal = { title: goals.find((g) => g.id === id)?.title || 'Goal', count };
    }
  }
  return { total: picked.length, activeDays, topGoal, buckets };
}

/** Build a report for the chosen time window: totals, top goal and chart bars. */
export function buildReport(
  goals: Goal[],
  checkins: Checkin[],
  now: Date,
  range: RangeKey,
  customStart?: string,
  customEnd?: string
): ReportData {
  const today = dayKey(now);
  const nowMs = now.getTime();

  // Short windows use the exact check-in time stamp.
  if (range === '30m' || range === '24h') {
    const startMs = nowMs - (range === '30m' ? 30 * 60000 : 24 * HOUR_MS);
    const picked = checkins.filter((c) => {
      if (typeof c.ts === 'number') return c.ts >= startMs && c.ts <= nowMs;
      // Old check-ins have no time stamp. Today always counts for the 24-hour window.
      return range === '24h' && c.date === today;
    });
    const buckets: ReportBucket[] = [];
    if (range === '30m') {
      for (let i = 0; i < 6; i++) {
        const from = nowMs - 30 * 60000 + i * 5 * 60000;
        const to = from + 5 * 60000;
        const d = new Date(from);
        buckets.push({
          key: `30m-${i}`,
          label: String(d.getMinutes()).padStart(2, '0'),
          count: picked.filter((c) => typeof c.ts === 'number' && c.ts >= from && (i === 5 ? c.ts <= to : c.ts < to)).length,
          isNow: i === 5,
        });
      }
    } else {
      const lastHour = startOfHour(now);
      for (let i = 0; i < 24; i++) {
        const from = lastHour.getTime() - (23 - i) * HOUR_MS;
        const to = from + HOUR_MS;
        const d = new Date(from);
        const isNow = i === 23;
        buckets.push({
          key: `24h-${i}`,
          label: i % 6 === 0 || isNow ? String(d.getHours()).padStart(2, '0') : '',
          count: picked.filter((c) =>
            typeof c.ts === 'number' ? c.ts >= from && c.ts <= to : isNow && c.date === today
          ).length,
          isNow,
        });
      }
    }
    return finishReport(goals, picked, buckets);
  }

  let start: Date | null;
  let end: Date;
  if (range === 'custom') {
    const s = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? parseDay(customStart) : null;
    const e = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? parseDay(customEnd) : null;
    start = startOfDay(s || addDays(now, -6));
    end = endOfDay(e || now);
    if (dayKey(start) > dayKey(end)) return { total: 0, activeDays: 0, topGoal: null, buckets: [] };
  } else if (range === '7d') {
    start = startOfDay(addDays(now, -6));
    end = endOfDay(now);
  } else if (range === '14d') {
    start = startOfDay(addDays(now, -13));
    end = endOfDay(now);
  } else if (range === '30d') {
    start = startOfDay(addDays(now, -29));
    end = endOfDay(now);
  } else if (range === '1y') {
    start = startOfDay(addDays(now, -364));
    end = endOfDay(now);
  } else if (range === '10y') {
    start = startOfDay(addDays(now, -3649));
    end = endOfDay(now);
  } else {
    start = null;
    end = endOfDay(now);
  }

  // "All time" starts at the first check-in, or today when there is no history.
  if (!start) {
    let first = today;
    for (const c of checkins) if (c.date < first) first = c.date;
    start = startOfDay(parseDay(first));
  }

  const startKey = dayKey(start);
  const endKey = dayKey(end);
  const picked = checkins.filter((c) => c.date >= startKey && c.date <= endKey);

  const spanDays = Math.max(1, Math.round((startOfDay(end).getTime() - startOfDay(start).getTime()) / DAY_MS) + 1);
  const buckets: ReportBucket[] = [];

  if (spanDays <= 31) {
    const byDate = new Map<string, number>();
    for (const c of picked) byDate.set(c.date, (byDate.get(c.date) || 0) + 1);
    for (let d = new Date(start); d.getTime() <= end.getTime(); d = addDays(d, 1)) {
      const k = dayKey(d);
      buckets.push({
        key: k,
        label: spanDays <= 7 ? d.toLocaleDateString('en-US', { weekday: 'narrow' }) : String(d.getDate()),
        count: byDate.get(k) || 0,
        isNow: k === today,
      });
    }
  } else if (spanDays <= 366) {
    const byMonth = new Map<string, number>();
    for (const c of picked) byMonth.set(c.date.slice(0, 7), (byMonth.get(c.date.slice(0, 7)) || 0) + 1);
    const cur = new Date(start.getFullYear(), start.getMonth(), 1);
    const last = new Date(end.getFullYear(), end.getMonth(), 1);
    while (cur.getTime() <= last.getTime()) {
      const k = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}`;
      buckets.push({
        key: k,
        label: cur.toLocaleDateString('en-US', { month: 'short' }),
        count: byMonth.get(k) || 0,
        isNow: k === today.slice(0, 7),
      });
      cur.setMonth(cur.getMonth() + 1);
    }
  } else {
    const byYear = new Map<string, number>();
    for (const c of picked) byYear.set(c.date.slice(0, 4), (byYear.get(c.date.slice(0, 4)) || 0) + 1);
    for (let y = start.getFullYear(); y <= end.getFullYear(); y++) {
      const k = String(y);
      buckets.push({
        key: k,
        label: k.slice(2),
        count: byYear.get(k) || 0,
        isNow: y === now.getFullYear(),
      });
    }
  }

  return finishReport(goals, picked, buckets);
}

export function weeklyItems(goals: Goal[], checkins: Checkin[], now: Date = new Date()): TodayItem[] {
  const items = goals
    .filter((g) => !g.archived && g.cadence === 'weekly')
    .map((g) => ({ goal: g, done: goalDoneNow(g, checkins, now) }));
  return [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
}
