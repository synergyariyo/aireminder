import { json } from '../_shared.js';

const INDEX_KEY = 'fb:index';
const KEY_PREFIX = 'fb:';
const MAX_REVIEWS = 30;

// Public: reviews that people sent from the Support page, newest first.
// Only name, rating, message and time are shared. Emails never leave the server.
export async function onRequestGet(context) {
  const { env } = context;
  if (!env.REMINDER_KV) return json({ items: [] });
  try {
    let ids = [];
    const rawIds = await env.REMINDER_KV.get(INDEX_KEY);
    const parsed = rawIds ? JSON.parse(rawIds) : [];
    ids = Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    const items = [];
    for (const id of ids) {
      if (items.length >= MAX_REVIEWS) break;
      try {
        const raw = await env.REMINDER_KV.get(KEY_PREFIX + id);
        if (!raw) continue;
        const rec = JSON.parse(raw);
        if (!rec || rec.kind !== 'review') continue;
 if (rec.approved !== true) continue;
        const message = String(rec.message || '').trim();
        if (message.length < 15) continue;
        items.push({
          id,
          name: String(rec.name || '').slice(0, 60),
          rating: Math.max(0, Math.min(5, Number(rec.rating) || 0)),
          message: message.slice(0, 2000),
          at: Number(rec.at) || 0,
        });
      } catch {
        /* skip a broken entry */
      }
    }
    items.sort((a, b) => b.at - a.at);
    return json({ items: items.slice(0, MAX_REVIEWS) });
  } catch {
    return json({ items: [] });
  }
}
