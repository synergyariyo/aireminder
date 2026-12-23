import { cleanCheckins, cleanGoals } from './data.js';
import { dataKey, getSessionEmail, getUserByEmail, json } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace to this Worker.';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_MY_CODES = 10;
const MAX_JOINED = 20;
const CODE_DAYS = 30;
const PRO_ONLY = 'Family and team sharing is part of Reminder Pro. Ask the admin to upgrade your plan.';

function makeCode() {
 let code = 'FAM-';
 for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
 return code;
}

function cleanCode(value) {
 let code = String(value || '').trim().toUpperCase().replace(/\s+/g, '');
 if (/^[A-Z0-9]{6}$/.test(code)) code = 'FAM-' + code;
 return code.slice(0, 12);
}

async function readList(env, key) {
 try {
 const raw = await env.REMINDER_KV.get(key);
 const list = raw ? JSON.parse(raw) : [];
 return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
 } catch {
 return [];
 }
}

async function readJson(env, key) {
 try {
 const raw = await env.REMINDER_KV.get(key);
 return raw ? JSON.parse(raw) : null;
 } catch {
 return null;
 }
}

async function readShare(env, code) {
 const rec = await readJson(env, 'share:' + code);
 if (!rec || typeof rec !== 'object') return null;
 if ((rec.expiresAt || 0) < Date.now()) return null;
 return rec;
}

// GET /api/share -> my invite codes and the goals shared with me
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const email = await getSessionEmail(request, env);
 if (!email) return json({ error: 'Sign in first.' }, 401);

 const mine = [];
 for (const code of await readList(env, 'shares:' + email)) {
 const rec = await readShare(env, code);
 if (rec && rec.owner === email) mine.push({ code, createdAt: rec.createdAt || 0, expiresAt: rec.expiresAt || 0 });
 }

 // Shared goals only cover the last 90 days of check-ins.
 const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
 const joined = [];
 const keep = [];
 for (const code of await readList(env, 'joined:' + email)) {
 const rec = await readShare(env, code);
 if (!rec) continue;
 keep.push(code);
 if (rec.owner === email) continue;
 const data = await readJson(env, await dataKey('user:' + rec.owner));
 const goals = data ? cleanGoals(data.goals).filter((g) => !g.archived) : [];
 const checkins = data ? cleanCheckins(data.checkins).filter((c) => c.date >= cutoff) : [];
 joined.push({
 code,
 ownerName: rec.ownerName || rec.owner,
 goals,
 checkins,
 updatedAt: (data && data.updatedAt) || 0,
 });
 }
 // Forget codes that were revoked or expired.
 if (keep.length !== (await readList(env, 'joined:' + email)).length) {
 await env.REMINDER_KV.put('joined:' + email, JSON.stringify(keep));
 }

 return json({ mine, joined });
}

// POST /api/share -> create, join, leave or revoke a family code
export async function onRequestPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const email = await getSessionEmail(request, env);
 if (!email) return json({ error: 'Sign in first.' }, 401);

 let body;
 try {
 body = await request.json();
 } catch {
 return json({ error: 'The request body is not valid JSON.' }, 400);
 }
 const action = String(body?.action || '');
 const code = cleanCode(body?.code);

 if (action === 'create') {
 const user = await getUserByEmail(env, email);
 if (!user || user.plan !== 'pro') return json({ error: PRO_ONLY }, 403);
 const list = await readList(env, 'shares:' + email);
 if (list.length >= MAX_MY_CODES) {
 return json({ error: `You already have ${MAX_MY_CODES} invite codes. Revoke one first.` }, 400);
 }
 let fresh = makeCode();
 for (let i = 0; i < 5 && (await readShare(env, fresh)); i++) fresh = makeCode();
 const now = Date.now();
 const expiresAt = now + CODE_DAYS * 86400000;
 const rec = { code: fresh, owner: email, ownerName: user.name || email, createdAt: now, expiresAt };
 await env.REMINDER_KV.put('share:' + fresh, JSON.stringify(rec), { expirationTtl: CODE_DAYS * 86400 + 86400 });
 await env.REMINDER_KV.put('shares:' + email, JSON.stringify([...list, fresh].slice(-MAX_MY_CODES)));
 return json({ ok: true, code: fresh, expiresAt });
 }

 if (action === 'join') {
 if (!code) return json({ error: 'Add the invite code.' }, 400);
 const rec = await readShare(env, code);
 if (!rec) return json({ error: 'That code is not valid, or it has expired.' }, 404);
 if (rec.owner === email) return json({ error: 'This is your own code. Send it to a family member or teammate.' }, 400);
 const list = await readList(env, 'joined:' + email);
 if (list.includes(code)) return json({ ok: true, already: true });
 if (list.length >= MAX_JOINED) return json({ error: 'You already joined the most teams a plan can hold.' }, 400);
 await env.REMINDER_KV.put('joined:' + email, JSON.stringify([...list, code].slice(-MAX_JOINED)));
 return json({ ok: true });
 }

 if (action === 'leave') {
 if (!code) return json({ error: 'Add the invite code.' }, 400);
 const list = await readList(env, 'joined:' + email);
 await env.REMINDER_KV.put('joined:' + email, JSON.stringify(list.filter((c) => c !== code)));
 return json({ ok: true });
 }

 if (action === 'revoke') {
 if (!code) return json({ error: 'Add the invite code.' }, 400);
 const rec = await readShare(env, code);
 if (!rec || rec.owner !== email) return json({ error: 'You can only revoke your own code.' }, 403);
 await env.REMINDER_KV.delete('share:' + code);
 const list = await readList(env, 'shares:' + email);
 await env.REMINDER_KV.put('shares:' + email, JSON.stringify(list.filter((c) => c !== code)));
 return json({ ok: true });
 }

 return json({ error: 'Unknown action.' }, 400);
}
