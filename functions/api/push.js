import { json, resolveCode } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace to this Worker.';
const MAX_BYTES = 1_000_000;

function cleanSub(input) {
 if (!input || typeof input !== 'object') return null;
 const endpoint = typeof input.endpoint === 'string' ? input.endpoint.trim().slice(0, 500) : '';
 const keys = input.keys && typeof input.keys === 'object' ? input.keys : null;
 const p256dh = keys && typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
 const auth = keys && typeof keys.auth === 'string' ? keys.auth.trim() : '';
 if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) return null;
 return { endpoint, keys: { p256dh, auth }, savedAt: Date.now() };
}

/** GET /api/push -> { subscribed: boolean } */
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const email = code.replace(/^user:/, '');
 let count = 0;
 try {
 const raw = await env.REMINDER_KV.get('pushsubs:' + email);
 const list = raw ? JSON.parse(raw) : [];
 count = Array.isArray(list) ? list.length : 0;
 } catch {
 count = 0;
 }
 return json({ subscribed: count > 0 });
}

/** POST /api/push -> save one push subscription. Body: { subscription, remove?: true } */
export async function onRequestPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const email = code.replace(/^user:/, '');
 let body;
 try {
 body = await request.json();
 } catch {
 return json({ error: 'The request could not be read.' }, 400);
 }
 const sub = cleanSub(body?.subscription);
 let list = [];
 try {
 const raw = await env.REMINDER_KV.get('pushsubs:' + email);
 list = raw ? JSON.parse(raw) : [];
 if (!Array.isArray(list)) list = [];
 } catch {
 list = [];
 }
 if (body?.remove) {
 // Drop every subscription that points at this endpoint.
 list = sub ? list.filter((s) => s.endpoint !== sub.endpoint) : [];
 } else if (sub) {
 // Keep one entry per endpoint, newest first, at most 10 devices.
 list = [sub, ...list.filter((s) => s.endpoint !== sub.endpoint)].slice(0, 10);
 }
 try {
 await env.REMINDER_KV.put('pushsubs:' + email, JSON.stringify(list), { expirationTtl: 60 * 86400 });
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 return json({ ok: true, count: list.length });
}
