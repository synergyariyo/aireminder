import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import {
 CATEGORIES,
 type AppState,
 type Cadence,
 type Category,
 type ChatMessage,
 type Checkin,
 type DocFile,
   type Goal,
  type Rewards,
  type Settings,
  type TimeSlot,
} from './types';
import { dayKey, hhmm } from './lib/date';
import { goalDoneNow, goalProgress, todayItems } from './lib/calc';
import { PERKS, WEEKLY_BONUS_POINTS, emptyRewards, normalizeRewards, rewardStats, weeklyProgress } from './lib/rewards';
import { chatWithAgent, generateBriefing, generateCoach, generateNudge, guessCategory, suggestMilestones, type ChatTurn, type ToolCtx } from './lib/ai';
import { cloudReadUrl, getMe, loadBackupData, loadCloudData, loadCloudSettings, loadMissedReminders, logRemindersSent, login as apiLogin, logout as apiLogout, signup as apiSignup, saveCloudData, saveCloudSettings, type AccountUser } from './lib/cloud';
import { activeGoalCount, planLimits, type Plan } from './lib/plan';
import { speak, speakMore, stopSpeaking } from './lib/speech';
import { inferTimeOfDay, uid } from './lib/util';
import { notifyPermission, savePushSubscription, showNotification } from './lib/notify';

const MAX_MESSAGES = 200;

// In-memory nudge lock (no localStorage anywhere in this app).
let nudgeLockAt = 0;
// Live mode check-ins are capped per hour, so they cannot spend tokens without end.
let nudgeTimes: number[] = [];
let nudgePauseUntil = 0;

const DEFAULT_SETTINGS: Settings = {
 name: '',
 apiBaseUrl: '',
 apiKey: '',
 model: 'reminder-1.0',
 briefingTime: '07:00',
 timezone: '',
 speakReplies: true,
 autoCorrect: true,
 voiceURI: '',
 voicePitch: 1,
 voiceRate: 1.02,
 onboarded: false,
 cloud: false,
 hasKey: false,
 ownKey: false,
 sharedKey: false,
   plan: 'free',
  theme: 'system',
  avatar: '',
   offlineMode: false,
 themePreset: 'none',
 appBg: '',
 chatBg: '',
 notifyWhenClosed: false,
 onboardingTour: false,
};

function emptyState(settings: Settings = DEFAULT_SETTINGS): AppState {
  return {
    goals: [],
    checkins: [],
    docs: [],
    messages: [],
    settings: { ...settings },
    rewards: emptyRewards(),
    live: false,
    lastBriefing: null,
  };
}

function mergeState(input: any): AppState {
 const base = emptyState();
 if (!input || typeof input !== 'object') return base;
 const settings: Settings = { ...DEFAULT_SETTINGS, ...(input.settings || {}) };
 // The API key lives on the server only.
 settings.apiKey = '';
 settings.cloud = true;
 return {
 goals: Array.isArray(input.goals) ? input.goals : [],
 checkins: Array.isArray(input.checkins) ? input.checkins : [],
 docs: Array.isArray(input.docs) ? input.docs : [],
     messages: Array.isArray(input.messages) ? input.messages.slice(-MAX_MESSAGES) : [],
    settings,
    rewards: normalizeRewards(input.rewards),
    live: !!input.live,
 lastBriefing: typeof input.lastBriefing === 'string' ? input.lastBriefing : null,
 };
}

export interface GoalInput {
 title: string;
 notes?: string;
 category: Category;
 cadence: Cadence;
 targetDate?: string;
 targetTime?: string;
 intervalDays?: number;
 timeOfDay?: TimeSlot;
}

export interface Popup {
  id: string;
  text: string;
  auto: boolean;
}

/** What a goal merge moved, so the app can tell the user what happened. */
export interface MergeResult {
 keepTitle: string;
 goneTitle: string;
 /** Check-ins that moved from the removed goal to the kept goal. */
 movedCheckins: number;
 /** Steps that moved from the removed goal to the kept goal. */
 movedSteps: number;
 /** How many check-ins the kept goal holds after the merge. */
 totalCheckins: number;
 /** How many steps the kept goal holds after the merge. */
 totalSteps: number;
}

export interface Celebration {
  id: string;
  kind: 'badge' | 'rank' | 'weekly' | 'daily' | 'perk';
  title: string;
  message: string;
}

interface StoreValue {
 state: AppState;
 user: AccountUser | null;
 authReady: boolean;
 signIn: (email: string, password: string) => Promise<void>;
 signUp: (email: string, password: string, name: string) => Promise<void>;
 signOut: () => Promise<void>;
 /** Apply a fresh account (for example after a promo code upgrade). No reload needed. */
 refreshUser: (u: AccountUser) => void;
 isBusy: boolean;
  popup: Popup | null;
  celebration: Celebration | null;
  toast: string | null;
  notify: (msg: string) => void;
  dismissPopup: () => void;
  dismissCelebration: () => void;
  claimWeeklyBonus: () => void;
  claimPerk: (perkId: string) => void;
  /** 'free' or 'pro'. Comes from the account record in Cloudflare. */
  plan: Plan;
  isPro: boolean;
  /** Put back the last backup copy kept in Cloudflare (Pro). */
  restoreBackup: () => Promise<boolean>;
  /** Ask the Pro AI coach for a short note on today's progress. Empty text when not allowed. */
  askCoach: () => Promise<string>;
  addGoal: (input: GoalInput) => Goal | null;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  /** Put these goals in this order, in the places they already hold in the list. */
  reorderGoals: (ids: string[]) => void;
  archiveGoal: (id: string, archived: boolean) => void;
  removeGoal: (id: string) => void;
  /** Join two goals: the kept goal keeps its history and takes the other goal's history.
  * Returns what moved, or null when nothing changed. */
  mergeGoals: (keepId: string, removeId: string) => MergeResult | null;
  toggleCheckin: (goalId: string) => 'added' | 'removed';
 togglePastCheckin: (goalId: string, date: string) => 'added' | 'removed';
 toggleMilestone: (goalId: string, milestoneId: string) => void;
 addMilestone: (goalId: string, title: string) => void;
 removeMilestone: (goalId: string, milestoneId: string) => void;
 renameMilestone: (goalId: string, milestoneId: string, title: string) => void;
 /** Move a milestone one step up (-1) or down (1) in the goal's list. */
 moveMilestone: (goalId: string, milestoneId: string, dir: -1 | 1) => void;
 autoMilestones: (goalId: string) => Promise<void>;
  addDoc: (doc: DocFile) => void;
  removeDoc: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setLive: (on: boolean) => void;
  sendMessage: (text: string) => Promise<void>;
  runBriefing: (auto?: boolean) => Promise<void>;
  clearChat: () => void;
  importData: (json: string) => boolean;
  resetAll: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findGoal(goals: Goal[], query: string): Goal | undefined {
  const q = normalize(query);
  if (!q) return undefined;
  const active = goals.filter((g) => !g.archived);
  const exact = active.find((g) => normalize(g.title) === q);
  if (exact) return exact;
  const contains = active.filter((g) => {
    const n = normalize(g.title);
    return n.includes(q) || q.includes(n);
  });
  if (contains.length) return contains.sort((a, b) => a.title.length - b.title.length)[0];
  const words = q.split(' ').filter((w) => w.length > 2);
  let best: Goal | undefined;
  let bestScore = 0;
  for (const g of active) {
    const n = normalize(g.title);
    const score = words.filter((w) => n.includes(w)).length;
    if (score > bestScore) {
      bestScore = score;
      best = g;
    }
  }
  return bestScore > 0 ? best : undefined;
}

/** Like findGoal, but archived goals are searched too. */
function findGoalAny(goals: Goal[], query: string): Goal | undefined {
 const q = normalize(query);
 if (!q) return undefined;
 const exact = goals.find((g) => normalize(g.title) === q);
 if (exact) return exact;
 const contains = goals.filter((g) => {
 const n = normalize(g.title);
 return n.includes(q) || q.includes(n);
 });
 if (contains.length) return contains.sort((a, b) => a.title.length - b.title.length)[0];
 return findGoal(goals, query);
}

export function StoreProvider({ children }: { children: ReactNode }) {
 const [state, setState] = useState<AppState>(() => emptyState());
 const stateRef = useRef<AppState>(state);
 const [user, setUser] = useState<AccountUser | null>(null);
 const [authReady, setAuthReady] = useState(false);
 const [isBusy, setIsBusy] = useState(false);
 const busyRef = useRef(false);
 const briefingRef = useRef(false);
 const [popup, setPopup] = useState<Popup | null>(null);
 const [celebration, setCelebration] = useState<Celebration | null>(null);
 const [toast, setToast] = useState<string | null>(null);
 const toastTimer = useRef<number | undefined>(undefined);
 const pushTimer = useRef<number | undefined>(undefined);
 const skipPushRef = useRef(false);
   // Snapshot of the settings last loaded from or saved to Cloudflare. Used to save only what changed.
  const savedSettingsRef = useRef<Partial<Settings> | null>(null);
  const settingsTimer = useRef<number | undefined>(undefined);
  // Changes made while the internet is down wait here and are sent when it returns.
  const pendingSettingsRef = useRef<Partial<Settings> | null>(null);
  const dataDirtyRef = useRef(false);
  // Save time of the last data we loaded from or saved to Cloudflare, for fast two-way sync.
  const remoteUpdatedAtRef = useRef(0);
  const pushingRef = useRef(false);

 const apply = useCallback((fn: (s: AppState) => AppState) => {
 const next = fn(stateRef.current);
 stateRef.current = next;
 setState(next);
 }, []);

 /* ---------------- Account session ---------------- */

 // Load the whole workspace (settings + data) from Cloudflare for a signed-in user.
 const bootUser = useCallback(
 async (u: AccountUser) => {
 setUser(u);
 const [freshSettings, data] = await Promise.all([
 loadCloudSettings().catch(() => null),
 loadCloudData().catch(() => null),
 ]);
 skipPushRef.current = true;
 apply((s) => ({
 ...s,
 goals: (data?.goals as Goal[]) || [],
 checkins: (data?.checkins as Checkin[]) || [],
 docs: (data?.docs as DocFile[]) || [],
 messages: (data?.messages as ChatMessage[]) || [],
 rewards: normalizeRewards(data?.rewards),
 lastBriefing: data?.lastBriefing ?? null,
 settings: {
 ...DEFAULT_SETTINGS,
 ...(freshSettings || {}),
 apiKey: '',
 cloud: true,
 name: (freshSettings && freshSettings.name) || u.name || '',
 onboarded: !!freshSettings,
 plan: u.plan === 'pro' ? 'pro' : 'free',
 },
 }));
 // These settings just came from Cloudflare. The next save will send only fields the user changes.
 savedSettingsRef.current = null;
 remoteUpdatedAtRef.current = data?.updatedAt || 0;
 // Keep this device saved for push, so reminders arrive even when the app is closed.
 if (freshSettings?.notifyWhenClosed && notifyPermission() === 'granted') void savePushSubscription();
 // Reminders the server sent while the app was closed: show them now, and speak them if speech is on.
 void loadMissedReminders().then((list) => {
 if (!list.length) return;
 const s = stateRef.current;
 for (const m of list) {
 showNotification(`AI Reminder · ${m.title}`, m.notes || 'This reminder came while the app was closed.', `closed-${m.title}`);
 if (s.settings.speakReplies) {
 speak(`Reminder. It is time for ${m.title}. ${m.notes || ''}`, {
 voiceURI: s.settings.voiceURI,
 pitch: s.settings.voicePitch,
 rate: s.settings.voiceRate,
 });
 }
 }
 setPopup({ id: uid(), text: `${list.length} reminder${list.length === 1 ? '' : 's'} came while the app was closed.`, auto: true });
 }).catch(() => undefined);
 },
 [apply]
 );

 // Check the session cookie once when the app starts.
 useEffect(() => {
 let alive = true;
 getMe()
 .then((u) => {
 if (!alive) return;
 if (u) void bootUser(u).finally(() => setAuthReady(true));
 else setAuthReady(true);
 })
 .catch(() => {
 if (alive) setAuthReady(true);
 });
 return () => {
 alive = false;
 };
 }, [bootUser]);

 const signIn = useCallback(
 async (email: string, password: string) => {
 const u = await apiLogin(email, password);
 await bootUser(u);
 },
 [bootUser]
 );

 const signUp = useCallback(
 async (email: string, password: string, name: string) => {
 const u = await apiSignup(email, password, name);
 await bootUser(u);
 },
 [bootUser]
 );

 // Keep the plan and role fresh: the admin can change them while the app stays open.
 useEffect(() => {
 if (!user) return;
 const refresh = () => {
 if (document.visibilityState === 'hidden') return;
 getMe()
 .then((u) => {
 if (!u) return;
 setUser((prev) =>
 prev && (prev.plan !== u.plan || prev.role !== u.role || prev.name !== u.name) ? u : prev
 );
 const nextPlan: Plan = u.plan === 'pro' ? 'pro' : 'free';
 if (nextPlan !== stateRef.current.settings.plan) {
 apply((s) => ({ ...s, settings: { ...s.settings, plan: nextPlan } }));
 }
 })
 .catch(() => undefined);
 };
 const id = window.setInterval(refresh, 60000);
 document.addEventListener('visibilitychange', refresh);
 return () => {
 window.clearInterval(id);
 document.removeEventListener('visibilitychange', refresh);
 };
 }, [user, apply]);

 const signOut = useCallback(async () => {
 await apiLogout();
     setUser(null);
    skipPushRef.current = true;
    savedSettingsRef.current = null;
    pendingSettingsRef.current = null;
    dataDirtyRef.current = false;
 stateRef.current = emptyState();
 setState(emptyState());
 }, []);

 // Save every settings change to Cloudflare a moment after it happens.
 // Only the changed fields are sent, so other saved settings stay exactly as the user set them.
 useEffect(() => {
 if (!state.settings.cloud) return;
 const prev = savedSettingsRef.current;
 const cur = state.settings;
 savedSettingsRef.current = cur;
 if (!prev) return; // first state after sign-in: it came from Cloudflare, nothing to save
 const keys: (keyof Settings)[] = [
 'name',
 'apiBaseUrl',
 'model',
 'briefingTime',
 'timezone',
 'speakReplies',
 'autoCorrect',
  'voiceURI',
 'voicePitch',
 'voiceRate',
 'theme',
  'avatar',
  'offlineMode',
  'themePreset',
  'notifyWhenClosed',
  'appBg',
  'chatBg',
  'plan',
  'onboarded',
  'onboardingTour',
  ];
 const patch: Partial<Settings> = {};
 for (const k of keys) {
 if (prev[k] !== cur[k]) (patch as Record<string, unknown>)[k] = cur[k];
 }
 if (!Object.keys(patch).length) return;
 window.clearTimeout(settingsTimer.current);
   settingsTimer.current = window.setTimeout(() => {
    pendingSettingsRef.current = { ...(pendingSettingsRef.current || {}), ...patch };
    const send = pendingSettingsRef.current;
    void saveCloudSettings(send)
      .then(() => {
        if (pendingSettingsRef.current === send) pendingSettingsRef.current = null;
      })
      .catch(() => undefined);
  }, 600);
 return () => window.clearTimeout(settingsTimer.current);
 }, [state.settings]);

 /* ---------------- Cloudflare sync for goals, check-ins, documents and chat ---------------- */

   const pushCloudData = useCallback(async () => {
    if (!stateRef.current.settings.cloud) return;
    const cur = stateRef.current;
    pushingRef.current = true;
    try {
      const updatedAt = await saveCloudData({
        goals: cur.goals,
        checkins: cur.checkins,
        docs: cur.docs,
        messages: cur.messages,
        rewards: cur.rewards,
        lastBriefing: cur.lastBriefing,
      });
      remoteUpdatedAtRef.current = Math.max(remoteUpdatedAtRef.current, updatedAt || 0);
      dataDirtyRef.current = false;
    } catch (e) {
      // No internet right now. Save again when the connection returns.
      dataDirtyRef.current = true;
      throw e;
    } finally {
      pushingRef.current = false;
    }
  }, []);

  // Pull data saved by another device every few seconds, so chat and goals stay in step.
  useEffect(() => {
    if (!state.settings.cloud) return;
    let stopped = false;
    const sync = async () => {
      if (stopped || !stateRef.current.settings.cloud) return;
      if (document.visibilityState === 'hidden') return;
      if (busyRef.current || pushingRef.current) return;
      if (dataDirtyRef.current) {
        void pushCloudData().catch(() => undefined);
        return;
      }
      try {
        const data = await loadCloudData();
        if (stopped || pushingRef.current || dataDirtyRef.current) return;
        if (!data.updatedAt || data.updatedAt <= remoteUpdatedAtRef.current) return;
        remoteUpdatedAtRef.current = data.updatedAt;
        skipPushRef.current = true;
        apply((s) => ({
          ...s,
          goals: (data.goals as Goal[]) || [],
          checkins: (data.checkins as Checkin[]) || [],
          docs: (data.docs as DocFile[]) || [],
          messages: (data.messages as ChatMessage[]) || [],
          rewards: normalizeRewards(data.rewards),
          lastBriefing: data.lastBriefing ?? null,
        }));
      } catch {
        // Keep the local data until the next try.
      }
    };
    // Pro accounts sync sooner (priority sync).
    const id = window.setInterval(() => void sync(), state.settings.plan === 'pro' ? 1500 : 3000);
    const onWake = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    return () => {
      stopped = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
    };
  }, [state.settings.cloud, state.settings.plan, apply, pushCloudData]);

  // When the internet returns, send the goals and settings that changed while offline.
  useEffect(() => {
    const flush = () => {
      if (!stateRef.current.settings.cloud) return;
      if (dataDirtyRef.current) void pushCloudData().catch(() => undefined);
      const pending = pendingSettingsRef.current;
      if (pending && Object.keys(pending).length) {
        void saveCloudSettings(pending)
          .then(() => {
            if (pendingSettingsRef.current === pending) pendingSettingsRef.current = null;
          })
          .catch(() => undefined);
      }
    };
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [pushCloudData]);

 // Push every change to Cloudflare a moment after it happens (so typing stays smooth).
 useEffect(() => {
 if (!state.settings.cloud) return;
 if (skipPushRef.current) {
 skipPushRef.current = false;
 return;
 }
 dataDirtyRef.current = true;
 window.clearTimeout(pushTimer.current);
 pushTimer.current = window.setTimeout(() => {
 void pushCloudData().catch(() => undefined);
 }, state.settings.plan === 'pro' ? 120 : 350);
 return () => window.clearTimeout(pushTimer.current);
 }, [state.goals, state.checkins, state.docs, state.messages, state.rewards, state.lastBriefing, state.settings.cloud, state.settings.plan, pushCloudData]);

  // Apply the chosen theme to the page. 'system' follows the phone/desktop setting.
 useEffect(() => {
 const applyTheme = () => {
 const pref = stateRef.current.settings.theme;
 const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
 document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
 };
 applyTheme();
 const mq = window.matchMedia('(prefers-color-scheme: dark)');
 mq.addEventListener('change', applyTheme);
 return () => mq.removeEventListener('change', applyTheme);
 }, [state.settings.theme]);

  // Apply the chosen background scene and custom app/chat pictures.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-preset', state.settings.themePreset || 'none');
     if (state.settings.appBg) {
 // Only a plain url() here: the variable feeds background-image, which rejects position/size keywords.
 root.style.setProperty('--app-bg-picture', `url("${state.settings.appBg}")`);
 } else {
 root.style.removeProperty('--app-bg-picture');
 }
 if (state.settings.chatBg) {
 root.style.setProperty('--chat-bg-image', `url("${state.settings.chatBg}")`);
 } else {
 root.style.removeProperty('--chat-bg-image');
 }
  }, [state.settings.themePreset, state.settings.appBg, state.settings.chatBg]);

 const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  /* ---------------- Goals & check-ins ---------------- */

  const addGoal = useCallback(
    (input: GoalInput): Goal | null => {
       const s = stateRef.current;
       const lim = planLimits(s.settings.plan);
       if (activeGoalCount(s.goals) >= lim.goals) {
         notify(`The Free plan allows up to ${lim.goals} active goals. Upgrade to Pro for unlimited goals. Ask the admin to upgrade your plan.`);
         return null;
       }
       const goal: Goal = {
 id: uid(),
 title: input.title.trim().slice(0, 140),
 notes: input.notes?.trim() || undefined,
 category: input.category,
 cadence: input.cadence,
 timeOfDay: input.timeOfDay || inferTimeOfDay(input.title, input.targetTime, input.cadence),
 targetDate: /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate || '') ? input.targetDate : undefined,
 targetTime: /^\d{2}:\d{2}$/.test(input.targetTime || '') ? input.targetTime : undefined,
 intervalDays: input.cadence === 'custom' ? Math.max(1, Math.min(3650, Number(input.intervalDays) || 7)) : undefined,
 createdAt: Date.now(),
 };
      apply((st) => ({ ...st, goals: [goal, ...st.goals] }));
      return goal;
    },
    [apply, notify]
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<Goal>) => {
      apply((s) => ({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
    },
    [apply]
  );

  const reorderGoals = useCallback(
    (ids: string[]) => {
      if (ids.length < 2) return;
      apply((s) => {
        const wanted = new Set(ids);
        const queue = ids.map((id) => s.goals.find((g) => g.id === id)).filter((g): g is Goal => !!g);
        if (queue.length < 2) return s;
        let i = 0;
        return { ...s, goals: s.goals.map((g) => (wanted.has(g.id) ? queue[i++] : g)) };
      });
    },
    [apply]
  );

  const archiveGoal = useCallback(
    (id: string, archived: boolean) => {
      apply((s) => ({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, archived } : g)) }));
    },
    [apply]
  );

   const removeGoal = useCallback(
 (id: string) => {
 apply((s) => ({
 ...s,
 goals: s.goals.filter((g) => g.id !== id),
 checkins: s.checkins.filter((c) => c.goalId !== id),
 }));
 },
 [apply]
 );

 // Join two goals: keep one, and give it the check-ins and milestones of the other.
 const mergeGoals = useCallback(
 (keepId: string, removeId: string): MergeResult | null => {
 if (!keepId || !removeId || keepId === removeId) return null;
 let result: MergeResult | null = null;
 apply((s) => {
 const keep = s.goals.find((g) => g.id === keepId);
 const gone = s.goals.find((g) => g.id === removeId);
 if (!keep || !gone) return s;
 const dates = new Set(s.checkins.filter((c) => c.goalId === keepId).map((c) => c.date));
 const moved = s.checkins
 .filter((c) => c.goalId === removeId && !dates.has(c.date))
 .map((c) => ({ ...c, goalId: keepId }));
 const haveTitles = new Set((keep.milestones || []).map((m) => normalize(m.title)));
 const extra = (gone.milestones || []).filter((m) => !haveTitles.has(normalize(m.title)));
 const notes = [keep.notes, gone.notes].filter((n) => !!n && !!n.trim()).join(' · ').slice(0, 500);
 // Count the history the kept goal holds after the join, for the message we show.
 const keptCheckins = s.checkins.filter((c) => c.goalId === keepId || c.goalId === removeId).length;
 const keptSteps = (keep.milestones || []).length + extra.length;
 result = {
 keepTitle: keep.title,
 goneTitle: gone.title,
 movedCheckins: moved.length,
 movedSteps: extra.length,
 totalCheckins: keptCheckins,
 totalSteps: keptSteps,
 };
 return {
 ...s,
 goals: s.goals
 .filter((g) => g.id !== removeId)
 .map((g) =>
 g.id === keepId
 ? {
 ...g,
 notes: notes || undefined,
 milestones: [...(g.milestones || []), ...extra],
 }
 : g
 ),
 checkins: [...s.checkins.filter((c) => c.goalId !== removeId), ...moved],
 };
 });
 return result;
 },
 [apply]
 );

  /* ---------------- Rewards ---------------- */

  // Show a party pop-up when the user earns a badge, a new rank or finishes all goals for today.
  const celebrateWin = useCallback(
    (next: AppState) => {
      const now = new Date();
      const rewards = next.rewards;
      const stats = rewardStats(next.checkins, rewards, now);
      const fresh = stats.badges.filter((b) => b.earned && !rewards.seenBadges.includes(b.badge.id));
      const rankUp = stats.rankIndex > rewards.seenRank;
      if (fresh.length || rankUp) {
        const top = fresh.length ? fresh[fresh.length - 1].badge : null;
        const patch: Partial<Rewards> = {};
        if (fresh.length) patch.seenBadges = [...rewards.seenBadges, ...fresh.map((b) => b.badge.id)];
        if (rankUp) patch.seenRank = stats.rankIndex;
        if (rankUp) {
          setCelebration({
            id: uid(),
            kind: 'rank',
            title: `New rank: ${stats.rank.name}!`,
            message: top ? `You also earned the ${top.days}-day badge: ${top.name}.` : stats.rank.blurb,
          });
        } else if (top) {
          setCelebration({
            id: uid(),
            kind: 'badge',
            title: `${top.days}-day streak!`,
            message: `You earned the ${top.name} badge. Keep the fire alive.`,
          });
        }
        apply((s) => ({ ...s, rewards: { ...s.rewards, ...patch } }));
        return;
      }
      const today = dayKey(now);
      if (rewards.lastDailyWin === today) return;
      const items = todayItems(next.goals, next.checkins, now);
      if (items.length > 0 && items.every((i) => i.done)) {
        setCelebration({
          id: uid(),
          kind: 'daily',
          title: 'All goals done today!',
          message: 'You finished every goal for today. That is a win.',
        });
        apply((s) => ({ ...s, rewards: { ...s.rewards, lastDailyWin: today } }));
      }
    },
    [apply]
  );

  // Claim the weekly bonus when 90% or more of this week's goals are done.
  const claimWeeklyBonus = useCallback(() => {
    const s = stateRef.current;
    const wp = weeklyProgress(s.goals, s.checkins, s.rewards, new Date());
    if (!wp.eligible) {
      notify('Reach 90% this week to get the bonus.');
      return;
    }
    if (wp.claimed) return;
    apply((st) => ({
      ...st,
      rewards: {
        ...st.rewards,
        bonusPoints: st.rewards.bonusPoints + WEEKLY_BONUS_POINTS,
        claimedWeeks: [...st.rewards.claimedWeeks, wp.weekKey],
      },
    }));
    setCelebration({
      id: uid(),
      kind: 'weekly',
      title: 'Weekly bonus claimed!',
      message: `You finished ${wp.percent}% of your goals this week. +${WEEKLY_BONUS_POINTS} points.`,
    });
    void pushCloudData().catch(() => undefined);
  }, [apply, notify, pushCloudData]);

  // Spend coins on a real reward and get a code to show.
  const claimPerk = useCallback(
    (perkId: string) => {
      const s = stateRef.current;
      const perk = PERKS.find((p) => p.id === perkId);
      if (!perk) return;
      const stats = rewardStats(s.checkins, s.rewards, new Date());
      if (stats.coins < perk.cost) {
        const need = perk.cost - stats.coins;
        notify(`You need ${need} more coin${need === 1 ? '' : 's'} for this reward.`);
        return;
      }
      const code = `${perk.prefix}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      apply((st) => ({
        ...st,
        rewards: {
          ...st.rewards,
          coinsSpent: st.rewards.coinsSpent + perk.cost,
          claims: [{ id: uid(), title: perk.title, cost: perk.cost, code, ts: Date.now() }, ...st.rewards.claims].slice(0, 100),
        },
      }));
      setCelebration({
        id: uid(),
        kind: 'perk',
        title: `Reward claimed: ${perk.title}`,
        message: `Your code is ${code}. Show it to the admin or our partner to use it.`,
      });
      void pushCloudData().catch(() => undefined);
    },
    [apply, notify, pushCloudData]
  );

  const toggleCheckin = useCallback(
    (goalId: string): 'added' | 'removed' => {
      const now = new Date();
      const today = dayKey(now);
      const goal = stateRef.current.goals.find((g) => g.id === goalId);
      if (!goal) return 'removed';
      const mine = stateRef.current.checkins.filter((c) => c.goalId === goalId);
      let existing: Checkin | undefined;
      if (goalDoneNow(goal, stateRef.current.checkins, now)) {
      // Undo the most recent check-in for this goal.
      existing = [...mine].sort((a, b) => b.date.localeCompare(a.date))[0];
      }

      if (existing) {
        apply((s) => ({ ...s, checkins: s.checkins.filter((c) => c !== existing) }));
        return 'removed';
      }
      apply((s) => ({ ...s, checkins: [...s.checkins, { goalId, date: today, ts: Date.now() }] }));
 celebrateWin(stateRef.current);
 return 'added';
 },
 [apply, celebrateWin]
 );

 // Edit a check-in for a past day. Only allowed for users the admin granted the right.
 const togglePastCheckin = useCallback(
 (goalId: string, date: string): 'added' | 'removed' => {
 const now = new Date();
 const today = dayKey(now);
 if (!date || date >= today) return 'removed';
 const goal = stateRef.current.goals.find((g) => g.id === goalId);
 if (!goal) return 'removed';
 const existing = stateRef.current.checkins.find((c) => c.goalId === goalId && c.date === date);
 if (existing) {
 apply((s) => ({ ...s, checkins: s.checkins.filter((c) => c !== existing) }));
 return 'removed';
 }
 apply((s) => ({ ...s, checkins: [...s.checkins, { goalId, date, ts: Date.now() }] }));
 return 'added';
 },
 [apply]
 );

  /* ---------------- Documents ---------------- */

  const addDoc = useCallback(
    (doc: DocFile) => {
      const lim = planLimits(stateRef.current.settings.plan);
      let blocked = '';
      apply((s) => {
        if (s.docs.length >= lim.docs) {
          blocked = lim.pro
            ? `Pro allows up to ${lim.docs} documents. Remove one before you add another.`
            : `The Free plan allows up to ${lim.docs} documents. Pro gives you up to ${planLimits('pro').docs} documents and priority backup for your scriptures.`;
          return s;
        }
        const used = s.docs.reduce((n, d) => n + d.text.length, 0);
        if (used + doc.text.length > lim.docChars) {
          blocked = `The document text is full for your plan (${lim.docChars.toLocaleString()} characters). Remove a document, or upgrade to Pro for more space.`;
          return s;
        }
        return { ...s, docs: [doc, ...s.docs] };
      });
      if (blocked) notify(blocked);
    },
    [apply, notify]
  );

  const removeDoc = useCallback(
    (id: string) => {
      apply((s) => ({ ...s, docs: s.docs.filter((d) => d.id !== id) }));
    },
    [apply]
  );

  /* ---------------- Settings ---------------- */

   const updateSettings = useCallback(
 (patch: Partial<Settings>) => {
 apply((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
 },
 [apply]
 );

 const addMilestone = useCallback(
 (goalId: string, title: string) => {
 const clean = title.trim().slice(0, 140);
 if (!clean) return;
 const s = stateRef.current;
 const lim = planLimits(s.settings.plan);
 const goal = s.goals.find((g) => g.id === goalId);
 if (goal && (goal.milestones?.length || 0) >= lim.milestones) {
 notify(`The Free plan allows up to ${lim.milestones} milestones per goal. Upgrade to Pro for unlimited milestones. Ask the admin to upgrade your plan.`);
 return;
 }
 apply((st) => ({
 ...st,
 goals: st.goals.map((g) =>
 g.id === goalId ? { ...g, milestones: [...(g.milestones || []), { id: uid(), title: clean, done: false }] } : g
 ),
 }));
 void pushCloudData().catch(() => undefined);
 },
 [apply, notify, pushCloudData]
 );

 const toggleMilestone = useCallback(
 (goalId: string, milestoneId: string) => {
 apply((s) => ({
 ...s,
 goals: s.goals.map((g) =>
 g.id === goalId && g.milestones
 ? { ...g, milestones: g.milestones.map((m) => (m.id === milestoneId ? { ...m, done: !m.done } : m)) }
 : g
 ),
 }));
 },
 [apply]
 );

 // Remove a milestone by hand. Saves to Cloudflare straight away.
 const removeMilestone = useCallback(
 (goalId: string, milestoneId: string) => {
 apply((s) => ({
 ...s,
 goals: s.goals.map((g) =>
 g.id === goalId && g.milestones ? { ...g, milestones: g.milestones.filter((m) => m.id !== milestoneId) } : g
 ),
 }));
 void pushCloudData().catch(() => undefined);
 },
 [apply, pushCloudData]
 );

 // Rename a milestone by hand.
 const renameMilestone = useCallback(
 (goalId: string, milestoneId: string, title: string) => {
 const clean = title.trim().slice(0, 140);
 if (!clean) return;
 apply((s) => ({
 ...s,
 goals: s.goals.map((g) =>
 g.id === goalId && g.milestones
 ? { ...g, milestones: g.milestones.map((m) => (m.id === milestoneId ? { ...m, title: clean } : m)) }
 : g
 ),
 }));
 void pushCloudData().catch(() => undefined);
 },
 [apply, pushCloudData]
 );

 // Move a milestone one step up or down in the goal's list.
 const moveMilestone = useCallback(
 (goalId: string, milestoneId: string, dir: -1 | 1) => {
 apply((s) => ({
 ...s,
 goals: s.goals.map((g) => {
 if (g.id !== goalId || !g.milestones) return g;
 const i = g.milestones.findIndex((m) => m.id === milestoneId);
 const j = i + dir;
 if (i < 0 || j < 0 || j >= g.milestones.length) return g;
 const next = [...g.milestones];
 [next[i], next[j]] = [next[j], next[i]];
 return { ...g, milestones: next };
 }),
 }));
 void pushCloudData().catch(() => undefined);
 },
 [apply, pushCloudData]
 );

 // Ask the AI to break this goal into milestones, then save them on the goal.
 const autoMilestones = useCallback(
 async (goalId: string) => {
 const settings = stateRef.current.settings;
 const lim = planLimits(settings.plan);
 const existing = stateRef.current.goals.find((g) => g.id === goalId)?.milestones?.length || 0;
 const room = lim.pro ? 30 : Math.max(0, lim.milestones - existing);
 if (room <= 0) {
 notify(`The Free plan allows up to ${lim.milestones} milestones per goal. Upgrade to Pro for unlimited milestones.`);
 return;
 }
 try {
 const all = await suggestMilestones(settings, stateRef.current.goals.find((g) => g.id === goalId)?.title || '');
 const list = all.slice(0, room);
 apply((s) => ({
 ...s,
 goals: s.goals.map((g) =>
 g.id === goalId
 ? { ...g, milestones: [...(g.milestones || []), ...list.map((title) => ({ id: uid(), title, done: false }))] }
 : g
 ),
 }));
 const note = list.length < all.length ? ` (Free plan limit: ${lim.milestones} milestones per goal.)` : '';
 setPopup({ id: uid(), text: `Added ${list.length} milestones to your goal.${note}`, auto: true });
 } catch (e) {
 setPopup({ id: uid(), text: e instanceof Error ? e.message : 'The milestones could not be created. Please try again.', auto: true });
 }
  void pushCloudData().catch(() => undefined);
 },
 [apply, notify, pushCloudData]
 );

 /* ---------------- Agent tools ---------------- */

   const runTool = useCallback(
 (name: string, args: Record<string, any>): string | Promise<string> => {
      const now = new Date();
      const today = dayKey(now);
      const cur = stateRef.current;

      switch (name) {
        case 'create_goal': {
          const title = String(args.title || '').trim();
          if (!title) return 'Error: title is required.';
          const lim = planLimits(cur.settings.plan);
          if (activeGoalCount(cur.goals) >= lim.goals) {
            return `The Free plan allows up to ${lim.goals} active goals, so the goal was not added. Tell the user to upgrade to Pro for unlimited goals.`;
          }
          const cadence: Cadence = ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'].includes(args.cadence)
 ? args.cadence
 : 'daily';
          const category: Category = (CATEGORIES as readonly string[]).includes(args.category)
            ? (args.category as Category)
            : guessCategory(title);
           const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(args.targetDate || '')) ? String(args.targetDate) : undefined;
 const targetTime = /^\d{2}:\d{2}$/.test(String(args.targetTime || '')) ? String(args.targetTime) : undefined;
 const slots: TimeSlot[] = ['morning', 'afternoon', 'evening', 'longterm'];
 const timeOfDay: TimeSlot = slots.includes(args.timeOfDay) ? args.timeOfDay : inferTimeOfDay(title, targetTime, cadence);
 const goal: Goal = {
 id: uid(),
 title: title.slice(0, 140),
 notes: args.notes ? String(args.notes).slice(0, 500) : undefined,
 category,
 cadence,
 timeOfDay,
 targetDate,
 targetTime,
 intervalDays: cadence === 'custom' ? Math.max(1, Math.min(3650, Number(args.intervalDays) || 7)) : undefined,
 createdAt: Date.now(),
 };
 apply((s) => ({ ...s, goals: [goal, ...s.goals] }));
 const timer = targetDate ? ` Target: ${targetDate}${targetTime ? ' ' + targetTime : ''}.` : '';
 return `Created goal "${goal.title}" (${cadence}, ${category}).${timer}`;
        }
        case 'complete_goal': {
          const q = String(args.title || '').trim();
          const goal = findGoal(cur.goals, q);
          if (!goal) return `No goal matches "${q}".`;
           const already = goalDoneNow(goal, cur.checkins, now);
 if (already) {
 return `"${goal.title}" is already marked done for now.`;
 }
             apply((s) => ({ ...s, checkins: [...s.checkins, { goalId: goal.id, date: today, ts: Date.now() }] }));
            celebrateWin(stateRef.current);
            return `Marked "${goal.title}" as done.`;
        }
        case 'reopen_goal': {
          const q = String(args.title || '').trim();
          const goal = findGoal(cur.goals, q);
          if (!goal) return `No goal matches "${q}".`;
           const mine = cur.checkins.filter((c) => c.goalId === goal.id);
 const target = [...mine].sort((a, b) => b.date.localeCompare(a.date))[0];
 if (!target) return `"${goal.title}" is not marked done.`;
          apply((s) => ({ ...s, checkins: s.checkins.filter((c) => c !== target) }));
          return `Reopened "${goal.title}".`;
        }
        case 'delete_goal': {
          const q = String(args.title || '').trim();
          const goal = findGoal(cur.goals, q);
          if (!goal) return `No goal matches "${q}".`;
          apply((s) => ({ ...s, goals: s.goals.map((g) => (g.id === goal.id ? { ...g, archived: true } : g)) }));
          return `Archived "${goal.title}". It is now in the archived list.`;
        }
         case 'edit_goal': {
 const q = String(args.title || '').trim();
 const goal = findGoalAny(cur.goals, q);
 if (!goal) return `No goal matches "${q}". Use list_goals to see the goals.`;
 const patch: Partial<Goal> = {};
 const newTitle = String(args.newTitle || '').trim();
 if (newTitle) patch.title = newTitle.slice(0, 140);
 if (args.notes !== undefined) patch.notes = String(args.notes).slice(0, 500) || undefined;
 if ((CATEGORIES as readonly string[]).includes(args.category)) patch.category = args.category as Category;
 const cadences = ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'];
 if (cadences.includes(args.cadence)) patch.cadence = args.cadence as Cadence;
 if (/^\d{4}-\d{2}-\d{2}$/.test(String(args.targetDate || ''))) patch.targetDate = String(args.targetDate);
 if (/^\d{2}:\d{2}$/.test(String(args.targetTime || ''))) patch.targetTime = String(args.targetTime);
 if (args.intervalDays !== undefined) patch.intervalDays = Math.max(1, Math.min(3650, Number(args.intervalDays) || 7));
 const slots: TimeSlot[] = ['morning', 'afternoon', 'evening', 'longterm'];
 if (slots.includes(args.timeOfDay)) patch.timeOfDay = args.timeOfDay;
 if (!Object.keys(patch).length) return `Nothing to change for "${goal.title}".`;
 apply((s) => ({ ...s, goals: s.goals.map((g) => (g.id === goal.id ? { ...g, ...patch } : g)) }));
 const changed = Object.keys(patch).join(', ');
 return `Updated "${patch.title || goal.title}" (${changed}).`;
 }
 case 'restore_goal': {
 const q = String(args.title || '').trim();
 const goal = findGoalAny(cur.goals, q);
 if (!goal) return `No goal matches "${q}". Use list_goals to see the goals.`;
 if (!goal.archived) return `"${goal.title}" is already active. Nothing was changed.`;
 apply((s) => ({ ...s, goals: s.goals.map((g) => (g.id === goal.id ? { ...g, archived: false } : g)) }));
 return `Brought "${goal.title}" back with all of its history.`;
 }
 case 'merge_goals': {
 const keepQ = String(args.keepTitle || '').trim();
 const goneQ = String(args.removeTitle || '').trim();
 const keep = findGoalAny(cur.goals, keepQ);
 const gone = findGoalAny(cur.goals, goneQ);
 if (!keep) return `No goal matches "${keepQ}".`;
 if (!gone) return `No goal matches "${goneQ}".`;
 if (keep.id === gone.id) return 'Those are the same goal. Nothing was changed.';
 const done = mergeGoals(keep.id, gone.id);
 if (!done) return 'The goals could not be merged. Try again.';
 return `Merged "${done.goneTitle}" into "${done.keepTitle}". "${done.keepTitle}" now holds ${done.totalCheckins} check-in${done.totalCheckins === 1 ? '' : 's'} and ${done.totalSteps} step${done.totalSteps === 1 ? '' : 's'}. Moved: ${done.movedCheckins} check-in${done.movedCheckins === 1 ? '' : 's'} and ${done.movedSteps} step${done.movedSteps === 1 ? '' : 's'}.`;
 }
 case 'read_website': {
 const url = String(args.url || '').trim();
 if (!/^https:\/\//i.test(url)) return 'Error: give the full web address, starting with https://.';
 // Reading a page needs the network, so this one returns a Promise.
 return (async () => {
 try {
 const page = await cloudReadUrl(url);
 const doc: DocFile = {
 id: `${Date.now()}-web`,
 name: page.title.slice(0, 80) || url,
 size: page.text.length,
 kind: 'text',
 text: page.text.slice(0, 20000),
 addedAt: Date.now(),
 };
 apply((s) => ({ ...s, docs: [doc, ...s.docs].slice(0, 60) }));
 return `Read "${doc.name}" (${url}). The page is saved as a document. Page text:\n${page.text.slice(0, 6000)}`;
 } catch (e) {
 return `The page could not be read: ${e instanceof Error ? e.message : 'unknown error'}.`;
 }
 })();
 }
 case 'list_goals': {
 const active = cur.goals.filter((g) => !g.archived);
          if (!active.length) return 'The user has no goals yet.';
          return active
            .map((g) => {
              const p = goalProgress(g, cur.checkins, now);
              return `- ${g.title} [${g.cadence}, ${g.category}] ${p.percent}%${p.doneToday ? ' — done' : ''}`;
            })
            .join('\n');
        }
        case 'set_milestones': {
 const q = String(args.title || '').trim();
 const goal = findGoal(cur.goals, q);
 if (!goal) return `No goal matches "${q}".`;
 const list = Array.isArray(args.milestones) ? args.milestones : [];
 const milestones = list
 .slice(0, 60)
 .map((m: any) => ({ id: uid(), title: String(m?.title || '').slice(0, 140), done: !!m?.done }))
 .filter((m) => m.title);
 if (!milestones.length) return 'No milestones were provided.';
 const mlim = planLimits(cur.settings.plan);
 const existing = goal.milestones?.length || 0;
 const capped = mlim.pro ? milestones : milestones.slice(0, Math.max(mlim.milestones, existing));
 if (!capped.length) return 'No milestones were provided.';
 apply((s) => ({ ...s, goals: s.goals.map((g) => (g.id === goal.id ? { ...g, milestones: capped } : g)) }));
 const cut = capped.length < milestones.length ? ` The Free plan allows up to ${mlim.milestones} milestones per goal.` : '';
 return `Set ${capped.length} milestones for "${goal.title}". ${capped.filter((m) => m.done).length} are already done.${cut}`;
 }
 case 'get_progress': {
          const active = cur.goals.filter((g) => !g.archived);
          const daily = active.filter((g) => g.cadence === 'daily');
          const done = daily.filter((g) => goalProgress(g, cur.checkins, now).doneToday).length;
          const streak = (() => {
            const set = new Set(cur.checkins.map((c) => c.date));
            let d = new Date(now);
            let n = 0;
            const step = (x: Date) => {
              const y = new Date(x);
              y.setDate(y.getDate() - 1);
              return y;
            };
            if (!set.has(today)) d = step(d);
            while (set.has(dayKey(d))) {
              n++;
              d = step(d);
            }
            return n;
          })();
          const lines = [
            `Daily goals done today: ${done} of ${daily.length}.`,
            `Current streak: ${streak} day${streak === 1 ? '' : 's'}.`,
          ];
          for (const g of active) {
            const p = goalProgress(g, cur.checkins, now);
            lines.push(`- ${g.title} [${g.cadence}]: ${p.percent}%${p.doneToday ? ', done for now' : ''}`);
          }
          return lines.join('\n');
        }
        default:
          return `Unknown tool: ${name}`;
      }
     },
 [apply, celebrateWin, mergeGoals]
 );

 const buildCtx = useCallback((): ToolCtx => {
    const s = stateRef.current;
    return { goals: s.goals, checkins: s.checkins, docs: s.docs, now: new Date(), runTool };
  }, [runTool]);

  /* ---------------- Chat & briefing ---------------- */

  const sendMessage = useCallback(
    async (input: string) => {
      const text = input.trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setIsBusy(true);

       const settings = stateRef.current.settings;
 const history: ChatTurn[] = stateRef.current.messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
 const userMsg: ChatMessage = { id: uid(), role: 'user', content: text, ts: Date.now() };
 // Add the reply bubble straight away and fill it as words arrive, so the answer looks instant.
 const replyId = uid();
 const reply: ChatMessage = { id: replyId, role: 'assistant', content: '', ts: Date.now() };
 apply((s) => ({ ...s, messages: [...s.messages, userMsg, reply].slice(-MAX_MESSAGES) }));

 // Speak while the reply streams: each finished sentence starts as soon as it is complete.
 const speakNow = settings.speakReplies && stateRef.current.live;
 let full = '';
 let spokenUpTo = 0;
 const flushSpeech = (upto: number) => {
 const chunk = full.slice(spokenUpTo, upto).trim();
 if (chunk) speakMore(chunk, { voiceURI: settings.voiceURI, pitch: settings.voicePitch, rate: settings.voiceRate });
 spokenUpTo = upto;
 };

 try {
 const res = await chatWithAgent(settings, history, text, buildCtx(), (tok) => {
 full += tok;
 apply((s) => ({
 ...s,
 messages: s.messages.map((m) => (m.id === replyId ? { ...m, content: m.content + tok } : m)),
 }));
 if (speakNow) {
 const cut = Math.max(
 full.lastIndexOf('. '),
 full.lastIndexOf('.\n'),
 full.lastIndexOf('! '),
 full.lastIndexOf('? '),
 full.lastIndexOf('\n')
 );
 if (cut >= spokenUpTo) flushSpeech(cut + 1);
 }
 });
 apply((s) => ({
 ...s,
 messages: s.messages.map((m) => (m.id === replyId ? { ...m, content: res.content } : m)),
 }));
 // Speak the last part that had no full stop at the end.
 if (speakNow && full.length > spokenUpTo) flushSpeech(full.length);
 } catch (e) {
 const detail = e instanceof Error ? e.message : 'Unknown error';
 const content = `I could not reach the AI service. ${detail}\n\nCheck your internet connection and try again. Offline mode in Settings lets you keep using simple chat, goals and reports without internet.`;
 apply((s) => ({
 ...s,
 messages: s.messages.map((m) => (m.id === replyId ? { ...m, content } : m)),
 }));
 } finally {
        busyRef.current = false;
        setIsBusy(false);
      }
    },
    [apply, buildCtx]
  );

  const runBriefing = useCallback(
    async (auto = false) => {
      if (briefingRef.current) return;
      briefingRef.current = true;
      const settings = stateRef.current.settings;
      const now = new Date();
      apply((s) => ({ ...s, lastBriefing: dayKey(now) }));
      try {
        const text = await generateBriefing(settings, buildCtx());
        const msg: ChatMessage = { id: uid(), role: 'assistant', content: text, ts: Date.now() };
        apply((s) => ({ ...s, messages: [...s.messages, msg].slice(-MAX_MESSAGES) }));
        setPopup({ id: uid(), text, auto });
        // Speak the briefing aloud when speech is on. The popup and notification still show.
        if (settings.speakReplies) speak(text, { voiceURI: settings.voiceURI, pitch: settings.voicePitch, rate: settings.voiceRate });
        if (auto) showNotification('AI Reminder: start your day', text, 'briefing');
      } finally {
        briefingRef.current = false;
      }
    },
    [apply, buildCtx]
  );

  // Fire the morning briefing at the set time (checked while the app is open).
  useEffect(() => {
    const check = () => {
      const s = stateRef.current;
      if (!s.settings.onboarded) return;
      const now = new Date();
      const time = s.settings.briefingTime || '07:00';
      if (hhmm(now) >= time && s.lastBriefing !== dayKey(now)) void runBriefing(true);
    };
    const id = window.setInterval(check, 15000);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', check);
    };
  }, [runBriefing]);

  // Fire each goal's reminder at the time set for that goal.
  useEffect(() => {
    const fired = new Set<string>();
    const check = () => {
      const s = stateRef.current;
      if (!s.settings.onboarded) return;
      const now = new Date();
      const today = dayKey(now);
      const nowMins = now.getHours() * 60 + now.getMinutes();
      for (const g of s.goals) {
        if (g.archived || !g.targetTime) continue;
        if (g.targetDate && g.targetDate !== today) continue;
        if (s.checkins.some((c) => c.goalId === g.id && c.date === today)) continue;
        const key = `${g.id}:${today}`;
        if (fired.has(key)) continue;
        const [h, m] = g.targetTime.split(':').map(Number);
        const at = (h || 0) * 60 + (m || 0);
        // Fire once, in the few minutes after the set time, so a reload does not repeat it.
        if (nowMins < at || nowMins > at + 3) continue;
        fired.add(key);
        const title = `AI Reminder · ${g.title}`;
        const body = g.notes ? `${g.notes}` : `It is time for: ${g.title}`;
        showNotification(title, body, `goal-${g.id}`);
        // Save this reminder to the history in Cloudflare, for the History page.
        void logRemindersSent([{ goalId: g.id, title: g.title, date: today, at: Date.now() }]);
        if (s.settings.speakReplies) {
          speak(`Reminder. It is time for ${g.title}. ${g.notes || ''}`, { voiceURI: s.settings.voiceURI, pitch: s.settings.voicePitch, rate: s.settings.voiceRate });
        }
      }
    };
    check();
    const id = window.setInterval(check, 10000);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', check);
    };
  }, []);

  const clearChat = useCallback(() => {
    stopSpeaking();
    apply((s) => ({ ...s, messages: [] }));
  }, [apply]);

  /* ---------------- Live mode check-ins ---------------- */

  const runNudge = useCallback(async () => {
    const s0 = stateRef.current;
    if (!s0.live || busyRef.current || briefingRef.current) return;
    const now = Date.now();
    if (now < nudgePauseUntil) return;
    const perHour = s0.settings.plan === 'pro' ? 24 : 12;
    nudgeTimes = nudgeTimes.filter((t) => now - t < 3600000);
    if (nudgeTimes.length >= perHour) return;
    nudgeTimes.push(now);
    try {
      const text = await generateNudge(s0.settings, buildCtx());
      if (!stateRef.current.live) return;
      const msg: ChatMessage = { id: uid(), role: 'assistant', content: text, ts: Date.now() };
      apply((s) => ({ ...s, messages: [...s.messages, msg].slice(-MAX_MESSAGES) }));
      if (s0.settings.speakReplies) speak(text, { voiceURI: s0.settings.voiceURI, pitch: s0.settings.voicePitch, rate: s0.settings.voiceRate });
      showNotification('AI Reminder · check-in', text);
    } catch (e) {
      // The server said the AI limit is reached: stop automatic check-ins for a while.
      const msg = e instanceof Error ? e.message : '';
      if (/limit|too many ai requests|wait .*(second|minute|hour)|very busy/i.test(msg)) nudgePauseUntil = Date.now() + 10 * 60 * 1000;
    }
  }, [apply, buildCtx]);

  // While live mode is on, send a small accountability check-in at a random time (2 to 5 minutes).
  useEffect(() => {
    if (!state.live) return;
    let cancelled = false;
    let timer = 0;
    const schedule = () => {
      // Pro accounts get priority check-ins: they come sooner and more often.
      const pro = stateRef.current.settings.plan === 'pro';
      const wait = pro ? 75000 + Math.floor(Math.random() * 75000) : 180000 + Math.floor(Math.random() * 120000);
      timer = window.setTimeout(() => {
        if (cancelled) return;
         // Only one open tab sends the check-in.
 let send = true;
 if (Date.now() - nudgeLockAt < 30000) send = false;
 else nudgeLockAt = Date.now();
 if (send) void runNudge();
        schedule();
      }, wait);
    };
    schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state.live, runNudge]);

  // Lets the app ask for a check-in right now (event: "ai-reminder:checkin").
  useEffect(() => {
    const onCheckin = () => void runNudge();
    window.addEventListener('ai-reminder:checkin', onCheckin);
    return () => window.removeEventListener('ai-reminder:checkin', onCheckin);
  }, [runNudge]);

  /* ---------------- Live mode ---------------- */

  const setLive = useCallback(
    (on: boolean) => {
      if (!on) {
        stopSpeaking();
        apply((s) => ({ ...s, live: false }));
        return;
      }
      apply((s) => ({ ...s, live: true }));
      speak('Live mode is on. I am listening.', { voiceURI: stateRef.current.settings.voiceURI, pitch: stateRef.current.settings.voicePitch, rate: stateRef.current.settings.voiceRate });
    },
    [apply]
  );

  /* ---------------- Data ---------------- */

  // Pro: put back the last backup copy that Cloudflare kept.
  const restoreBackup = useCallback(async (): Promise<boolean> => {
    const data = await loadBackupData();
    if (!data) return false;
    skipPushRef.current = true;
    apply((s) => ({
      ...s,
      goals: (data.goals as Goal[]) || [],
      checkins: (data.checkins as Checkin[]) || [],
      docs: (data.docs as DocFile[]) || [],
      messages: (data.messages as ChatMessage[]) || [],
      rewards: normalizeRewards(data.rewards),
      lastBriefing: data.lastBriefing ?? null,
    }));
    remoteUpdatedAtRef.current = Math.max(remoteUpdatedAtRef.current, data.updatedAt || 0);
    void pushCloudData().catch(() => undefined);
    return true;
  }, [apply, pushCloudData]);

  // Pro: a short coaching note from the AI (or the local helper when offline).
  const askCoach = useCallback(async (): Promise<string> => {
    if (!planLimits(stateRef.current.settings.plan).pro) {
      notify('AI coaching is part of Reminder Pro. Ask the admin to upgrade your plan.');
      return '';
    }
    try {
      return await generateCoach(stateRef.current.settings, buildCtx());
    } catch {
      return 'I could not reach the coach right now. Check your internet connection and try again.';
    }
  }, [buildCtx, notify]);

  const importData = useCallback(
    (json: string): boolean => {
      try {
        const parsed = JSON.parse(json);
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.goals)) return false;
        const next = mergeState({ ...parsed, live: false });
        stateRef.current = next;
        setState(next);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const resetAll = useCallback(() => {
    stopSpeaking();
    setPopup(null);
    const next = emptyState();
    stateRef.current = next;
    setState(next);
  }, []);

   const refreshUser = useCallback(
 (u: AccountUser) => {
 setUser(u);
 const nextPlan: Plan = u.plan === 'pro' ? 'pro' : 'free';
 if (nextPlan !== stateRef.current.settings.plan) {
 apply((s) => ({ ...s, settings: { ...s.settings, plan: nextPlan } }));
 }
 },
 [apply]
 );

 const plan: Plan = user?.plan === 'pro' ? 'pro' : 'free';
   const value: StoreValue = {
 state,
 user,
 plan,
 isPro: plan === 'pro',
 restoreBackup,
 askCoach,
 authReady,
 signIn,
 signUp,
 signOut,
 refreshUser,
 isBusy,
    popup,
    celebration,
    toast,
    notify,
    dismissPopup: () => setPopup(null),
    dismissCelebration: () => setCelebration(null),
    claimWeeklyBonus,
    claimPerk,
    addGoal,
    updateGoal,
    reorderGoals,
    archiveGoal,
    removeGoal,
    mergeGoals,
    toggleCheckin,
    togglePastCheckin,
    toggleMilestone,
    addMilestone,
    removeMilestone,
    renameMilestone,
    moveMilestone,
    autoMilestones,
    addDoc,
    removeDoc,
    updateSettings,
    setLive,
    sendMessage,
    runBriefing,
    clearChat,
    importData,
    resetAll,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
