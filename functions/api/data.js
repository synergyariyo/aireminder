import { dataKey, FREE_DOC_LIMIT, FREE_GOAL_LIMIT, FREE_MILESTONE_LIMIT, getUserPlan, json, PRO_DOC_LIMIT, resolveCode } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace to this Worker.';
const MAX_BYTES = 1_000_000;

function cleanDocs(input, limit = PRO_DOC_LIMIT) {
 if (!Array.isArray(input)) return [];
 return input.slice(0, limit).map((d) => ({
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

export function cleanGoals(input) {
 if (!Array.isArray(input)) return [];
 return input.slice(0, 500).map((g) => ({
 id: String(g?.id || '').slice(0, 40),
 title: String(g?.title || '').slice(0, 140),
 notes: g?.notes ? String(g.notes).slice(0, 500) : undefined,
 category: String(g?.category || 'Personal').slice(0, 20),
 cadence: ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'].includes(g?.cadence)
 ? g.cadence
 : 'daily',
 timeOfDay: ['morning', 'afternoon', 'evening', 'longterm'].includes(g?.timeOfDay) ? g.timeOfDay : undefined,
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

export function cleanCheckins(input) {
 if (!Array.isArray(input)) return [];
 return input.slice(-3000).map((c) => ({
 goalId: String(c?.goalId || '').slice(0, 40),
 date: String(c?.date || '').slice(0, 10),
 ...(Number(c?.ts) > 0 ? { ts: Math.floor(Number(c.ts)) } : {}),
 })).filter((c) => c.goalId && /^\d{4}-\d{2}-\d{2}$/.test(c.date));
}

export function cleanRewards(input) {
 const base = { bonusPoints: 0, coinsSpent: 0, seenBadges: [], seenRank: 0, claimedWeeks: [], lastDailyWin: '', claims: [] };
 if (!input || typeof input !== 'object') return base;
 return {
 bonusPoints: Math.max(0, Math.floor(Number(input.bonusPoints) || 0)),
 coinsSpent: Math.max(0, Math.floor(Number(input.coinsSpent) || 0)),
 seenBadges: Array.isArray(input.seenBadges) ? input.seenBadges.slice(0, 50).map((x) => String(x).slice(0, 40)) : [],
 seenRank: Math.max(0, Math.floor(Number(input.seenRank) || 0)),
 claimedWeeks: Array.isArray(input.claimedWeeks) ? input.claimedWeeks.slice(-200).map((x) => String(x).slice(0, 20)) : [],
 lastDailyWin: String(input.lastDailyWin || '').slice(0, 10),
 claims: Array.isArray(input.claims)
 ? input.claims.slice(0, 100).map((c) => ({
 id: String(c?.id || '').slice(0, 40),
 title: String(c?.title || '').slice(0, 120),
 cost: Math.max(0, Math.floor(Number(c?.cost) || 0)),
 code: String(c?.code || '').slice(0, 40),
 ts: Number(c?.ts) || Date.now(),
 })).filter((c) => c.id)
 : [],
 };
}

// GET /api/data -> load goals, check-ins, documents and chat from Cloudflare KV
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const raw = await env.REMINDER_KV.get(await dataKey(code));
 if (!raw) {
 return json({ empty: true, goals: [], checkins: [], docs: [], messages: [], rewards: cleanRewards(null), lastBriefing: null });
 }
 try {
 const data = JSON.parse(raw);
 return json({
 empty: false,
 goals: cleanGoals(data.goals),
 checkins: cleanCheckins(data.checkins),
 docs: cleanDocs(data.docs, Math.max(PRO_DOC_LIMIT, Array.isArray(data.docs) ? data.docs.length : 0)),
 messages: cleanMessages(data.messages),
 rewards: cleanRewards(data.rewards),
 lastBriefing: typeof data.lastBriefing === 'string' ? data.lastBriefing : null,
 updatedAt: data.updatedAt || 0,
 });
 } catch {
 return json({ error: 'The saved data could not be read.' }, 500);
 }
}

// Keep fields from a saved record that this server version does not know yet.
// This way an older app version can never drop data saved by a newer one.
function keepExtra(oldRec, cleanRec, idKey = 'id') {
 if (!oldRec || typeof oldRec !== 'object') return cleanRec;
 const extra = {};
 for (const k of Object.keys(oldRec)) {
 if (!(k in cleanRec)) extra[k] = oldRec[k];
 }
 return Object.keys(extra).length ? { ...extra, ...cleanRec, [idKey]: cleanRec[idKey] } : cleanRec;
}

function keepExtras(oldList, cleanList, idKey = 'id') {
 if (!Array.isArray(oldList) || !oldList.length) return cleanList;
 const byId = new Map();
 for (const o of oldList) {
 if (o && typeof o === 'object') byId.set(idKey === 'id' ? o.id : `${o.goalId}|${o.date}`, o);
 }
 return cleanList.map((rec) => keepExtra(byId.get(idKey === 'id' ? rec.id : `${rec.goalId}|${rec.date}`), rec, idKey));
}

// GET /api/data/missed -> reminders the server sent while the app was closed. Clears them after reading.
export async function onRequestMissed(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const email = code.replace(/^user:/, '');
 let list = [];
 try {
 const raw = await env.REMINDER_KV.get('missed:' + email);
 list = raw ? JSON.parse(raw) : [];
 if (raw) await env.REMINDER_KV.delete('missed:' + email);
 } catch {
 list = [];
 }
 if (!Array.isArray(list)) list = [];
 return json({ missed: list });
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

 const key = await dataKey(code);
 let old = null;
 try {
 const raw = await env.REMINDER_KV.get(key);
 old = raw ? JSON.parse(raw) : null;
 } catch {
 old = null;
 }

 // Plan limits. Existing data above a limit stays safe: only new growth is blocked.
 const email = code.replace(/^user:/, '');
 const plan = await getUserPlan(env, email);
 const isPro = plan === 'pro';

 const oldGoals = Array.isArray(old?.goals) ? old.goals : [];
 const oldActive = oldGoals.filter((g) => g && !g.archived).length;
 const newGoals = cleanGoals(body.goals);
 const newActive = newGoals.filter((g) => !g.archived).length;
 if (!isPro && newActive > FREE_GOAL_LIMIT && newActive > oldActive) {
 return json(
 { error: `The Free plan allows up to ${FREE_GOAL_LIMIT} active goals. Upgrade to Pro for unlimited goals.` },
 403
 );
 }
 if (!isPro) {
 const oldMileCounts = new Map();
 for (const g of oldGoals) {
 if (g && g.id) oldMileCounts.set(g.id, Array.isArray(g.milestones) ? g.milestones.length : 0);
 }
 for (const g of newGoals) {
 const count = Array.isArray(g.milestones) ? g.milestones.length : 0;
 if (count > FREE_MILESTONE_LIMIT && count > (oldMileCounts.get(g.id) || 0)) {
 return json(
 { error: `The Free plan allows up to ${FREE_MILESTONE_LIMIT} milestones per goal. Upgrade to Pro for unlimited milestones.` },
 403
 );
 }
 }
 }

 // Documents: the plan sets the number of slots. Old documents stay even after a plan change.
 const oldDocCount = Array.isArray(old?.docs) ? old.docs.length : 0;
 const docSlots = Math.max(isPro ? PRO_DOC_LIMIT : FREE_DOC_LIMIT, oldDocCount);

 const updatedAt = Date.now();
 const payload = JSON.stringify({
 // Unknown fields from newer app versions are kept; known fields come from the request.
 ...(old && typeof old === 'object' ? old : {}),
 goals: keepExtras(old?.goals, newGoals, 'id'),
 checkins: keepExtras(old?.checkins, cleanCheckins(body.checkins), 'pair'),
 docs: keepExtras(old?.docs, cleanDocs(body.docs, docSlots), 'id'),
 messages: keepExtras(old?.messages, cleanMessages(body.messages), 'id'),
 // An older app version does not send rewards. Keep the saved ones in that case.
 rewards: body.rewards === undefined ? cleanRewards(old?.rewards) : cleanRewards(body.rewards),
 lastBriefing: typeof body.lastBriefing === 'string' ? body.lastBriefing : null,
 updatedAt,
 });
 if (payload.length > MAX_BYTES) {
 return json({ error: 'This backup is too big. Remove some documents or clear old chat, then try again.' }, 413);
 }

 // Priority backup for Pro: keep the last saved copy in Cloudflare.
 if (isPro && old && typeof old === 'object') {
 try {
 await env.REMINDER_KV.put('backup:' + email, JSON.stringify({ ...old, backupSavedAt: updatedAt }));
 } catch {
 /* a backup hiccup must never block a save */
 }
 }

 await env.REMINDER_KV.put(await dataKey(code), payload);
 return json({ ok: true, updatedAt, plan });
}

// GET /api/data/backup -> the last saved copy kept for a Pro account
export async function onRequestBackup(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);
 const email = code.replace(/^user:/, '');
 const plan = await getUserPlan(env, email);
 if (plan !== 'pro') {
 return json({ error: 'Priority backups are part of Reminder Pro. Ask the admin to upgrade your plan.' }, 403);
 }
 const raw = await env.REMINDER_KV.get('backup:' + email);
 if (!raw) return json({ empty: true });
 try {
 const data = JSON.parse(raw);
 return json({
 empty: false,
 goals: cleanGoals(data.goals),
 checkins: cleanCheckins(data.checkins),
 docs: cleanDocs(data.docs, Math.max(PRO_DOC_LIMIT, Array.isArray(data.docs) ? data.docs.length : 0)),
 messages: cleanMessages(data.messages),
 rewards: cleanRewards(data.rewards),
 lastBriefing: typeof data.lastBriefing === 'string' ? data.lastBriefing : null,
 updatedAt: data.backupSavedAt || data.updatedAt || 0,
 });
 } catch {
 return json({ empty: true });
 }
}