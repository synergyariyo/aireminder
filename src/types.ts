export type Cadence = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'every10years' | 'custom' | 'once';

export const CATEGORIES = ['Business', 'Health', 'Faith', 'Learning', 'Finance', 'Personal'] as const;
export type Category = (typeof CATEGORIES)[number];

export type Tab = 'dashboard' | 'goals' | 'chat' | 'docs' | 'settings';

export interface Goal {
 id: string;
 title: string;
 notes?: string;
 category: Category;
 cadence: Cadence;
 /** Fixed date (YYYY-MM-DD) and time (HH:MM) for this goal, if the user set one. */
 targetDate?: string;
 targetTime?: string;
 /** For the 'custom' cadence: repeat every N days. */
 intervalDays?: number;
 createdAt: number;
 archived?: boolean;
}

export interface Checkin {
  goalId: string;
  /** Local day, format YYYY-MM-DD */
  date: string;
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
  apiBaseUrl: string;
  apiKey: string;
  model: string;
  briefingTime: string;
  /** IANA time zone name, for example Africa/Lagos. */
  timezone: string;
  speakReplies: boolean;
  voiceURI: string;
  onboarded: boolean;
  /** Private code for Cloudflare storage. Kept on this device. */
  syncCode: string;
  /** True when the AI connection is saved in Cloudflare, not in this browser. */
  cloud: boolean;
  /** True when an API key is stored in Cloudflare. */
  hasKey: boolean;
}

export interface AppState {
  goals: Goal[];
  checkins: Checkin[];
  docs: DocFile[];
  messages: ChatMessage[];
  settings: Settings;
  live: boolean;
  lastBriefing: string | null;
}
