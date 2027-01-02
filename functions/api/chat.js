import { getSessionEmail, json } from '../_shared.js';

// Team chat: messages between signed-in users, plus online status.
// A message is stored at "chat:<id>" with { id, from, text, at }.
// Online status: a key "online:<email>" with TTL, refreshed by the client.

// Online: who is online right now.
export async function onRequestGet(context) {
 const { env } = context;
 if (!env || !env.REMINDER_KV) return json({ messages: [], online: [] });
 try {
  const online = [];
  let cursor;
  do {
   const res = await env.REMINDER_KV.list({ prefix: 'online:', cursor });
   for (const k of res.keys) online.push(k.name.slice('online:'.length));
   cursor = res.cursor;
  } while (cursor);
  const messages = [];
  let cursor2;
  do {
   const res = await env.REMINDER_KV.list({ prefix: 'chat:', cursor: cursor2 });
   for (const k of res.keys) {
    let raw;
    try {
     raw = await env.REMINDER_KV.get(k.name);
    } catch {
     continue;
    }
    if (!raw) continue;
    try {
     const m = JSON.parse(raw);
     if (m && typeof m === 'object') messages.push({ id: m.id, from: m.from, text: m.text, at: m.at });
    } catch {
     /* skip broken entries */
    }
   }
   cursor2 = res.cursor;
  } while (cursor2);
  messages.sort((a, b) => b.at - a.at);
  return json({ messages: messages.slice(0, 200), online });
 } catch {
  return json({ messages: [], online: [] });
 }
}

// Send a message. Need sign in.
export async function onRequestPost(context) {
 const { env, request } = context;
 if (!env || !env.REMINDER_KV) return json({ error: 'Cloudflare storage is not set up.' }, 500);
 try {
  const email = await getSessionEmail(request, env);
  if (!email) return json({ error: 'Sign in first.' }, 401);
  const body = await request.json().catch(() => ({}));
  const text = String(body.text || '').trim();
  if (!text) return json({ error: 'Write a message.' }, 400);
  const msg = { id: 'm' + Date.now() + Math.floor(Math.random() * 1000), from: email, text: text.slice(0, 500), at: Date.now() };
  await env.REMINDER_KV.put('chat:' + msg.id, JSON.stringify(msg));
  return json({ ok: true });
 } catch {
  return json({ error: 'Could not save the message.' }, 500);
 }
}

// Mark the current user online. KV keys with a short TTL.
export async function onRequestPut(context) {
 const { env, request } = context;
 if (!env || !env.REMINDER_KV) return json({ error: 'Cloudflare storage is not set up.' }, 500);
 try {
  const email = await getSessionEmail(request, env);
  if (!email) return json({ error: 'Sign in first.' }, 401);
  await env.REMINDER_KV.put('online:' + email, '1', { expirationTtl: 45 });
  return json({ ok: true });
 } catch {
  return json({ error: 'Could not save status.' }, 500);
 }
}
