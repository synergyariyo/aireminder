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
  type Settings,
} from './types';
import { dayKey, hhmm } from './lib/date';
import { goalDoneNow, goalProgress } from './lib/calc';
import { chatWithAgent, generateBriefing, generateNudge, guessCategory, type ChatTurn, type ToolCtx } from './lib/ai';
import { loadCloudData, loadCloudSettings, saveCloudData } from './lib/cloud';
import { speak, stopSpeaking } from './lib/speech';
import { uid } from './lib/util';
import { showNotification } from './lib/notify';

const KEY = 'ai-reminder-v1';
const NUDGE_LOCK = 'ai-reminder-nudge-lock';
const MAX_MESSAGES = 200;
const MAX_DOC_TOTAL = 100000;

const DEFAULT_SETTINGS: Settings = {
 name: '',
 apiBaseUrl: 'https://brewkeg.dev/v1',
 apiKey: '',
 model: 'brewkeg-nano',
 briefingTime: '07:00',
 timezone: '',
 speakReplies: true,
  voiceURI: '',
  onboarded: false,
  syncCode: '',
  cloud: false,
  hasKey: false,
};

function emptyState(settings: Settings = DEFAULT_SETTINGS): AppState {
  return {
    goals: [],
    checkins: [],
    docs: [],
    messages: [],
    settings: { ...settings },
    live: false,
    lastBriefing: null,
  };
}

function mergeState(input: any): AppState {
  const base = emptyState();
  if (!input || typeof input !== 'object') return base;
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(input.settings || {}) };
  // In Cloudflare mode the key lives on the server only.
  if (settings.cloud) settings.apiKey = '';
  return {
    goals: Array.isArray(input.goals) ? input.goals : [],
    checkins: Array.isArray(input.checkins) ? input.checkins : [],
    docs: Array.isArray(input.docs) ? input.docs : [],
    messages: Array.isArray(input.messages) ? input.messages.slice(-MAX_MESSAGES) : [],
    settings,
    live: !!input.live,
    lastBriefing: typeof input.lastBriefing === 'string' ? input.lastBriefing : null,
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyState();
    return mergeState(JSON.parse(raw));
  } catch {
    return emptyState();
  }
}

export interface GoalInput {
 title: string;
 notes?: string;
 category: Category;
 cadence: Cadence;
 targetDate?: string;
 targetTime?: string;
 intervalDays?: number;
}

export interface Popup {
  id: string;
  text: string;
  auto: boolean;
}

interface StoreValue {
  state: AppState;
  isBusy: boolean;
  popup: Popup | null;
  toast: string | null;
  notify: (msg: string) => void;
  dismissPopup: () => void;
  addGoal: (input: GoalInput) => Goal;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  archiveGoal: (id: string, archived: boolean) => void;
  removeGoal: (id: string) => void;
  toggleCheckin: (goalId: string) => 'added' | 'removed';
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

export function StoreProvider({ children }: { children: ReactNode }) {
 const [state, setState] = useState<AppState>(loadState);
 const stateRef = useRef<AppState>(state);
 const [isBusy, setIsBusy] = useState(false);
 const busyRef = useRef(false);
 const briefingRef = useRef(false);
 const [popup, setPopup] = useState<Popup | null>(null);
 const [toast, setToast] = useState<string | null>(null);
 const toastTimer = useRef<number | undefined>(undefined);
 const pushTimer = useRef<number | undefined>(undefined);
 const skipPushRef = useRef(false);

  const apply = useCallback((fn: (s: AppState) => AppState) => {
    const next = fn(stateRef.current);
    stateRef.current = next;
    setState(next);
  }, []);

  // Save on every change. In Cloudflare mode the API key is never written to this browser.
  useEffect(() => {
    try {
      const toSave = state.settings.cloud ? { ...state, settings: { ...state.settings, apiKey: '' } } : state;
      localStorage.setItem(KEY, JSON.stringify(toSave));
    } catch {
      /* storage is full or blocked */
    }
  }, [state]);

  // Keep other open tabs (for example a laptop tab and a phone tab on the same account) in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      try {
        const next = mergeState(JSON.parse(e.newValue));
        stateRef.current = next;
        setState(next);
      } catch {
        /* ignore bad data */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

   // If the AI connection is saved in Cloudflare, load the latest copy when the app starts.
 useEffect(() => {
 const s0 = stateRef.current.settings;
 if (!s0.cloud || !s0.syncCode) return;
 let alive = true;
 loadCloudSettings(s0.syncCode)
 .then((fresh) => {
 if (!alive) return;
 apply((s) => ({
 ...s,
 settings: {
 ...s.settings,
 ...fresh,
 apiKey: '',
 cloud: true,
 syncCode: s.settings.syncCode,
 onboarded: s.settings.onboarded,
 },
 }));
 })
 .catch(() => undefined);
 return () => {
 alive = false;
 };
 }, [apply]);

 /* ---------------- Cloudflare sync for goals, check-ins, documents and chat ---------------- */

 const pushCloudData = useCallback(async () => {
 const s = stateRef.current.settings;
 if (!s.syncCode) return;
 const cur = stateRef.current;
 await saveCloudData(s.syncCode, {
 goals: cur.goals,
 checkins: cur.checkins,
 docs: cur.docs,
 messages: cur.messages,
 lastBriefing: cur.lastBriefing,
 });
 }, []);

 // Load the saved copy from Cloudflare when a sync code is set.
 useEffect(() => {
 const code = stateRef.current.settings.syncCode;
 if (!code) return;
 let alive = true;
 loadCloudData(code)
 .then((data) => {
 if (!alive) return;
 if (data.empty) {
 // First device with this code: send the data already on it up to Cloudflare.
 void pushCloudData().catch(() => undefined);
 return;
 }
 skipPushRef.current = true;
 apply((s) => ({
 ...s,
 goals: data.goals as Goal[],
 checkins: data.checkins as Checkin[],
 docs: data.docs as DocFile[],
 messages: data.messages as ChatMessage[],
 lastBriefing: data.lastBriefing,
 }));
 })
 .catch(() => undefined);
 return () => {
 alive = false;
 };
 }, [state.settings.syncCode, pushCloudData, apply]);

 // Push every change to Cloudflare a moment after it happens (so typing stays smooth).
 useEffect(() => {
 if (!state.settings.syncCode) return;
 if (skipPushRef.current) {
 skipPushRef.current = false;
 return;
 }
 window.clearTimeout(pushTimer.current);
 pushTimer.current = window.setTimeout(() => {
 void pushCloudData().catch(() => undefined);
 }, 1200);
 return () => window.clearTimeout(pushTimer.current);
 }, [state.goals, state.checkins, state.docs, state.messages, state.lastBriefing, state.settings.syncCode, pushCloudData]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  /* ---------------- Goals & check-ins ---------------- */

  const addGoal = useCallback(
    (input: GoalInput): Goal => {
       const goal: Goal = {
 id: uid(),
 title: input.title.trim().slice(0, 140),
 notes: input.notes?.trim() || undefined,
 category: input.category,
 cadence: input.cadence,
 targetDate: /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate || '') ? input.targetDate : undefined,
 targetTime: /^\d{2}:\d{2}$/.test(input.targetTime || '') ? input.targetTime : undefined,
 intervalDays: input.cadence === 'custom' ? Math.max(1, Math.min(3650, Number(input.intervalDays) || 7)) : undefined,
 createdAt: Date.now(),
 };
      apply((s) => ({ ...s, goals: [goal, ...s.goals] }));
      return goal;
    },
    [apply]
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<Goal>) => {
      apply((s) => ({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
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
      apply((s) => ({ ...s, checkins: [...s.checkins, { goalId, date: today }] }));
      return 'added';
    },
    [apply]
  );

  /* ---------------- Documents ---------------- */

  const addDoc = useCallback(
    (doc: DocFile) => {
      apply((s) => {
        let docs = [doc, ...s.docs].slice(0, 15);
        let total = 0;
        docs = docs.filter((d) => {
          total += d.text.length;
          return total <= MAX_DOC_TOTAL;
        });
        return { ...s, docs };
      });
    },
    [apply]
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

  /* ---------------- Agent tools ---------------- */

  const runTool = useCallback(
    (name: string, args: Record<string, any>): string => {
      const now = new Date();
      const today = dayKey(now);
      const cur = stateRef.current;

      switch (name) {
        case 'create_goal': {
          const title = String(args.title || '').trim();
          if (!title) return 'Error: title is required.';
          const cadence: Cadence = ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'].includes(args.cadence)
 ? args.cadence
 : 'daily';
          const category: Category = (CATEGORIES as readonly string[]).includes(args.category)
            ? (args.category as Category)
            : guessCategory(title);
           const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(args.targetDate || '')) ? String(args.targetDate) : undefined;
 const targetTime = /^\d{2}:\d{2}$/.test(String(args.targetTime || '')) ? String(args.targetTime) : undefined;
 const goal: Goal = {
 id: uid(),
 title: title.slice(0, 140),
 notes: args.notes ? String(args.notes).slice(0, 500) : undefined,
 category,
 cadence,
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
 apply((s) => ({ ...s, checkins: [...s.checkins, { goalId: goal.id, date: today }] }));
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
    [apply]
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
      const history: ChatTurn[] = stateRef.current.messages.slice(-16).map((m) => ({ role: m.role, content: m.content }));
      const userMsg: ChatMessage = { id: uid(), role: 'user', content: text, ts: Date.now() };
      apply((s) => ({ ...s, messages: [...s.messages, userMsg].slice(-MAX_MESSAGES) }));

      try {
        const res = await chatWithAgent(settings, history, text, buildCtx());
        const msg: ChatMessage = { id: uid(), role: 'assistant', content: res.content, ts: Date.now() };
         apply((s) => ({ ...s, messages: [...s.messages, msg].slice(-MAX_MESSAGES) }));
 // Only speak while live mode is on, so the app stays quiet outside live mode.
 if (settings.speakReplies && stateRef.current.live) speak(res.content, { voiceURI: settings.voiceURI });
 } catch (e) {
        const detail = e instanceof Error ? e.message : 'Unknown error';
        const msg: ChatMessage = {
          id: uid(),
          role: 'assistant',
          content: `I could not reach the AI service. ${detail}\n\nCheck Settings → AI connection. To use the offline helper instead, clear the API key.`,
          ts: Date.now(),
        };
        apply((s) => ({ ...s, messages: [...s.messages, msg].slice(-MAX_MESSAGES) }));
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
        // Briefings are silent outside live mode; the popup and notification still show.
        if (settings.speakReplies && stateRef.current.live) speak(text, { voiceURI: settings.voiceURI });
        if (auto) showNotification('AI Reminder: start your day', text);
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

  const clearChat = useCallback(() => {
    stopSpeaking();
    apply((s) => ({ ...s, messages: [] }));
  }, [apply]);

  /* ---------------- Live mode check-ins ---------------- */

  const runNudge = useCallback(async () => {
    const s0 = stateRef.current;
    if (!s0.live || busyRef.current || briefingRef.current) return;
    try {
      const text = await generateNudge(s0.settings, buildCtx());
      if (!stateRef.current.live) return;
      const msg: ChatMessage = { id: uid(), role: 'assistant', content: text, ts: Date.now() };
      apply((s) => ({ ...s, messages: [...s.messages, msg].slice(-MAX_MESSAGES) }));
      if (s0.settings.speakReplies) speak(text, { voiceURI: s0.settings.voiceURI });
      showNotification('AI Reminder · check-in', text);
    } catch {
      /* skip this check-in */
    }
  }, [apply, buildCtx]);

  // While live mode is on, send a small accountability check-in at a random time (2 to 5 minutes).
  useEffect(() => {
    if (!state.live) return;
    let cancelled = false;
    let timer = 0;
    const schedule = () => {
      const wait = 120000 + Math.floor(Math.random() * 180000);
      timer = window.setTimeout(() => {
        if (cancelled) return;
        // Only one open tab sends the check-in.
        let send = true;
        try {
          const last = Number(localStorage.getItem(NUDGE_LOCK) || 0);
          if (Date.now() - last < 30000) send = false;
          else localStorage.setItem(NUDGE_LOCK, String(Date.now()));
        } catch {
          /* storage blocked */
        }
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
      speak('Live mode is on. I am listening.', { voiceURI: stateRef.current.settings.voiceURI });
    },
    [apply]
  );

  /* ---------------- Data ---------------- */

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

  const value: StoreValue = {
    state,
    isBusy,
    popup,
    toast,
    notify,
    dismissPopup: () => setPopup(null),
    addGoal,
    updateGoal,
    archiveGoal,
    removeGoal,
    toggleCheckin,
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
