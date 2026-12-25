import { AI_LIMITS, consumeAiQuota, getUserByEmail, json, limitMessage, resolveCode, storageKey } from '../_shared.js';

const ROUTES = { '/models': 'GET', '/chat/completions': 'POST' };

// Models shown to normal users. The real provider names stay hidden.
const BRANDED_MODELS = [
 { id: 'reminder-1.0', object: 'model', owned_by: 'reminder', display: 'Reminder 1.0' },
 { id: 'reminder-pro', object: 'model', owned_by: 'reminder', display: 'Reminder Pro' },
];

// Branded id -> real provider model. The admin can change the real models.
export function realModel(id, shared) {
 if (id === 'reminder-pro') return (shared && shared.proModel) || 'brewkeg-pro';
 return (shared && shared.model) || 'brewkeg-nano';
}

/** Build the full target URL from a saved base URL and a route path. Null when the URL is not valid. */
export function providerUrl(base, path) {
 try {
 const target = new URL(String(base || '').replace(/\/+$/, '') + path);
 if (target.protocol !== 'https:' && target.protocol !== 'http:') return null;
 return target;
 } catch {
 return null;
 }
}

/** Send one request to a provider. Returns the Response, or null when the network fails. */
export async function sendToProvider(target, method, key, body) {
 const headers = { Authorization: 'Bearer ' + key };
 const init = { method, headers };
 if (method === 'POST') {
 headers['Content-Type'] = 'application/json';
 init.body = JSON.stringify(body);
 }
 try {
 return await fetch(target.toString(), init);
 } catch {
 return null;
 }
}

/** Stream the provider answer straight back to the user. */
export function relay(res) {
 const contentType = res.headers.get('content-type') || 'application/json; charset=utf-8';
 return new Response(res.body, {
 status: res.status,
 headers: {
 'Content-Type': contentType,
 'Cache-Control': 'no-store',
 },
 });
}

async function readSaved(env, code) {
 try {
 const raw = await env.REMINDER_KV.get(await storageKey(code));
 const s = raw ? JSON.parse(raw) : null;
 return s && typeof s === 'object' ? s : null;
 } catch {
 return null;
 }
}

async function readShared(env) {
 try {
 const raw = await env.REMINDER_KV.get('admin:shared');
 const s = raw ? JSON.parse(raw) : null;
 return s && typeof s === 'object' ? s : null;
 } catch {
 return null;
 }
}

// POST /api/ai
// Body: { path: "/models" | "/chat/completions", body?: {...} }
// Sign in first. Uses the user's own key when it works, else the admin shared key.
// A broken or old own key never blocks the shared key: we fall back to it automatically.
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
 const own = await readSaved(env, code);
 const shared = await readShared(env);
 const ownOk = !!(own && own.apiBaseUrl && own.apiKey);
 const sharedOk = !!(shared && shared.apiBaseUrl && shared.apiKey);
 if (!ownOk && !sharedOk) {
 return json({ error: 'The AI is not connected yet. Ask the admin to add the shared key.' }, 503);
 }

 // Models list: branded names for shared-key users, real list only for own-key users.
 if (path === '/models') {
 if (!ownOk) return json({ data: BRANDED_MODELS });
 const ownTarget = providerUrl(own.apiBaseUrl, path);
 const ownRes = ownTarget ? await sendToProvider(ownTarget, 'GET', own.apiKey) : null;
 if (ownRes && ownRes.ok) return relay(ownRes);
 // The own key failed. Shared-key users see the branded list instead of an error.
 if (sharedOk) return json({ data: BRANDED_MODELS });
 if (ownRes) return relay(ownRes);
 return json({ error: 'The AI endpoint could not be reached. Check the connection.' }, 502);
 }

 // Chat completions. Always work on a copy so we can change the model for each provider.
 const body = { ...(input.body ?? {}) };
 const requested = typeof body.model === 'string' ? body.model.trim() : '';
 const wantsPro = requested === 'reminder-pro';
 const email = code.replace(/^user:/, '');
 const user = await getUserByEmail(env, email);
 const plan = user && user.plan === 'pro' ? 'pro' : 'free';

 // Reminder Pro is part of the Pro plan.
 if (wantsPro && plan !== 'pro') {
 return json({ error: 'Reminder Pro is part of the Pro plan. Choose Reminder 1.0, or ask the admin to upgrade your plan.' }, 403);
 }

 // Limit AI calls for each user. This stops loops and abuse, so tokens are never spent without end.
 const quota = await consumeAiQuota(env, 'user:' + email, AI_LIMITS[plan]);
 if (!quota.ok) {
 return json({ error: limitMessage(quota.retryAfter), limit: true }, 429, { 'Retry-After': String(quota.retryAfter) });
 }

 // Shared key: the admin's model is always used, so an old model name saved on a user's
 // device can never break the request. The real provider names stay hidden.
 const sharedBody = { ...body, model: realModel(wantsPro ? 'reminder-pro' : 'reminder-1.0', shared) };
 // Own key: keep the user's own model name unless it is a branded id.
 const ownBody = { ...body };
 if (!requested || requested.startsWith('reminder-')) {
 ownBody.model = realModel(wantsPro ? 'reminder-pro' : 'reminder-1.0', shared);
 }

 // 1) Try the user's own key first (when saved).
 let ownRes = null;
 if (ownOk) {
 const ownTarget = providerUrl(own.apiBaseUrl, path);
 if (ownTarget) ownRes = await sendToProvider(ownTarget, 'POST', own.apiKey, ownBody);
 // The own key answered fine: use it.
 if (ownRes && ownRes.ok) return relay(ownRes);
 }

 // 2) Own key missing, rejected, out of quota or unreachable: use the shared key.
 if (sharedOk) {
 const sharedTarget = providerUrl(shared.apiBaseUrl, path);
 if (!sharedTarget) {
 if (ownRes) return relay(ownRes);
 return json({ error: 'The AI base URL is not valid.' }, 400);
 }
 // Total shared-key calls are also capped, across all users.
 const sharedQuota = await consumeAiQuota(env, 'shared', AI_LIMITS.shared);
 if (!sharedQuota.ok) {
 if (ownRes) return relay(ownRes);
 return json({ error: limitMessage(sharedQuota.retryAfter), limit: true }, 429, { 'Retry-After': String(sharedQuota.retryAfter) });
 }
 const sharedRes = await sendToProvider(sharedTarget, 'POST', shared.apiKey, sharedBody);
 if (sharedRes) return relay(sharedRes);
 if (ownRes) return relay(ownRes);
 return json({ error: 'The AI endpoint could not be reached. Check the connection.' }, 502);
 }

 // 3) No shared key: show the own-key answer, or a clear error when the network failed.
 if (ownRes) return relay(ownRes);
 return json({ error: 'The AI endpoint could not be reached. Check the connection.' }, 502);
}
