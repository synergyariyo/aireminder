import { json, resolveCode } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace to this Worker.';
const MAX_ENTRIES = 1000;

// Clean one reminder log entry. The id is "goalId:date", so a reminder is stored only once per goal per day.
export function cleanReminderEntries(input) {
 if (!Array.isArray(input)) return [];
 const out = [];
 for (const e of input.slice(-200)) {
 const goalId = String(e?.goalId || '').slice(0, 40);
 const date = /^\d{4}-\d{2}-\d{2}$/.test(String(e?.date || '')) ? String(e.date) : '';
 if (!goalId || !date) continue;
 out.push({
 id: `${goalId}:${date}`.slice(0, 80),
 goalId,
 title: String(e?.title || 'Goal').slice(0, 140),
 date,
 at: Number(e?.at) > 0 ? Math.floor(Number(e.at)) : Date.now(),
 });
 }
 return out;
}

/** Add entries to a saved list without doubles. The first saved copy keeps its time. */
export function mergeReminderEntries(oldList, newList) {
 const base = cleanReminderEntries(oldList);
 const seen = new Set(base.map((e) => e.id));
 for (const e of newList) {
 if (!seen.has(e.id)) {
 seen.add(e.id);
 base.push(e);
 }
 }
 base.sort((a, b) => a.at - b.at);
 return base.slice(-MAX_ENTRIES);
}

// GET /api/history -> reminders the server or the app sent for this user
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const email = code.replace(/^user:/, '');
 let sent = [];
 try {
 const raw = await env.REMINDER_KV.get('hist:' + email);
 const list = raw ? JSON.parse(raw) : [];
 sent = cleanReminderEntries(list);
 } catch {
 sent = [];
 }
 return json({ sent });
}

// POST /api/history -> add reminders the app sent to the saved list
export async function onRequestPost(context) {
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
 const fresh = cleanReminderEntries(body?.entries);
 if (!fresh.length) return json({ ok: true, added: 0 });
 const email = code.replace(/^user:/, '');
 const key = 'hist:' + email;
 let old = [];
 try {
 const raw = await env.REMINDER_KV.get(key);
 old = raw ? JSON.parse(raw) : [];
 } catch {
 old = [];
 }
 const before = Array.isArray(old) ? old.length : 0;
 const merged = mergeReminderEntries(old, fresh);
 try {
 await env.REMINDER_KV.put(key, JSON.stringify(merged));
 } catch {
 return json({ error: 'The reminder history could not be saved.' }, 500);
 }
 return json({ ok: true, added: Math.max(0, merged.length - before) });
}
