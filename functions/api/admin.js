import {
 AI_LIMITS,
 dataKey,
 getSharedConfig,
 getSessionEmail,
 getUserByEmail,
 hashPassword,
 hashText,
 json,
 PASSWORD_ITERATIONS,
 randomHex,
 revokeUserSessions,
 storageKey,
} from '../_shared.js';

// The shared key is a stable part of the site. Saving a new one must not change this list.
const BG_PRESETS = [
 'none', 'aurora', 'sunset', 'ocean', 'forest', 'blossom', 'midnight', 'lavender', 'ember', 'mint', 'rose', 'slate', 'sand', 'candy',
];
const MODEL_RE = /^[A-Za-z0-9._\-]{1,60}$/;
const URL_RE = /^https:\/\//i;

/** Hide the shared key: only a short preview and a status are shown. */
async function sharedStatus(env) {
 const s = await getSharedConfig(env);
 if (!s || !s.apiKey || !s.apiBaseUrl) return null;
 const key = String(s.apiKey);
 return {
 apiBaseUrl: s.apiBaseUrl,
 hasKey: true,
 keyPreview: `${key.slice(0, 3)}${'•'.repeat(6)}${key.slice(-3)}`,
 model: s.model || '',
 proModel: s.proModel || '',
 };
}

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace.';

/** Calls in the "day" window of an aiq record. The window is the last 24 hours from its start. */
function dayCount(rec, now) {
 const w = rec && rec.day;
 if (!w || now - Number(w.start || 0) >= 86400 * 1000) return 0;
 return Math.max(0, Number(w.count) || 0);
}

function hourCount(rec, now) {
 const w = rec && rec.hour;
 if (!w || now - Number(w.start || 0) >= 3600 * 1000) return 0;
 return Math.max(0, Number(w.count) || 0);
}

/** AI call counts for today (last 24 hours), from the aiq: records in KV. */
async function aiUsage(env) {
 const now = Date.now();
 const read = async (key) => {
  try {
   const raw = await env.REMINDER_KV.get(key);
   const rec = raw ? JSON.parse(raw) : null;
   return rec && typeof rec === 'object' ? rec : null;
  } catch {
   return null;
  }
 };
 const sharedRec = await read('aiq:shared');
 const users = [];
 let cursor;
 let pages = 0;
 try {
  while (pages < 10) {
   const out = await env.REMINDER_KV.list({ prefix: 'aiq:user:', cursor });
   for (const k of out.keys || []) {
    const email = String(k.name).slice('aiq:user:'.length);
    const rec = await read(k.name);
    const today = dayCount(rec, now);
    if (email && today > 0) users.push({ email, today, hour: hourCount(rec, now) });
   }
   if (out.list_complete || !out.cursor) break;
   cursor = out.cursor;
   pages += 1;
  }
 } catch {
  /* usage view is best-effort */
 }
 users.sort((a, b) => b.today - a.today || a.email.localeCompare(b.email));
 const totalToday = users.reduce((n, u) => n + u.today, 0);
 return {
  sharedToday: dayCount(sharedRec, now),
  sharedHour: hourCount(sharedRec, now),
  sharedDayLimit: AI_LIMITS.shared.perDay,
  usersTodayTotal: totalToday,
  topUsers: users.slice(0, 10),
 };
}

async function requireAdmin(request, env) {
 const email = await getSessionEmail(request, env);
 if (!email) return { error: 'You must be signed in.' };
 const user = await getUserByEmail(env, email);
 if (!user || user.role !== 'admin') return { error: 'This area is only for the admin.' };
 return { user };
}

// GET /api/admin -> list all users (admin only)
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const auth = await requireAdmin(request, env);
 if (auth.error) return json({ error: auth.error }, auth.error.includes('admin') ? 403 : 401);

 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 index = [];
 }
 const users = [];
 for (const email of index) {
 const u = await getUserByEmail(env, email);
 if (!u) continue;
 users.push({
 email: u.email,
 name: u.name || '',
 role: u.role || 'user',
 plan: u.plan === 'pro' ? 'pro' : 'free',
 hasOwnKey: !!u.ownKey,
 canEditPastStreaks: !!u.canEditPastStreaks,
 createdAt: u.createdAt || 0,
 lastLogin: u.lastLogin || 0,
 });
 }
 const shared = await sharedStatus(env);
 const usage = await aiUsage(env);
 // Users who asked for a password reset. The admin makes a one-time code for them.
 let passwordRequests = [];
 try {
 const rawIdx = await env.REMINDER_KV.get('pwr:index');
 const emails = rawIdx ? JSON.parse(rawIdx) : [];
 for (const e of Array.isArray(emails) ? emails : []) {
 const raw = await env.REMINDER_KV.get('pwr:' + e);
 if (!raw) continue;
 const rec = JSON.parse(raw);
 const u = await getUserByEmail(env, e);
 if (!u) continue;
 passwordRequests.push({
 email: e,
 requestedAt: rec.requestedAt || 0,
 codeReady: !!rec.hash && (rec.exp || 0) > Date.now(),
 });
 }
 } catch {
 passwordRequests = [];
 }
 // Accounts waiting to be deleted for good. They stay restorable for 3 days.
 const archived = [];
 try {
 const raw = await env.REMINDER_KV.get('users:archive');
 const list = raw ? JSON.parse(raw) : [];
 for (const rec of Array.isArray(list) ? list : []) {
 if (!rec || !rec.email) continue;
 archived.push({
 email: String(rec.email),
 deletedAt: Number(rec.deletedAt) || 0,
 purgeAt: (Number(rec.deletedAt) || 0) + ARCHIVE_DAYS * 86400 * 1000,
 });
 }
 } catch {
 /* archive view is best-effort */
 }
 return json({ users, shared, passwordRequests, usage, archived });
}

// POST /api/admin -> admin actions (admin only)
// Body: { action: "role" | "plan" | "sharedKey", ... }
export async function onRequestPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const auth = await requireAdmin(request, env);
 if (auth.error) return json({ error: auth.error }, 403);

 let body;
 try {
 body = await request.json();
 } catch {
 return json({ error: 'The request body is not valid JSON.' }, 400);
 }

 const action = String(body?.action || '');
 const target = String(body?.email || '').trim().toLowerCase();

 if (action === 'themes') {
 // List the background themes every account can pick from. Fixed for all users, all time.
 return json({ presets: BG_PRESETS });
 }

 if (action === 'role' || action === 'plan') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 if (action === 'role') {
 user.role = body?.role === 'admin' ? 'admin' : 'user';
 } else {
 user.plan = body?.plan === 'pro' ? 'pro' : 'free';
 }
 await env.REMINDER_KV.put('user:' + target, JSON.stringify(user));
 return json({ ok: true });
 }

 if (action === 'sharedKey') {
 // The shared key is saved once and keeps working for every user, through all future updates.
 const apiBaseUrl = String(body?.apiBaseUrl || '').trim().replace(/\/+$/, '');
 const apiKey = String(body?.apiKey || '').trim();
 const model = String(body?.model || '').trim().slice(0, 60);
 const proModel = String(body?.proModel || '').trim().slice(0, 60);
 let old = null;
 try {
 const raw = await env.REMINDER_KV.get('admin:shared');
 old = raw ? JSON.parse(raw) : null;
 } catch {
 old = null;
 }
 if (!apiBaseUrl || !URL_RE.test(apiBaseUrl)) {
 return json({ error: 'Add the API base URL (it must start with https://).' }, 400);
 }
 if (!apiKey && !(old && old.apiKey)) {
 return json({ error: 'Add the API key first.' }, 400);
 }
 for (const m of [model, proModel]) {
 if (m && !MODEL_RE.test(m)) return json({ error: 'Model names may only contain letters, numbers, dots, dashes and underscores.' }, 400);
 }
 // An empty key keeps the key already saved.
 await env.REMINDER_KV.put(
 'admin:shared',
 JSON.stringify({
 apiBaseUrl,
 apiKey: apiKey || (old && old.apiKey) || '',
 model: model || (old && old.model) || '',
 proModel: proModel || (old && old.proModel) || '',
 })
 );
 return json({ ok: true });
 }

 // action === 'testShared': test the saved shared key and tell the admin the real answer
 if (action === 'testShared') {
 const s = await getSharedConfig(env);
 if (!s || !s.apiKey || !s.apiBaseUrl) return json({ error: 'Save the shared API base URL and key first.' }, 400);
 const base = String(s.apiBaseUrl).replace(/\/+$/, '');
 const model = s.model || 'brewkeg-nano';
 const makeUrl = (path) => {
 try {
 const u = new URL(base + path);
 if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
 return u;
 } catch {
 return null;
 }
 };
 const readDetail = async (res) => {
 let text = '';
 try {
 text = await res.text();
 } catch {
 return '';
 }
 try {
 const j = JSON.parse(text);
 const msg = typeof j?.error === 'string' ? j.error : j?.error?.message || j?.message || '';
 return String(msg).slice(0, 200);
 } catch {
 return text.slice(0, 160);
 }
 };
 const failText = (status, d) =>
 status === 401 || status === 403
 ? `The API rejected the key (${status}). ${d}`.trim()
 : `The endpoint answered with status ${status}. ${d}`.trim();
 const modelsUrl = makeUrl('/models');
 if (!modelsUrl) return json({ ok: false, message: 'The API base URL is not valid. It must start with https://.' });
 let res;
 try {
 res = await fetch(modelsUrl.toString(), { headers: { Authorization: 'Bearer ' + s.apiKey } });
 } catch {
 return json({ ok: false, message: 'Cloudflare could not reach the API endpoint. Check the base URL and try again.' });
 }
 if (res.ok) {
 let count = 0;
 try {
 const data = await res.json();
 count = Array.isArray(data?.data) ? data.data.length : 0;
 } catch {
 count = 0;
 }
 return json({ ok: true, message: count ? `Connected. The endpoint answered (${count} models).` : 'Connected. The endpoint answered.' });
 }
 if (res.status !== 404 && res.status !== 405) {
 return json({ ok: false, message: failText(res.status, await readDetail(res)) });
 }
 // Some providers do not have /models. Send one tiny chat message instead.
 const chatUrl = makeUrl('/chat/completions');
 if (!chatUrl) return json({ ok: false, message: 'The API base URL is not valid. It must start with https://.' });
 try {
 res = await fetch(chatUrl.toString(), {
 method: 'POST',
 headers: { Authorization: 'Bearer ' + s.apiKey, 'Content-Type': 'application/json' },
 body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 5 }),
 });
 } catch {
 return json({ ok: false, message: 'Cloudflare could not reach the API endpoint. Check the base URL and try again.' });
 }
 if (res.ok) return json({ ok: true, message: `Connected. Model "${model}" answered.` });
 const d = await readDetail(res);
 return json({ ok: false, message: `The endpoint answered with status ${res.status} for model "${model}". ${d}`.trim() });
 }

 // action === 'resetCode': make a one-time password reset code for a user who forgot it
 if (action === 'resetCode') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 let old = null;
 try {
 const raw = await env.REMINDER_KV.get('pwr:' + target);
 old = raw ? JSON.parse(raw) : null;
 } catch {
 old = null;
 }
 const code = randomHex(4).toUpperCase();
 const expiresAt = Date.now() + 15 * 60 * 1000;
 await env.REMINDER_KV.put(
 'pwr:' + target,
 JSON.stringify({ requestedAt: (old && old.requestedAt) || Date.now(), exp: expiresAt, hash: await hashText(code) }),
 { expirationTtl: 24 * 3600 }
 );
 return json({ ok: true, code, expiresAt });
 }

 // action === 'promo': make a single-use promo code that upgrades any account to Pro
 if (action === 'promo') {
 const count = Math.min(20, Math.max(1, Number(body?.count) || 1));
 const codes = [];
 for (let i = 0; i < count; i++) {
 const code = 'PROMO-' + randomHex(3).toUpperCase();
 await env.REMINDER_KV.put('promo:' + (await hashText(code)), JSON.stringify({ createdAt: Date.now() }), {
 expirationTtl: 365 * 24 * 3600,
 });
 codes.push(code);
 }
 return json({ ok: true, codes });
 }

 // action === 'loginCode': make a one-time login code (no password needed)
 if (action === 'loginCode') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 const code = randomHex(3).toUpperCase();
 const expiresAt = Date.now() + 15 * 60 * 1000;
 await env.REMINDER_KV.put(
 'lgin:' + target,
 JSON.stringify({ exp: expiresAt, hash: await hashText(code) }),
 { expirationTtl: 24 * 3600 }
 );
 return json({ ok: true, code, expiresAt });
 }

 // action === 'tempPassword': the admin sets a new password for a user
 if (action === 'tempPassword') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const next = String(body?.password || '');
 if (next.length < 8) return json({ error: 'The password must be at least 8 characters.' }, 400);
 if (next.length > 200) return json({ error: 'The password is too long.' }, 400);
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 user.salt = randomHex(16);
 user.passHash = await hashPassword(next, user.salt);
 user.iter = PASSWORD_ITERATIONS;
 try {
 await env.REMINDER_KV.put('user:' + target, JSON.stringify(user));
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 try {
 await revokeUserSessions(env, target);
 } catch {
 /* best-effort */
 }
 return json({ ok: true });
 }

 // action === 'removeKey': clear a user's own key
 if (action === 'removeKey') {
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 user.ownKey = '';
 await env.REMINDER_KV.put('user:' + target, JSON.stringify(user));
 return json({ ok: true });
 }

 // action === 'pastStreaks': grant or revoke the right to edit past streak days.
 if (action === 'pastStreaks') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 user.canEditPastStreaks = body?.allow === true;
 await env.REMINDER_KV.put('user:' + target, JSON.stringify(user));
 return json({ ok: true });
 }

 // Accounts wait in the archive for 3 days before the delete button removes them for good.
 const ARCHIVE_DAYS = 3;
 const ARCHIVE_KEY = 'users:archive';

 async function readArchive(env) {
 try {
 const raw = await env.REMINDER_KV.get(ARCHIVE_KEY);
 const list = raw ? JSON.parse(raw) : [];
 return Array.isArray(list) ? list : [];
 } catch {
 return [];
 }
 }

 // action === 'archiveUser': move an account to the archive. It can be restored for 3 days.
 if (action === 'archiveUser') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 const archive = await readArchive(env);
 if (archive.some((r) => r.email === target)) return json({ error: 'This account is already in the archive.' }, 409);
 // Sign the user out and hide the account: it leaves the user list and cannot sign in.
 user.archivedAt = Date.now();
 await env.REMINDER_KV.put('user:' + target, JSON.stringify(user));
 await revokeUserSessions(env, target);
 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 index = [];
 }
 await env.REMINDER_KV.put(
 ARCHIVE_KEY,
 JSON.stringify([...archive, { email: target, deletedAt: Date.now() }])
 );
 await env.REMINDER_KV.put(
 'users:index',
 JSON.stringify(index.filter((e) => e !== target))
 );
 return json({ ok: true });
 }

 // action === 'restoreUser': bring an archived account back.
 if (action === 'restoreUser') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const user = await getUserByEmail(env, target);
 if (!user) return json({ error: 'No account found with this email. It may already be deleted for good.' }, 404);
 user.archivedAt = 0;
 await env.REMINDER_KV.put('user:' + target, JSON.stringify(user));
 const archive = await readArchive(env);
 await env.REMINDER_KV.put(ARCHIVE_KEY, JSON.stringify(archive.filter((r) => r.email !== target)));
 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 index = [];
 }
 if (!index.includes(target)) await env.REMINDER_KV.put('users:index', JSON.stringify([...index, target]));
 return json({ ok: true });
 }

 // action === 'deleteUser': remove an account for good. Only allowed from the archive,
 // and only after the account has waited ARCHIVE_DAYS days there.
 if (action === 'deleteUser') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 const archive = await readArchive(env);
 const rec = archive.find((r) => r.email === target);
 if (!rec) return json({ error: 'Archive this account first. It stays restorable for 3 days before it is deleted for good.' }, 400);
 if (Date.now() - (Number(rec.deletedAt) || 0) < ARCHIVE_DAYS * 86400 * 1000) {
 const days = Math.ceil((ARCHIVE_DAYS * 86400 * 1000 - (Date.now() - (Number(rec.deletedAt) || 0))) / 86400000);
 return json({ error: `This account can be restored for ${days} more day${days === 1 ? '' : 's'}.` }, 400);
 }
 await env.REMINDER_KV.delete('user:' + target);
 await env.REMINDER_KV.delete(await storageKey('user:' + target));
 await env.REMINDER_KV.delete(await dataKey('user:' + target));
 await env.REMINDER_KV.delete('pwr:' + target);
 await revokeUserSessions(env, target);
 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 index = [];
 }
 await env.REMINDER_KV.put(
 ARCHIVE_KEY,
 JSON.stringify(archive.filter((r) => r.email !== target))
 );
 await env.REMINDER_KV.put(
 'users:index',
 JSON.stringify(index.filter((e) => e !== target))
 );
 return json({ ok: true });
 }

 return json({ error: 'Unknown action.' }, 400);
}