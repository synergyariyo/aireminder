import { json } from '../_shared.js';

// Public: top 10 users by goals smashed (check-ins done).
// Ranking: most check-ins wins; ties go to the older account.
export async function onRequestGet(context) {
 const { env } = context;
 if (!env || !env.REMINDER_KV) return json({ items: [] });
 try {
  const keys = [];
  let cursor;
  do {
   const res = await env.REMINDER_KV.list({ prefix: 'user:', cursor });
   for (const k of res.keys) keys.push(k.name);
   cursor = res.cursor;
  } while (cursor);
  const rows = [];
  for (const key of keys) {
   let raw;
   try {
    raw = await env.REMINDER_KV.get(key);
   } catch {
    continue;
   }
   if (!raw) continue;
   let u;
   try {
    u = JSON.parse(raw);
   } catch {
    continue;
   }
   if (!u || typeof u !== 'object') continue;
   const checkins = Array.isArray(u.checkins) ? u.checkins : [];
   rows.push({
    name: String(u.name || u.email || 'User').slice(0, 60),
    plan: String(u.plan || 'free').slice(0, 10),
    smashed: checkins.length,
    at: Number(u.createdAt || 0),
   });
  }
  rows.sort((a, b) => (b.smashed - a.smashed) || ((a.at || 0) - (b.at || 0)));
  const items = rows.slice(0, 10).map((r, i) => ({
    rank: i + 1,
    name: r.name,
    plan: r.plan,
    smashed: r.smashed,
  }));
  return json({ items });
 } catch {
  return json({ items: [] });
 }
}
