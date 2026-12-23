import { getUserByEmail, json, resolveCode, storageKey } from '../_shared.js';

const ROUTES = { '/models': 'GET', '/chat/completions': 'POST' };

// Models shown to normal users. The real provider names stay hidden.
const BRANDED_MODELS = [
 { id: 'reminder-1.0', object: 'model', owned_by: 'reminder', display: 'Reminder 1.0' },
 { id: 'reminder-pro', object: 'model', owned_by: 'reminder', display: 'Reminder Pro' },
];

// Branded id -> real provider model. The admin can change the real models.
function realModel(id, shared) {
 if (id === 'reminder-pro') return (shared && shared.proModel) || 'brewkeg-pro';
 return (shared && shared.model) || 'brewkeg-nano';
}

// POST /api/ai
// Body: { path: "/models" | "/chat/completions", body?: {...} }
// Sign in first. Uses the user's own key when they saved one, else the admin shared key.
export async function onRequestPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: 'Cloudflare storage is not set up yet.' }, 503);

 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);

 let input;
 try {
 input = await request.json();
 } catch {
 return json({ error: 'The request body is not valid JSON.' }, 400);
 }

 const path = String(input?.path || '');
 const method = ROUTES[path];
 if (!method) return json({ error: 'Unsupported AI route.' }, 400);

 // Load the user's own connection (optional) and the admin shared connection.
 let own = null;
 try {
 const raw = await env.REMINDER_KV.get(await storageKey(code));
 if (raw) own = JSON.parse(raw);
 } catch {
 own = null;
 }
 let shared = null;
 try {
 const rawShared = await env.REMINDER_KV.get('admin:shared');
 if (rawShared) shared = JSON.parse(rawShared);
 } catch {
 shared = null;
 }

 const useOwn = !!(own && own.apiBaseUrl && own.apiKey);
 const base = useOwn ? own.apiBaseUrl : shared && shared.apiBaseUrl;
 const key = useOwn ? own.apiKey : shared && shared.apiKey;
 if (!base || !key) {
 return json({ error: 'The AI is not connected yet. Ask the admin to add the shared key.' }, 503);
 }

 // Models list: branded names for shared-key users, real list only for own-key users.
 if (path === '/models' && !useOwn) {
 return json({ data: BRANDED_MODELS });
 }

 let target;
 try {
 target = new URL(base.replace(/\/+$/, '') + path);
 if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Error('bad protocol');
 } catch {
 return json({ error: 'The AI base URL is not valid.' }, 400);
 }

 // Reminder Pro is part of the Pro plan. Check the account plan before we forward.
 const body = { ...(input.body ?? {}) };
 if (body.model === 'reminder-pro' && !useOwn) {
 const email = code.replace(/^user:/, '');
 const user = await getUserByEmail(env, email);
 if (!user || user.plan !== 'pro') {
 return json({ error: 'Reminder Pro is part of the Pro plan. Choose Reminder 1.0, or ask the admin to upgrade your plan.' }, 403);
 }
 }

 // Map branded model ids to real models before forwarding.
 if (typeof body.model === 'string' && body.model.startsWith('reminder-')) {
 body.model = realModel(body.model, shared);
 }

 const headers = {};
 headers.Authorization = 'Bearer ' + key;
 const init = { method, headers };
 if (method === 'POST') {
 headers['Content-Type'] = 'application/json';
 init.body = JSON.stringify(body);
 }

 let res;
 try {
 res = await fetch(target.toString(), init);
 } catch {
 return json({ error: 'The AI endpoint could not be reached. Check the connection.' }, 502);
 }

 // Stream the answer straight back so the user sees words as they arrive (faster feel).
 const contentType = res.headers.get('content-type') || 'application/json; charset=utf-8';
 return new Response(res.body, {
 status: res.status,
 headers: {
 'Content-Type': contentType,
 'Cache-Control': 'no-store',
 },
 });
}