import {
 dataKey,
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

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace.';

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
 createdAt: u.createdAt || 0,
 lastLogin: u.lastLogin || 0,
 });
 }
 let shared = null;
 try {
 const raw = await env.REMINDER_KV.get('admin:shared');
 if (raw) {
 const s = JSON.parse(raw);
 shared = { apiBaseUrl: s.apiBaseUrl || '', hasKey: !!s.apiKey, model: s.model || '', proModel: s.proModel || '' };
 }
 } catch {
 shared = null;
 }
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
 return json({ users, shared, passwordRequests });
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
 if (!apiBaseUrl) return json({ error: 'Add the API base URL.' }, 400);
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

 // action === 'deleteUser': remove an account and its stored data
 if (action === 'deleteUser') {
 if (!target) return json({ error: 'Add the user email.' }, 400);
 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 index = [];
 }
 if (!index.includes(target)) return json({ error: 'No account found with this email.' }, 404);
 await env.REMINDER_KV.delete('user:' + target);
 await env.REMINDER_KV.delete(await storageKey('user:' + target));
 await env.REMINDER_KV.delete(await dataKey('user:' + target));
 await env.REMINDER_KV.delete('pwr:' + target);
 await revokeUserSessions(env, target);
 await env.REMINDER_KV.put(
 'users:index',
 JSON.stringify(index.filter((e) => e !== target))
 );
 return json({ ok: true });
 }

 return json({ error: 'Unknown action.' }, 400);
}