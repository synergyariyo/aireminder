import {
 dataKey,
 getSessionEmail,
 getUserByEmail,
 json,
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
 return json({ users, shared });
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
 if (target === auth.user.email) return json({ error: 'You cannot delete your own admin account.' }, 400);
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
 await env.REMINDER_KV.put(
 'users:index',
 JSON.stringify(index.filter((e) => e !== target))
 );
 return json({ ok: true });
 }

 return json({ error: 'Unknown action.' }, 400);
}