// Cloudflare Worker entry for AI Reminder.
// It serves the built app from ./dist and handles the /api routes with the same
// code as the Pages Functions in functions/api/.
import { json, SECURITY_HEADERS } from '../functions/_shared.js';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
  "img-src 'self' data: blob: https://i.ytimg.com",
  "frame-ancestors 'none'",
].join('; ');

async function serveAsset(env, request) {
  const res = await env.ASSETS.fetch(request);
  const headers = new Headers(res.headers);
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', CSP);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
import { onRequestGet as getSettings, onRequestPut as putSettings } from '../functions/api/settings.js';
import { onRequestPost as postAi } from '../functions/api/ai.js';
import { onRequestGet as getData, onRequestPut as putData, onRequestMissed as getMissed, onRequestBackup as getBackup } from '../functions/api/data.js';
import { onRequestGet as getShare, onRequestPost as postShare } from '../functions/api/share.js';
import { onRequestGet as getHistory, onRequestPost as postHistory, cleanReminderEntries, mergeReminderEntries } from '../functions/api/history.js';
import { onRequestPost as postRead } from '../functions/api/read.js';
import { onRequestPost as postTranscribe } from '../functions/api/transcribe.js';
import { onRequestGet as getSupport, onRequestPost as postSupport } from '../functions/api/support.js';
import { onRequestGet as getReviews } from '../functions/api/reviews.js';
import { onRequestPost as postAuth, onRequestDelete as deleteAuth, onRequestGet as getMe } from '../functions/api/auth.js';
import { onRequestGet as getAdmin, onRequestPost as postAdmin } from '../functions/api/admin.js';
import { onRequestGet as getPush, onRequestPost as postPush } from '../functions/api/push.js';
import { sendPush, vapidPublicKey } from './pushlib.js';

// Runs every minute (see [triggers] in wrangler.toml).
// For each signed-in user who turned on "Remind me even when the app is closed":
// - if a goal's time has come (in the user's own timezone) and the goal is not done today,
// send a real push notification to every device the user saved,
// - and store it as a missed reminder so the app can show and speak it when it opens.
async function scheduled(controller, env) {
 if (!env.REMINDER_KV) return;
 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 return;
 }
 const now = new Date();
 const hashKey = async (prefix, text) => {
 const bytes = new TextEncoder().encode(prefix + text);
 const digest = await crypto.subtle.digest('SHA-256', bytes);
 return prefix + ':' + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
 };
 for (const email of index) {
 try {
 const code = 'user:' + String(email).toLowerCase();
 const settingsRaw = await env.REMINDER_KV.get(await hashKey('settings', 'ai-reminder-settings:' + code));
 if (!settingsRaw) continue;
 const settings = JSON.parse(settingsRaw);
 if (!settings || settings.notifyWhenClosed !== true) continue;
 const dataRaw = await env.REMINDER_KV.get(await hashKey('data', 'ai-reminder-data:' + code));
 if (!dataRaw) continue;
 const data = JSON.parse(dataRaw);
 const goals = Array.isArray(data.goals) ? data.goals : [];
 const checkins = Array.isArray(data.checkins) ? data.checkins : [];
 // Work in the user's own timezone, so a 9:00 PM goal fires at 9:00 PM for them.
 const tzName = typeof settings.timezone === 'string' ? settings.timezone.trim() : '';
 let userNow = now;
 if (tzName) {
 try {
 userNow = new Date(now.toLocaleString('en-US', { timeZone: tzName }));
 } catch {
 userNow = now;
 }
 }
 const today = `${userNow.getFullYear()}-${String(userNow.getMonth() + 1).padStart(2, '0')}-${String(userNow.getDate()).padStart(2, '0')}`;
 const nowMins = userNow.getHours() * 60 + userNow.getMinutes();
 const fired = [];
 for (const g of goals) {
 if (!g || g.archived || !g.targetTime) continue;
 if (g.targetDate && g.targetDate !== today) continue;
 if (checkins.some((c) => c && c.goalId === g.id && c.date === today)) continue;
 const key = `fired:${email}:${g.id}:${today}`;
 if (await env.REMINDER_KV.get(key)) continue;
 const [h, m] = String(g.targetTime).split(':').map(Number);
 const at = (h || 0) * 60 + (m || 0);
 // Fire once, in the few minutes after the set time, so a late cron run does not repeat it.
 if (nowMins < at || nowMins > at + 3) continue;
 await env.REMINDER_KV.put(key, '1', { expirationTtl: 86400 * 2 });
 fired.push({ id: String(g.id || ''), title: String(g.title || 'Your goal').slice(0, 140), notes: String(g.notes || '').slice(0, 200) });
 }
 if (!fired.length) continue;
 // 1) Real push notifications to every saved device (works when the app is closed).
 let subs = [];
 try {
 const raw = await env.REMINDER_KV.get('pushsubs:' + email);
 subs = raw ? JSON.parse(raw) : [];
 if (!Array.isArray(subs)) subs = [];
 } catch {
 subs = [];
 }
 for (const g of fired) {
 const payload = { title: `AI Reminder \u00b7 ${g.title}`, body: g.notes || `It is time for: ${g.title}`, tag: `goal-${g.id}` };
 for (const s of subs) {
 try {
 await sendPush(s, payload);
 } catch {
 /* one bad device must not stop the others */
 }
 }
 }
 // 2) Add each sent reminder to the user's history list, for the History page in the app.
 try {
 const hkey = 'hist:' + String(email).toLowerCase();
 const hraw = await env.REMINDER_KV.get(hkey);
 const hold = hraw ? JSON.parse(hraw) : [];
 const fresh = cleanReminderEntries(
 fired.map((f) => ({ goalId: f.id, title: f.title, date: today, at: now.getTime() }))
 );
 const merged = mergeReminderEntries(hold, fresh);
 await env.REMINDER_KV.put(hkey, JSON.stringify(merged));
 } catch {
 /* best effort */
 }
 // 3) Save the missed reminders so the app can show and speak them when it opens.
 try {
 const raw = await env.REMINDER_KV.get('missed:' + email);
 const list = raw ? JSON.parse(raw) : [];
 list.push(...fired.map((f) => ({ title: f.title, notes: f.notes, at: nowMins })));
 await env.REMINDER_KV.put('missed:' + email, JSON.stringify(list.slice(-50)), { expirationTtl: 86400 * 2 });
 } catch {
 /* best effort */
 }
 } catch {
 /* one broken user must not stop the others */
 }
 }
}

export default {
 async scheduled(controller, env) {
 try {
 await scheduled(controller, env);
 } catch {
 /* never crash the cron */
 }
 },
 async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    // Block cross-site form posts. The session cookie is SameSite=Lax; this adds a second lock.
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const origin = request.headers.get('origin');
      if (origin) {
        let originHost = '';
        try {
          originHost = new URL(origin).host;
        } catch {
          originHost = '';
        }
        if (!originHost || originHost !== url.host) return json({ error: 'Cross-site request blocked.' }, 403);
      }
    }

    if (path === '/api/settings') {
      if (request.method === 'GET') return getSettings({ request, env });
      if (request.method === 'PUT') return putSettings({ request, env });
      return json({ error: 'Method not allowed.' }, 405);
    }
     if (path === '/api/ai') {
 if (request.method === 'POST') return postAi({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/data') {
 if (request.method === 'GET') return getData({ request, env });
 if (request.method === 'PUT') return putData({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/data/missed') {
 if (request.method === 'GET') return getMissed({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/data/backup') {
 if (request.method === 'GET') return getBackup({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/share') {
 if (request.method === 'GET') return getShare({ request, env });
 if (request.method === 'POST') return postShare({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/history') {
 if (request.method === 'GET') return getHistory({ request, env });
 if (request.method === 'POST') return postHistory({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/push') {
 if (request.method === 'GET') return getPush({ request, env });
 if (request.method === 'POST') return postPush({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/push/key') {
 if (request.method === 'GET') return json({ key: vapidPublicKey() });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/read') {
 if (request.method === 'POST') return postRead({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/auth') {
 if (request.method === 'POST') return postAuth({ request, env });
 if (request.method === 'DELETE') return deleteAuth({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/auth/me') {
 if (request.method === 'GET') return getMe({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/admin') {
 if (request.method === 'GET') return getAdmin({ request, env });
 if (request.method === 'POST') return postAdmin({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/reviews') {
 if (request.method === 'GET') return getReviews({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/support') {
 if (request.method === 'GET') return getSupport({ request, env });
 if (request.method === 'POST') return postSupport({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }

 if (path === '/api/transcribe') {
 if (request.method === 'POST') return postTranscribe({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
    if (path.startsWith('/api/')) return json({ error: 'Not found.' }, 404);

    return serveAsset(env, request);
  },
};
