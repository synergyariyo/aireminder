import { cleanSettings, getSessionEmail, hasSharedKey, json, publicSettings, resolveCode, storageKey } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind a KV namespace named REMINDER_KV to this project.';

// GET /api/settings -> load the saved connection for the signed-in user (or sync code)
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const raw = await env.REMINDER_KV.get(await storageKey(code));
 if (!raw) return json({ error: 'No settings were found yet.' }, 404);
 // Tell the client only that a shared key is live. The key itself never leaves the server.
 const pub = publicSettings(JSON.parse(raw));
 pub.sharedKey = await hasSharedKey(env);
 return json(pub);
}

// PUT /api/settings -> save the connection. A user's own key is optional.
export async function onRequestPut(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);

 let body;
 try {
 body = await request.json();
 } catch {
 return json({ error: 'The request body is not valid JSON.' }, 400);
 }

 const key = await storageKey(code);
 let old = null;
 try {
 const raw = await env.REMINDER_KV.get(key);
 old = raw ? JSON.parse(raw) : null;
 } catch {
 old = null;
 }

 // Update only the fields that were sent. Every other saved setting stays as the user set it.
 // This protects manual settings from being reset by partial saves or future app updates.
 const sent = body && typeof body === 'object' ? body : {};
 const merged = { ...(old || {}) };
 for (const k of Object.keys(sent)) merged[k] = sent[k];
 const next = cleanSettings(merged);
 // With an account there is no required base URL: the shared admin key is used when empty.
 if (!next.apiBaseUrl && !code.startsWith('user:')) return json({ error: 'Add an API base URL first.' }, 400);
 // An empty key field means "keep the key that is already saved". A request that also clears
 // the base URL (remove own key) is allowed to clear the key too.
 if (!next.apiKey && old && old.apiKey && !(body.apiBaseUrl === '' && body.apiKey === '')) {
 next.apiKey = old.apiKey;
 }

 // Keep fields that this server version does not know yet, so data from newer app versions is never dropped.
 const saved = { ...(old || {}), ...next };
 await env.REMINDER_KV.put(key, JSON.stringify(saved));
 const pub = publicSettings(saved);
 pub.sharedKey = await hasSharedKey(env);
 return json(pub);
}