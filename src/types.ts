export type Cadence = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'every10years' | 'custom' | 'once';

export const CATEGORIES = ['Business', 'Health', 'Faith', 'Learning', 'Finance', 'Personal'] as const;
export type Category = (typeof CATEGORIES)[number];

export type Tab = 'dashboard' | 'goals' | 'history' | 'rewards' | 'chat' | 'docs' | 'settings' | 'admin' | 'leaderboard' | 'teamchat';

export interface Milestone {
 id: string;
 title: string;
 done: boolean;
}

/** Part of the day a goal belongs to. Used to group and order goals. */
export type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'longterm';

export interface Goal {
 id: string;
 title: string;
 notes?: string;
 category: Category;
 cadence: Cadence;
 /** Morning, afternoon, evening or long-term. Missing on old goals: it is guessed from the goal. */
 timeOfDay?: TimeSlot;
 /** Fixed date (YYYY-MM-DD) and time (HH:MM) for this goal, if the user set one. */
 targetDate?: string;
 targetTime?: string;
 /** For the 'custom' cadence: repeat every N days. */
 intervalDays?: number;
 createdAt: number;
 archived?: boolean;
 /** Steps that break a long goal (for example 5 years) into smaller wins. */
 milestones?: Milestone[];
}

export interface Checkin {
  goalId: string;
  /** Local day, format YYYY-MM-DD */
  date: string;
  /** Exact check-in time in milliseconds. Old check-ins do not have it. */
  ts?: number;
}

export interface DocFile {
  id: string;
  name: string;
  size: number;
  kind: 'text' | 'other';
  text: string;
  addedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: number;
}

export interface Settings {
 name: string;
 /** Only set when the user connects their own API key. Empty means the shared key is used. */
 apiBaseUrl: string;
 apiKey: string;
 /** 'reminder-1.0' or 'reminder-pro'. The real model name stays hidden from users. */
 model: string;
 briefingTime: string;
 /** IANA time zone name, for example Africa/Lagos. */
 timezone: string;
 speakReplies: boolean;
 /** True when the app should auto-correct typed and spoken text. */
 autoCorrect: boolean;
 voiceURI: string;
 onboarded: boolean;
 /** True when the data lives in Cloudflare under the signed-in account. */
 cloud: boolean;
 /** True when an API key is stored in Cloudflare. */
 hasKey: boolean;
 /** True when the user connected their own API key. */
 ownKey: boolean;
 /** True when the shared admin key is live and powers every user. */
 sharedKey: boolean;
 /** 'free' = Reminder 1.0, 'pro' = Reminder Pro. */
 plan: 'free' | 'pro';
   /** 'light' | 'dark' | 'system'. Saved in Cloudflare with the other settings. */
  theme: 'light' | 'dark' | 'system';
  /** Voice pitch, 0.5 (deep) to 2 (high). Phones with one voice still change sound with this. */
  voicePitch: number;
  /** Voice speed, 0.5 (slow) to 2 (fast). */
  voiceRate: number;
  /** True when the user allowed notifications and wants reminders even with the app closed. */
  notifyWhenClosed: boolean;
  /** Profile picture as a small image data URL. Empty means show the first letter of the name. */
  avatar: string;
  /** True when the user chose to work offline. Reminder then uses the local helper without internet. */
  offlineMode: boolean;
  /** Built-in background scene id: 'none', 'aurora', 'sunset', 'ocean', 'forest', 'blossom' or 'midnight'. */
  themePreset: string;
  /** Your own app background picture as a small image data URL. Empty means none. */
  appBg: string;
  /** Your own chat background picture as a small image data URL. Empty means none. */
 chatBg: string;
 /** True once the onboarding tour has been seen. Saved in Cloudflare. */
 onboardingTour: boolean;
}

export interface RewardClaim {
  id: string;
  title: string;
  cost: number;
  code: string;
  ts: number;
}

/** Points and coins are worked out from the check-ins. These fields hold what the user did. */
export interface Rewards {
  /** Extra points from weekly bonuses. */
  bonusPoints: number;
  /** Coins used on real rewards. */
  coinsSpent: number;
  /** Badges already celebrated. */
  seenBadges: string[];
  /** Highest rank index already celebrated. */
  seenRank: number;
  /** Week keys where the weekly bonus was claimed. */
  claimedWeeks: string[];
  /** Last day the "all goals done" party showed. */
  lastDailyWin: string;
  claims: RewardClaim[];
}

export interface AppState {
  goals: Goal[];
  checkins: Checkin[];
  docs: DocFile[];
  messages: ChatMessage[];
  settings: Settings;
  rewards: Rewards;
  live: boolean;
  lastBriefing: string | null;
}

export type SiteRoute = 'home' | 'about' | 'pricing' | 'trial' | 'faq' | 'news' | 'support' | 'login' | 'signup' | 'app';
