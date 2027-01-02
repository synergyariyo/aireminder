import { getSessionEmail, json } from '../_shared.js';

// Posts: a public feed of goal updates and encouragement.
// A post has a title, a text, an optional image (data URL) and a time.
// Anyone signed in can post. The feed is public to everyone.

const MAX_POSTS = 200;

function cleanPost(input) {
 if (!input || typeof input !== 'object') return null;
 const title = String(input.title || '').trim();
 const text = String(input.text || '').trim();
 if (!title && !text) return null;
 return {
  id: String(input.id || ''),
  title: title.slice(0, 120),
  text: text.slice(0, 2000),
  image: typeof input.image === 'string' && input.image.startsWith('data:image') ? input.image.slice(0, 2000000) : '',
  at: Number(input.at) || Date.now(),
 };
}

// Public: all posts, newest first.
export async function onRequestGet(context) {
 const { env } = context;
 if (!env || !env.REMINDER_KV) return json({ items: [] });
 try {
  const keys = [];
  let cursor;
  do {
   const res = await env.REMINDER_KV.list({ prefix: 'post:', cursor });
   for (const k of res.keys) keys.push(k.name);
   cursor = res.cursor;
  } while (cursor);
  const items = [];
  for (const key of keys) {
   let raw;
   try {
    raw = await env.REMINDER_KV.get(key);
   } catch {
    continue;
   }
   if (!raw) continue;
   try {
    const p = cleanPost(JSON.parse(raw));
    if (p) items.push(p);
   } catch {
    /* skip broken entries */
   }
  }
  items.sort((a, b) => b.at - a.at);
  return json({ items: items.slice(0, MAX_POSTS) });
 } catch {
  return json({ items: [] });
 }
}

// Signed in: create a post.
export async function onRequestPost(context) {
 const { env, request } = context;
 if (!env || !env.REMINDER_KV) return json({ error: 'Cloudflare storage is not set up.' }, 500);
 try {
  const email = await getSessionEmail(request, env);
  if (!email) return json({ error: 'Sign in first.' }, 401);
  const body = await request.json().catch(() => ({}));
  const p = cleanPost(body);
  if (!p) return json({ error: 'Add a title or text.' }, 400);
  if (!p.id) p.id = 'p' + Date.now() + Math.floor(Math.random() * 1000);
  await env.REMINDER_KV.put('post:' + p.id, JSON.stringify(p));
  return json({ ok: true });
 } catch {
  return json({ error: 'Could not save the post.' }, 500);
 }
}
