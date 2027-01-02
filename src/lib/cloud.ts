import type { Checkin, Goal, Settings } from '../types';

/** Base path of our Cloudflare Pages Functions. Set VITE_API_BASE to use another Worker. */
const API = (((import.meta.env.VITE_API_BASE as string | undefined) || '/api').trim()).replace(/\/+$/, '');

export class CloudError extends Error {
 /** The HTTP status the server sent, when there was one. */
 status?: number;
}

export interface AccountUser {
 email: string;
 name: string;
 role: 'admin' | 'user';
 plan: 'free' | 'pro';
 hasOwnKey: boolean;
 canEditPastStreaks?: boolean;
 createdAt: number;
 lastLogin: number;
}

async function readError(res: Response): Promise<string> {
 try {
 const j = await res.json();
 const msg = typeof j?.error === 'string' ? j.error : j?.error?.message || j?.message || '';
 if (msg) return String(msg);
 } catch {
 /* not JSON */
 }
 return '';
}

async function callRaw(method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown, retry = true): Promise<Response> {
 const send = () =>
 fetch(`${API}${path}`, {
 method,
 credentials: 'include',
 headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
 body: body !== undefined ? JSON.stringify(body) : undefined,
 });
 try {
 return await send();
 } catch {
 if (!retry) throw new CloudError('Cloudflare is not reachable. Check your internet connection and try again.');
 // One quick retry: phones often drop the first request after waking up or switching apps.
 try {
 await new Promise((r) => setTimeout(r, 700));
 return await send();
 } catch {
 throw new CloudError('Cloudflare is not reachable. Check your internet connection and try again.');
 }
 }
}

async function call(method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<Response> {
 const res = await callRaw(method, path, body);
 if (!res.ok) {
 let msg = await readError(res);
 if (!msg && (res.status === 404 || res.status === 503)) msg = 'Cloudflare storage is not set up on this site yet.';
 if (!msg) msg = `Cloudflare answered with status ${res.status}.`;
 throw new CloudError(msg);
 }
 return res;
}

/* ---------------- Accounts ---------------- */

export async function signup(email: string, password: string, name: string): Promise<AccountUser> {
 const res = await call('POST', '/auth', { mode: 'signup', email, password, name });
 const j: any = await res.json().catch(() => null);
 return j?.user as AccountUser;
}

export async function login(email: string, password: string): Promise<AccountUser> {
 const res = await call('POST', '/auth', { mode: 'login', email, password });
 const j: any = await res.json().catch(() => null);
 return j?.user as AccountUser;
}

export async function logout(): Promise<void> {
 await callRaw('DELETE', '/auth').catch(() => undefined);
}

/** Change the password while signed in. All other devices are signed out. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
 await call('POST', '/auth', { mode: 'change', currentPassword, newPassword });
}

/** Ask the admin for a password reset code. Always succeeds so emails cannot be checked. */
export async function requestPasswordReset(email: string): Promise<void> {
 await call('POST', '/auth', { mode: 'reset-request', email });
}

/** Sign in with a one-time code (backup code or an admin login code). */
export async function loginWithCode(email: string, code: string): Promise<AccountUser> {
 const res = await call('POST', '/auth', { mode: 'login', email, code });
 const j: any = await res.json().catch(() => null);
 return j?.user as AccountUser;
}

/** Get the recovery question saved for an email. */
export async function getRecoveryQuestion(email: string): Promise<string> {
 const res = await call('POST', '/auth', { mode: 'get-question', email });
 const j: any = await res.json().catch(() => null);
 return String(j?.question || '');
}

/** Reset the password with the recovery answer. Signs this device in. */
export async function resetWithQuestion(email: string, answer: string, newPassword: string): Promise<void> {
 await call('POST', '/auth', { mode: 'reset-question', email, answer, newPassword });
}

/** Save a recovery question and answer for the signed-in user. */
export async function setRecovery(question: string, answer: string): Promise<void> {
 await call('POST', '/auth', { mode: 'set-recovery', question, answer });
}

/** Make 8 one-time backup codes. The codes are shown once and never stored. */
export async function makeBackupCodes(): Promise<string[]> {
 const res = await call('POST', '/auth', { mode: 'backup-codes' });
 const j: any = await res.json().catch(() => null);
 return Array.isArray(j?.codes) ? j.codes.map(String) : [];
}

/** Set a new password with a one-time code from the admin. Signs this device in. */
export async function resetPassword(email: string, code: string, newPassword: string): Promise<void> {
 await call('POST', '/auth', { mode: 'reset', email, code, newPassword });
}

/** Returns the signed-in user, or null when nobody is signed in. */
export async function getMe(): Promise<AccountUser | null> {
 try {
 const res = await callRaw('GET', '/auth/me');
 if (!res.ok) return null;
 const j: any = await res.json().catch(() => null);
 return (j?.user as AccountUser) || null;
 } catch {
 return null;
 }
}

/* ---------------- Admin ---------------- */

export interface AdminUserRow {
 email: string;
 name: string;
 role: 'admin' | 'user';
 plan: 'free' | 'pro';
 hasOwnKey: boolean;
 canEditPastStreaks?: boolean;
 createdAt: number;
 lastLogin: number;
}

export interface ArchivedRow {
 email: string;
 deletedAt: number;
 purgeAt: number;
}

export interface AdminPasswordRequest {
 email: string;
 requestedAt: number;
 codeReady: boolean;
}

export interface AdminUsage {
  sharedToday: number;
  sharedHour: number;
  sharedDayLimit: number;
  usersTodayTotal: number;
  topUsers: { email: string; today: number; hour: number }[];
}

export async function adminList(): Promise<{
 users: AdminUserRow[];
 archived?: ArchivedRow[];
 shared: { apiBaseUrl: string; hasKey: boolean; keyPreview?: string; model: string; proModel: string } | null;
 passwordRequests: AdminPasswordRequest[];
 usage: AdminUsage;
}> {
 const res = await call('GET', '/admin');
 const j: any = await res.json().catch(() => null);
 const u = j?.usage || {};
 return {
 users: Array.isArray(j?.users) ? j.users : [],
 archived: Array.isArray(j?.archived) ? j.archived.map((a: any) => ({ email: String(a?.email || ''), deletedAt: Number(a?.deletedAt) || 0, purgeAt: Number(a?.purgeAt) || 0 })) : [],
  shared: j?.shared || null,
  passwordRequests: Array.isArray(j?.passwordRequests) ? j.passwordRequests : [],
  usage: {
   sharedToday: Number(u.sharedToday) || 0,
   sharedHour: Number(u.sharedHour) || 0,
   sharedDayLimit: Number(u.sharedDayLimit) || 0,
   usersTodayTotal: Number(u.usersTodayTotal) || 0,
   topUsers: Array.isArray(u.topUsers)
    ? u.topUsers.map((x: any) => ({ email: String(x?.email || ''), today: Number(x?.today) || 0, hour: Number(x?.hour) || 0 }))
    : [],
  },
 };
}

export async function adminAction(body: Record<string, any>): Promise<any> {
 const res = await call('POST', '/admin', body);
 return res.json().catch(() => null);
}

/* ---------------- Settings ---------------- */

function cloudSettings(pub: any): Settings {
 const base = typeof pub?.apiBaseUrl === 'string' ? pub.apiBaseUrl : '';
 const hasKey = !!pub?.hasKey;
 const own = !!base && hasKey;
 // Old app versions saved real model names like "gpt-4o-mini". Those are not valid for the
 // shared key. Show them as Reminder 1.0, so an old value can never break a user's AI.
 const rawModel = typeof pub?.model === 'string' ? pub.model.trim() : '';
 const model = rawModel && (rawModel.startsWith('reminder-') || own) ? rawModel : 'reminder-1.0';
 return {
 name: typeof pub?.name === 'string' ? pub.name : '',
 apiBaseUrl: base,
 apiKey: '',
 model,
 briefingTime: typeof pub?.briefingTime === 'string' ? pub.briefingTime : '07:00',
 timezone: typeof pub?.timezone === 'string' ? pub.timezone : '',
 speakReplies: pub?.speakReplies !== false,
 autoCorrect: pub?.autoCorrect !== false,
 voiceURI: typeof pub?.voiceURI === 'string' ? pub.voiceURI : '',
 voicePitch: typeof pub?.voicePitch === 'number' && pub.voicePitch >= 0 && pub.voicePitch <= 2 ? pub.voicePitch : 1,
 voiceRate: typeof pub?.voiceRate === 'number' && pub.voiceRate >= 0.5 && pub.voiceRate <= 2 ? pub.voiceRate : 1.02,
 onboarded: false,
 cloud: true,
 hasKey,
 ownKey: own,
 sharedKey: !!pub?.sharedKey,
 plan: pub?.plan === 'pro' ? 'pro' : 'free',
     theme: pub?.theme === 'dark' || pub?.theme === 'light' ? pub.theme : 'system',
    avatar: typeof pub?.avatar === 'string' ? pub.avatar : '',
    offlineMode: pub?.offlineMode === true,
 notifyWhenClosed: pub?.notifyWhenClosed === true,
    themePreset: typeof pub?.themePreset === 'string' ? pub.themePreset : 'none',
    appBg: typeof pub?.appBg === 'string' ? pub.appBg : '',
 chatBg: typeof pub?.chatBg === 'string' ? pub.chatBg : '',
 onboardingTour: pub?.onboardingTour === true,
 };
}

/**
 * Save the connection in Cloudflare KV.
 * Send only the fields in the draft, so every other saved setting stays exactly as the user set it.
 * The server merges the draft into the saved record. An empty apiKey keeps the stored key.
 */
export async function saveCloudSettings(draft: Partial<Settings>): Promise<Settings> {
 const body: Record<string, unknown> = {};
 const keys: (keyof Settings)[] = [
 'name',
 'apiBaseUrl',
 'apiKey',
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
 for (const k of keys) {
 if (draft[k] !== undefined) body[k] = draft[k];
 }
 const res = await call('PUT', '/settings', body);
 const pub = await res.json().catch(() => null);
 return cloudSettings(pub);
}

/** Load the connection that was saved in Cloudflare for the signed-in user. */
export async function loadCloudSettings(): Promise<Settings> {
 const res = await call('GET', '/settings');
 const pub = await res.json().catch(() => null);
 return cloudSettings(pub);
}

/** Ask Cloudflare to call the AI endpoint. The key never goes to the browser. */
export async function cloudAi(path: '/models' | '/chat/completions', body?: Record<string, any>): Promise<Response> {
 // No automatic retry: one user action must send at most one paid AI call.
 return callRaw('POST', '/ai', body === undefined ? { path } : { path, body }, false);
}

/* ---------------- Full data sync (goals, check-ins, documents, chat) ---------------- */

export interface CloudData {
 empty: boolean;
 goals: any[];
 checkins: any[];
 docs: any[];
 messages: any[];
 rewards: any;
 lastBriefing: string | null;
 updatedAt: number;
}

/** Load the saved goals, documents and chat from Cloudflare KV. */
export async function loadCloudData(): Promise<CloudData> {
 const res = await call('GET', '/data');
 const j: any = await res.json().catch(() => null);
 if (!j) throw new CloudError('Cloudflare sent an unexpected answer.');
 return {
 empty: !!j.empty,
 goals: Array.isArray(j.goals) ? j.goals : [],
 checkins: Array.isArray(j.checkins) ? j.checkins : [],
 docs: Array.isArray(j.docs) ? j.docs : [],
 messages: Array.isArray(j.messages) ? j.messages : [],
 rewards: j.rewards || null,
 lastBriefing: typeof j.lastBriefing === 'string' ? j.lastBriefing : null,
 updatedAt: Number(j.updatedAt) || 0,
 };
}

/** Reminders the server sent while the app was closed. Reading them clears them. */
export async function loadMissedReminders(): Promise<{ title: string; notes?: string }[]> {
 try {
 const res = await call('GET', '/data/missed');
 const j: any = await res.json().catch(() => null);
 if (!j || !Array.isArray(j.missed)) return [];
 return j.missed
 .filter((m: any) => m && typeof m.title === 'string')
 .map((m: any) => ({ title: String(m.title).slice(0, 140), notes: m.notes ? String(m.notes).slice(0, 200) : undefined }));
 } catch {
 return [];
 }
}

/** Save the goals, documents and chat to Cloudflare KV. Returns the server save time. */
export async function saveCloudData(data: Partial<CloudData>): Promise<number> {
 const res = await call('PUT', '/data', data);
 const j: any = await res.json().catch(() => null);
 return Number(j?.updatedAt) || Date.now();
}

/* ---------------- Reminder history ---------------- */

export interface SentReminder {
 id: string;
 goalId: string;
 title: string;
 /** Local day, format YYYY-MM-DD */
 date: string;
 /** Time the reminder was sent, in milliseconds. */
 at: number;
}

function cleanSent(input: any): SentReminder[] {
 if (!Array.isArray(input)) return [];
 const out: SentReminder[] = [];
 for (const e of input) {
 const goalId = String(e?.goalId || '').slice(0, 40);
 const date = String(e?.date || '');
 if (!goalId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
 out.push({
 id: String(e?.id || `${goalId}:${date}`).slice(0, 80),
 goalId,
 title: String(e?.title || 'Goal').slice(0, 140),
 date,
 at: Number(e?.at) || 0,
 });
 }
 return out;
}

/** Load the reminders sent for the signed-in user. */
export async function loadReminderHistory(): Promise<SentReminder[]> {
 try {
 const res = await callRaw('GET', '/history');
 if (!res.ok) return [];
 const j: any = await res.json().catch(() => null);
 return cleanSent(j?.sent).sort((a, b) => a.at - b.at);
 } catch {
 return [];
 }
}

export interface LeaderboardRow {
 rank: number;
 name: string;
 plan: string;
 smashed: number;
}

/** Load the top 10 users by goals smashed. */
export async function loadLeaderboard(): Promise<LeaderboardRow[]> {
 try {
 const res = await callRaw('GET', '/leaderboard');
 if (!res.ok) return [];
 const j: any = await res.json().catch(() => null);
 if (!j || !Array.isArray(j.items)) return [];
 return j.items.map((r: any) => ({
 rank: Number(r.rank) || 0,
 name: String(r.name || 'User'),
 plan: String(r.plan || 'free'),
 smashed: Number(r.smashed) || 0,
 }));
 } catch {
 return [];
 }
}

/** A post from the public feed. */
export interface PostItem {
 id: string;
 title: string;
 text: string;
 image: string;
 at: number;
}

/** Load the public posts. */
export async function loadPosts(): Promise<PostItem[]> {
 try {
 const res = await callRaw('GET', '/posts');
 if (!res.ok) return [];
 const j: any = await res.json().catch(() => null);
 if (!j || !Array.isArray(j.items)) return [];
 return j.items.map((r: any) => ({
 id: String(r.id || ''),
 title: String(r.title || ''),
 text: String(r.text || ''),
 image: String(r.image || ''),
 at: Number(r.at) || 0,
 }));
 } catch {
 return [];
 }
}

/** Save a new post (signed in). */
export async function savePost(input: { title: string; text: string; image?: string }): Promise<boolean> {
 try {
 const res = await call('POST', '/posts', input);
 return res.ok;
 } catch {
 return false;
 }
}

/** A message in the team chat. */
export interface TeamMessage {
 id: string;
 from: string;
 text: string;
 at: number;
}

/** Team chat data: messages plus who is online. */
export interface TeamChatData {
 messages: TeamMessage[];
 online: string[];
}

/** Load the team chat: all messages and online users. */
export async function loadTeamChat(): Promise<TeamChatData> {
 try {
 const res = await callRaw('GET', '/chat');
 if (!res.ok) return { messages: [], online: [] };
 const j: any = await res.json().catch(() => null);
 return {
 messages: Array.isArray(j?.messages) ? j.messages : [],
 online: Array.isArray(j?.online) ? j.online : [],
 };
 } catch {
 return { messages: [], online: [] };
 }
}

/** Send a team chat message (signed in). */
export async function sendTeamMessage(text: string): Promise<boolean> {
 try {
 const res = await call('POST', '/chat', { text });
 return res.ok;
 } catch {
 return false;
 }
}

/** Mark the current user online. */
export async function pingOnline(): Promise<void> {
 try {
 await callRaw('PUT', '/chat/ping');
 } catch {
 /* the chat still works offline */
 }
}

/** Save reminders the app sent (while open) to the history in Cloudflare. */
export async function logRemindersSent(
 entries: { goalId: string; title: string; date: string; at?: number }[]
): Promise<void> {
 if (!entries.length) return;
 try {
 await callRaw('POST', '/history', { entries: entries.map((e) => ({ ...e, at: e.at || Date.now() })) });
 } catch {
 /* the history page still works from saved check-ins */
 }
}

/* ---------------- Family and team sharing ---------------- */

/** What a member of a family code may do on the shared goals. */
export interface MemberPerms {
 view: boolean;
 create: boolean;
 complete: boolean;
}

/** A person who joined a family code, with the permissions the family admin set. */
export interface ShareMember {
 email: string;
 name: string;
 joinedAt: number;
 perms: MemberPerms;
}

export interface ShareCode {
 code: string;
 createdAt: number;
 expiresAt: number;
 members: ShareMember[];
}

export interface SharedBoard {
 code: string;
 ownerName: string;
 /** What the owner lets me do on this shared board. */
 perms: MemberPerms;
 goals: Goal[];
 checkins: Checkin[];
 updatedAt: number;
}

export interface SharingData {
 mine: ShareCode[];
 joined: SharedBoard[];
}

/** Load my invite codes and the goals that family or teammates share with me. */
export async function loadSharing(): Promise<SharingData> {
 try {
 const res = await callRaw('GET', '/share');
 if (!res.ok) return { mine: [], joined: [] };
 const j: any = await res.json().catch(() => null);
 return {
 mine: Array.isArray(j?.mine)
 ? j.mine
 .filter((c: any) => c && typeof c.code === 'string')
 .map((c: any): ShareCode => ({
 code: String(c.code),
 createdAt: Number(c.createdAt) || 0,
 expiresAt: Number(c.expiresAt) || 0,
 members: Array.isArray(c.members)
 ? c.members
 .filter((m: any) => m && typeof m.email === 'string')
 .map((m: any): ShareMember => ({
 email: String(m.email),
 name: String(m.name || m.email),
 joinedAt: Number(m.joinedAt) || 0,
 perms: {
 view: m?.perms?.view !== false,
 create: m?.perms?.create !== false,
 complete: m?.perms?.complete !== false,
 },
 }))
 : [],
 }))
 : [],
 joined: Array.isArray(j?.joined)
 ? j.joined
 .filter((b: any) => b && typeof b.code === 'string')
 .map((b: any): SharedBoard => ({
 code: String(b.code),
 ownerName: String(b.ownerName || 'Family'),
 perms: {
 view: b?.perms?.view !== false,
 create: b?.perms?.create !== false,
 complete: b?.perms?.complete !== false,
 },
 goals: Array.isArray(b.goals) ? (b.goals as Goal[]) : [],
 checkins: Array.isArray(b.checkins) ? (b.checkins as Checkin[]) : [],
 updatedAt: Number(b.updatedAt) || 0,
 }))
 : [],
 };
 } catch {
 return { mine: [], joined: [] };
 }
}

/** Create, join, leave or revoke a family code. Throws CloudError with a clear message. */
export async function sharingAction(body: Record<string, unknown>): Promise<any> {
 const res = await call('POST', '/share', body);
 return res.json().catch(() => null);
}

/* ---------------- Priority backup (Pro) ---------------- */

/** Load the last kept backup copy. Returns null when there is no backup. */
export async function loadBackupData(): Promise<CloudData | null> {
 const res = await call('GET', '/data/backup');
 const j: any = await res.json().catch(() => null);
 if (!j || j.empty) return null;
 return {
 empty: false,
 goals: Array.isArray(j.goals) ? j.goals : [],
 checkins: Array.isArray(j.checkins) ? j.checkins : [],
 docs: Array.isArray(j.docs) ? j.docs : [],
 messages: Array.isArray(j.messages) ? j.messages : [],
 rewards: j.rewards || null,
 lastBriefing: typeof j.lastBriefing === 'string' ? j.lastBriefing : null,
 updatedAt: Number(j.updatedAt) || 0,
 };
}

/** Read a web page through Cloudflare so CORS never blocks us. */
export async function cloudReadUrl(url: string): Promise<{ title: string; text: string }> {
 const res = await call('POST', '/read', { url });
 const j: any = await res.json().catch(() => null);
 if (!j?.text) throw new CloudError('The page could not be read.');
 return { title: String(j.title || url), text: String(j.text) };
}

/** Send a voice recording to Cloudflare; it returns the spoken text.
 * context is optional text with names and topics, so the model hears them right. */
export async function cloudTranscribe(blob: Blob, context = ''): Promise<string> {
 const form = new FormData();
 form.append('audio', blob, 'voice-note.webm');
 if (context.trim()) form.append('context', context.trim().slice(0, 900));
 let res: Response;
 try {
 res = await fetch(`${API}/transcribe`, { method: 'POST', credentials: 'include', body: form });
 } catch {
 throw new CloudError('Cloudflare is not reachable. Check your internet connection.');
 }
 if (!res.ok) {
 let msg = '';
 try {
 const j: any = await res.json();
 msg = typeof j?.error === 'string' ? j.error : '';
 } catch {
 /* not JSON */
 }
 const err = new CloudError(msg || `The recording could not be transcribed (status ${res.status}).`);
 err.status = res.status;
 throw err;
 }
 const j: any = await res.json().catch(() => null);
 const text = String(j?.text || '').trim();
 if (!text) throw new CloudError('The AI service returned no text for the recording.');
 return text;
}

/* ---------------- Support (feedback and reviews) ---------------- */

export interface SupportItem {
 id: string;
 kind: string;
 name: string;
 email: string;
 rating: number;
 message: string;
 read: boolean;
 approved?: boolean;
 at: number;
}

/** Send feedback or a review from the public Support page. No sign-in needed. */
export async function submitSupport(input: {
 kind: string;
 message: string;
 name?: string;
 email?: string;
 rating?: number;
 /** Bot trap. Always send an empty string. */
 company?: string;
}): Promise<void> {
 await call('POST', '/support', input);
}

/** Public: reviews that people sent from the Support page, newest first. No emails. */
export interface PublicReview {
  id: string;
  name: string;
  rating: number;
  message: string;
  at: number;
}

export async function loadPublicReviews(): Promise<PublicReview[]> {
  try {
    const res = await fetch(`${API}/reviews`, { credentials: 'include' });
    if (!res.ok) return [];
    const j: any = await res.json().catch(() => null);
    if (!Array.isArray(j?.items)) return [];
    return j.items.map((r: any) => ({
      id: String(r?.id || ''),
      name: String(r?.name || ''),
      rating: Number(r?.rating) || 0,
      message: String(r?.message || ''),
      at: Number(r?.at) || 0,
    }));
  } catch {
    return [];
  }
}

/** Admin only: every feedback and review, newest first. */
export async function adminSupport(): Promise<{ items: SupportItem[]; unread: number }> {
 const res = await call('GET', '/support');
 const j: any = await res.json().catch(() => null);
 return { items: Array.isArray(j?.items) ? j.items : [], unread: Number(j?.unread) || 0 };
}

/** Admin only: mark one feedback or review as read. */
export async function markSupportRead(id: string): Promise<void> {
 await call('POST', '/support', { action: 'read', id });
}

/** Admin only: approve a review so it shows on the live website. */
export async function approveReview(id: string): Promise<void> {
 await call('POST', '/support', { action: 'approve', id });
}

/* ---------------- Promo codes ---------------- */

/** Redeem a single-use promo code. The account becomes Pro and the code is used up. */
export async function redeemPromo(code: string): Promise<AccountUser> {
 const res = await call('POST', '/auth', { mode: 'redeem', code });
 const j: any = await res.json().catch(() => null);
 return j?.user as AccountUser;
}