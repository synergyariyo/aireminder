import { dataKey, json, resolveCode } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace to this Worker.';
const MAX_BYTES = 1_000_000;

function cleanDocs(input) {
 if (!Array.isArray(input)) return [];
 return input.slice(0, 15).map((d) => ({
 id: String(d?.id || '').slice(0, 40),
 name: String(d?.name || '').slice(0, 200),
 size: Number(d?.size) || 0,
 kind: d?.kind === 'text' ? 'text' : 'other',
 text: String(d?.text || '').slice(0, 20000),
 addedAt: Number(d?.addedAt) || Date.now(),
 })).filter((d) => d.id);
}

function cleanMessages(input) {
 if (!Array.isArray(input)) return [];
 return input.slice(-200).map((m) => ({
 id: String(m?.id || '').slice(0, 40),
 role: m?.role === 'assistant' ? 'assistant' : 'user',
 content: String(m?.content || '').slice(0, 8000),
 ts: Number(m?.ts) || Date.now(),
 })).filter((m) => m.id);
}

function cleanGoals(input) {
 if (!Array.isArray(input)) return [];
 return input.slice(0, 500).map((g) => ({
 id: String(g?.id || '').slice(0, 40),
 title: String(g?.title || '').slice(0, 140),
 notes: g?.notes ? String(g.notes).slice(0, 500) : undefined,
 category: String(g?.category || 'Personal').slice(0, 20),
 cadence: ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'].includes(g?.cadence)
 ? g.cadence
 : 'daily',
 targetDate: /^\d{4}-\d{2}-\d{2}$/.test(g?.targetDate) ? g.targetDate : undefined,
 targetTime: /^\d{2}:\d{2}$/.test(g?.targetTime) ? g.targetTime : undefined,
 intervalDays: Number(g?.intervalDays) > 0 ? Math.min(3650, Math.round(Number(g.intervalDays))) : undefined,
 createdAt: Number(g?.createdAt) || Date.now(),
 archived: !!g?.archived,
 milestones: Array.isArray(g?.milestones)
 ? g.milestones.slice(0, 60).map((m) => ({
 id: String(m?.id || '').slice(0, 40),
 title: String(m?.title || '').slice(0, 140),
 done: !!m?.done,
 })).filter((m) => m.id && m.title)
 : undefined,
 })).filter((g) => g.id && g.title);
}

function cleanCheckins(input) {
 if (!Array.isArray(input)) return [];
 return input.slice(-3000).map((c) => ({
 goalId: String(c?.goalId || '').slice(0, 40),
 date: String(c?.date || '').slice(0, 10),
 })).filter((c) => c.goalId && /^\d{4}-\d{2}-\d{2}$/.test(c.date));
}

// GET /api/data -> load goals, check-ins, documents and chat from Cloudflare KV
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const raw = await env.REMINDER_KV.get(await dataKey(code));
 if (!raw) {
 return json({ empty: true, goals: [], checkins: [], docs: [], messages: [], lastBriefing: null });
 }
 try {
 const data = JSON.parse(raw);
 return json({
 empty: false,
 goals: cleanGoals(data.goals),
 checkins: cleanCheckins(data.checkins),
 docs: cleanDocs(data.docs),
 messages: cleanMessages(data.messages),
 lastBriefing: typeof data.lastBriefing === 'string' ? data.lastBriefing : null,
 updatedAt: data.updatedAt || 0,
 });
 } catch {
 return json({ error: 'The saved data could not be read.' }, 500);
 }
}

// PUT /api/data -> save goals, check-ins, documents and chat to Cloudflare KV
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

 const payload = JSON.stringify({
 goals: cleanGoals(body.goals),
 checkins: cleanCheckins(body.checkins),
 docs: cleanDocs(body.docs),
 messages: cleanMessages(body.messages),
 lastBriefing: typeof body.lastBriefing === 'string' ? body.lastBriefing : null,
 updatedAt: Date.now(),
 });
 if (payload.length > MAX_BYTES) {
 return json({ error: 'This backup is too big. Remove some documents or clear old chat, then try again.' }, 413);
 }

 await env.REMINDER_KV.put(await dataKey(code), payload);
 return json({ ok: true });
}