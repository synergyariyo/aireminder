import type { Checkin, Goal, RewardClaim, Rewards } from '../types';
import { addDays, dayKey, parseDay, startOfWeek, weekKey } from './date';

export const POINTS_PER_CHECKIN = 10;
/** One coin for every 10 points. */
export const POINTS_PER_COIN = 10;
export const WEEKLY_BONUS_POINTS = 100;

export interface Rank {
  id: string;
  name: string;
  minPoints: number;
  blurb: string;
}

export const RANKS: Rank[] = [
  { id: 'beginner', name: 'Beginner', minPoints: 0, blurb: 'The first step. Keep going.' },
  { id: 'faithful', name: 'Faithful', minPoints: 500, blurb: 'You show up day after day.' },
  { id: 'champion', name: 'Champion', minPoints: 1500, blurb: 'Consistency is your strength.' },
  { id: 'legend', name: 'Legend', minPoints: 3000, blurb: 'Your example inspires others.' },
];

export interface Badge {
  id: string;
  days: number;
  name: string;
  verse: string;
}

export const BADGES: Badge[] = [
  { id: 'streak-7', days: 7, name: '7-Day Spark', verse: 'Let us not grow weary in doing good. — Galatians 6:9' },
  { id: 'streak-30', days: 30, name: '30-Day Faithful', verse: 'Be faithful in little things. — Luke 16:10' },
  { id: 'streak-90', days: 90, name: '90-Day Builder', verse: 'Whatever you do, work at it with all your heart. — Colossians 3:23' },
  { id: 'streak-180', days: 180, name: '180-Day Steadfast', verse: 'Be steadfast and immovable. — 1 Corinthians 15:58' },
  { id: 'streak-365', days: 365, name: '365-Day Crown', verse: 'I have fought the good fight. — 2 Timothy 4:7' },
];

export const VERSES: string[] = [
  'Well done, good and faithful servant. — Matthew 25:21',
  'The path of the just is as the shining light. — Proverbs 4:18',
  'I can do all things through Christ who strengthens me. — Philippians 4:13',
  'Let us not grow weary in doing good. — Galatians 6:9',
  'Commit your works to the Lord. — Proverbs 16:3',
];

export interface Perk {
  id: string;
  title: string;
  detail: string;
  cost: number;
  prefix: string;
}

export const PERKS: Perk[] = [
  { id: 'premium-1', title: '1 free premium day', detail: 'One day of Reminder Pro.', cost: 5, prefix: 'PREM1' },
  { id: 'premium-3', title: '3 free premium days', detail: 'Three days of Reminder Pro.', cost: 12, prefix: 'PREM3' },
  { id: 'partner-10', title: '10% partner discount', detail: 'Save 10% at our partner shops.', cost: 8, prefix: 'PARTNER10' },
  { id: 'gift-journal', title: 'Partner gift pack', detail: 'A small gift from our partner.', cost: 20, prefix: 'GIFT' },
];

/** Themes that unlock as the user climbs the ranks. The value is the rank index. */
export const THEME_RANKS: Record<string, number> = {
  forest: 1,
  blossom: 2,
  midnight: 3,
};

export function pickVerse(): string {
  return VERSES[Math.floor(Math.random() * VERSES.length)];
}

export function emptyRewards(): Rewards {
  return {
    bonusPoints: 0,
    coinsSpent: 0,
    seenBadges: [],
    seenRank: 0,
    claimedWeeks: [],
    lastDailyWin: '',
    claims: [],
  };
}

/** Clean rewards loaded from Cloudflare, so old or broken data never breaks the app. */
export function normalizeRewards(input: any): Rewards {
  const base = emptyRewards();
  if (!input || typeof input !== 'object') return base;
  return {
    bonusPoints: Math.max(0, Math.floor(Number(input.bonusPoints) || 0)),
    coinsSpent: Math.max(0, Math.floor(Number(input.coinsSpent) || 0)),
    seenBadges: Array.isArray(input.seenBadges) ? input.seenBadges.map(String).slice(0, 50) : [],
    seenRank: Math.max(0, Math.floor(Number(input.seenRank) || 0)),
    claimedWeeks: Array.isArray(input.claimedWeeks) ? input.claimedWeeks.map(String).slice(-200) : [],
    lastDailyWin: typeof input.lastDailyWin === 'string' ? input.lastDailyWin.slice(0, 10) : '',
    claims: Array.isArray(input.claims)
      ? input.claims
          .slice(0, 100)
          .map((c: any): RewardClaim => ({
            id: String(c?.id || '').slice(0, 40),
            title: String(c?.title || '').slice(0, 120),
            cost: Math.max(0, Math.floor(Number(c?.cost) || 0)),
            code: String(c?.code || '').slice(0, 40),
            ts: Number(c?.ts) || 0,
          }))
          .filter((c: RewardClaim) => c.id)
      : [],
  };
}

function longestStreak(checkins: Checkin[]): number {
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
  return best;
}

function currentStreak(checkins: Checkin[], now: Date): number {
  const set = new Set(checkins.map((c) => c.date));
  let d = new Date(now);
  if (!set.has(dayKey(d))) d = addDays(d, -1);
  let n = 0;
  while (set.has(dayKey(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export interface RewardStats {
  uniqueCheckins: number;
  points: number;
  coinsEarned: number;
  coins: number;
  rankIndex: number;
  rank: Rank;
  nextRank: Rank | null;
  rankPercent: number;
  currentStreak: number;
  bestStreak: number;
  badges: { badge: Badge; earned: boolean }[];
  unlockedThemes: string[];
}

export function rewardStats(checkins: Checkin[], rewards: Rewards, now: Date = new Date()): RewardStats {
  const uniqueCheckins = new Set(checkins.map((c) => `${c.goalId}|${c.date}`)).size;
  const points = uniqueCheckins * POINTS_PER_CHECKIN + rewards.bonusPoints;
  const coinsEarned = Math.floor(points / POINTS_PER_COIN);
  const coins = Math.max(0, coinsEarned - rewards.coinsSpent);

  let rankIndex = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (points >= RANKS[i].minPoints) rankIndex = i;
  }
  const rank = RANKS[rankIndex];
  const nextRank = RANKS[rankIndex + 1] || null;
  const span = nextRank ? nextRank.minPoints - rank.minPoints : 1;
  const rankPercent = nextRank
    ? Math.min(100, Math.max(0, Math.round(((points - rank.minPoints) / span) * 100)))
    : 100;

  const bestStreak = longestStreak(checkins);
  const badges = BADGES.map((badge) => ({ badge, earned: bestStreak >= badge.days }));
  const unlockedThemes = Object.keys(THEME_RANKS).filter((id) => rankIndex >= THEME_RANKS[id]);

  return {
    uniqueCheckins,
    points,
    coinsEarned,
    coins,
    rankIndex,
    rank,
    nextRank,
    rankPercent,
    currentStreak: currentStreak(checkins, now),
    bestStreak,
    badges,
    unlockedThemes,
  };
}

export interface WeeklyProgress {
  weekKey: string;
  percent: number;
  done: number;
  expected: number;
  eligible: boolean;
  bonus: number;
  claimed: boolean;
}

/** How much of this week's daily and weekly goals are done. 90% or more earns the bonus. */
export function weeklyProgress(goals: Goal[], checkins: Checkin[], rewards: Rewards, now: Date = new Date()): WeeklyProgress {
  const wk = weekKey(now);
  const start = dayKey(startOfWeek(now));
  const end = dayKey(now);
  let expected = 0;
  let done = 0;

  for (const g of goals) {
    if (g.archived) continue;
    if (g.cadence === 'daily') {
      const created = dayKey(new Date(g.createdAt));
      const from = created > start ? created : start;
      if (from > end) continue;
      let days = 0;
      for (let d = parseDay(from); dayKey(d) <= end; d = addDays(d, 1)) days++;
      expected += days;
      const dates = new Set(
        checkins.filter((c) => c.goalId === g.id && c.date >= from && c.date <= end).map((c) => c.date)
      );
      done += Math.min(days, dates.size);
    } else if (g.cadence === 'weekly') {
      expected += 1;
      if (checkins.some((c) => c.goalId === g.id && weekKey(parseDay(c.date)) === wk)) done += 1;
    }
  }

  const percent = expected ? Math.round((done / expected) * 100) : 0;
  return {
    weekKey: wk,
    percent,
    done,
    expected,
    eligible: expected > 0 && percent >= 90,
    bonus: WEEKLY_BONUS_POINTS,
    claimed: rewards.claimedWeeks.includes(wk),
  };
}
