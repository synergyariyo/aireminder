import { clientIp, getSessionEmail, getUserByEmail, json, randomHex, rateLimit } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace to this Worker.';
const INDEX_KEY = 'fb:index';
const KEY_PREFIX = 'fb:';

// A short label for a text, so we can spot the same message sent twice.
async function fingerprint(text) {
 const bytes = new TextEncoder().encode(text);
 const digest = await crypto.subtle.digest('SHA-256', bytes);
 return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function requireAdmin(request, env) {
  const email = await getSessionEmail(request, env);
  if (!email) return { error: 'You must be signed in.' };
  const user = await getUserByEmail(env, email);
  if (!user || user.role !== 'admin') return { error: 'This area is only for the admin.' };
  return { user };
}

async function readAll(env) {
  let ids = [];
  try {
    const raw = await env.REMINDER_KV.get(INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    ids = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    ids = [];
  }
  const items = [];
  for (const id of ids) {
    try {
      const raw = await env.REMINDER_KV.get(KEY_PREFIX + id);
      if (!raw) continue;
      const rec = JSON.parse(raw);
      if (rec && typeof rec === 'object') items.push({ id, ...rec });
    } catch {
      /* skip a broken entry */
    }
  }
  return items.sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
}

async function writeIndex(env, ids) {
  try {
    await env.REMINDER_KV.put(INDEX_KEY, JSON.stringify(ids.slice(0, 500)));
  } catch {
    /* best effort */
  }
}

// GET /api/support — admin only: every feedback and review, newest first.
export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
  const auth = await requireAdmin(request, env);
  if (auth.error) return json({ error: auth.error }, 403);
  try {
    const items = await readAll(env);
    return json({ items, unread: items.filter((i) => !i.read).length });
  } catch {
    return json({ error: 'Cloudflare storage did not answer. Try again.' }, 500);
  }
}

// POST /api/support — anyone can send feedback from the Support page.
// The admin can also mark one entry as read: { action: 'read', id }.
export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'The request body is not valid JSON.' }, 400);
  }

  const action = String(body?.action || '');

  if (action === 'read') {
    const auth = await requireAdmin(request, env);
    if (auth.error) return json({ error: auth.error }, 403);
    const id = String(body?.id || '').slice(0, 80);
    if (!/^[a-z0-9-]+$/i.test(id)) return json({ error: 'Add the feedback id.' }, 400);
    try {
      const raw = await env.REMINDER_KV.get(KEY_PREFIX + id);
      if (!raw) return json({ error: 'That message was not found.' }, 404);
      const item = JSON.parse(raw);
      item.read = true;
      await env.REMINDER_KV.put(KEY_PREFIX + id, JSON.stringify(item));
      return json({ ok: true });
    } catch {
      return json({ error: 'Cloudflare storage did not answer. Try again.' }, 500);
    }
  }

  if (action === 'approve') {
 const auth = await requireAdmin(request, env);
 if (auth.error) return json({ error: auth.error }, 403);
 const id = String(body?.id || '').slice(0, 80);
 if (!/^[a-z0-9-]+$/i.test(id)) return json({ error: 'Add the review id.' }, 400);
 try {
 const raw = await env.REMINDER_KV.get(KEY_PREFIX + id);
 if (!raw) return json({ error: 'That message was not found.' }, 404);
 const item = JSON.parse(raw);
 item.approved = true;
 item.read = true;
 await env.REMINDER_KV.put(KEY_PREFIX + id, JSON.stringify(item));
 return json({ ok: true });
 } catch {
 return json({ error: 'Cloudflare storage did not answer. Try again.' }, 500);
 }
 }

 // New message from the public Support page.
  const limit = await rateLimit(env, 'support:' + clientIp(request), 10, 3600);
  if (!limit.ok) {
    return json({ error: 'Too many messages from this device. Wait a few minutes and try again.' }, 429, {
      'Retry-After': String(limit.retryAfter),
    });
  }

  // Guard 1: a hidden field that people never fill. Bots do. Accept it as if it worked,
  // but do not store it, so a bot learns nothing.
  const trap = String(body?.company || '').trim();
  if (trap) return json({ ok: true, id: '' });

  const kind = ['feedback', 'review', 'problem'].includes(body?.kind) ? body.kind : 'feedback';
  const name = String(body?.name || '').trim().slice(0, 60);
  const email = String(body?.email || '').trim().toLowerCase().slice(0, 120);
  const rating = Math.max(0, Math.min(5, Math.round(Number(body?.rating) || 0)));
  const message = String(body?.message || '').trim().slice(0, 2000);
  // Guard 2: one short line of junk is not a message. Real feedback is longer.
  if (message.length < 15) return json({ error: 'Write a little more, so we can help. Ten words is enough.' }, 400);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Check the email address.' }, 400);

  // Guard 3: the same text from the same device within one hour is a repeat, not new feedback.
  const textKey = 'fbdup:' + await fingerprint(message.toLowerCase().replace(/\s+/g, ' ')) + ':' + clientIp(request);
  try {
  const seen = await env.REMINDER_KV.get(textKey);
  if (seen) return json({ error: 'You already sent this message. The admin has it.' }, 409);
  } catch {
  /* if storage does not answer, still take the message */
  }

  // Guard 4: a cap on all messages for the whole day, from every device. This is the last
  // line if many devices send junk at once.
  const day = new Date().toISOString().slice(0, 10);
  const total = await rateLimit(env, 'support-day:' + day, 300, 86400);
  if (!total.ok) return json({ error: 'We have many messages today. Please email us instead.' }, 429);

  const id = `${Date.now().toString(36)}-${randomHex(3)}`;
  const item = { id, kind, name, email, rating, message, read: false, approved: false, at: Date.now() };
   try {
 await env.REMINDER_KV.put(KEY_PREFIX + id, JSON.stringify(item));
 try {
 await env.REMINDER_KV.put(textKey, id, { expirationTtl: 3600 });
 } catch {
 /* best effort */
 }
 let ids = [];
    try {
      const raw = await env.REMINDER_KV.get(INDEX_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      ids = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      ids = [];
    }
    await writeIndex(env, [id, ...ids]);
    return json({ ok: true, id });
  } catch {
    return json({ error: 'Cloudflare storage did not answer. Try again.' }, 500);
  }
}
