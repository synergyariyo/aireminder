import { cleanCheckins, cleanGoals } from './data.js';
import { dataKey, getSessionEmail, getUserByEmail, json } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace to this Worker.';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PERM_KEYS = ['view', 'create', 'complete'];

/** Clean a member permissions object. Missing flags stay true, so old codes keep full access. */
function cleanPerms(input) {
 const p = input && typeof input === 'object' ? input : {};
 const out = {};
 for (const k of PERM_KEYS) out[k] = p[k] !== false;
 return out;
}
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
 rec.perms = cleanPerms(rec.perms);
 rec.members = rec.members && typeof rec.members === 'object' ? rec.members : {};
 return rec;
}

/** Everyone who joined this code, as a list the owner can manage. */
async function listMembers(env, code, rec) {
 const out = [];
 for (const memberEmail of await readList(env, 'joined:' + code)) {
 const u = await getUserByEmail(env, memberEmail);
 out.push({
 email: memberEmail,
 name: (u && u.name) || memberEmail,
 joinedAt: (rec.members && rec.members[memberEmail] && rec.members[memberEmail].joinedAt) || 0,
 perms: (rec.members && rec.members[memberEmail] && rec.members[memberEmail].perms) || cleanPerms(null),
 });
 }
 return out;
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
 if (rec && rec.owner === email) mine.push({
 code,
 createdAt: rec.createdAt || 0,
 expiresAt: rec.expiresAt || 0,
 members: await listMembers(env, code, rec),
 });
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
 // What this member may do on the shared board, set by the family admin.
 const myPerms = (rec.members && rec.members[email] && rec.members[email].perms) || cleanPerms(null);
 const goals = data ? cleanGoals(data.goals).filter((g) => !g.archived) : [];
 const checkins = data ? cleanCheckins(data.checkins).filter((c) => c.date >= cutoff) : [];
 joined.push({
 code,
 ownerName: rec.ownerName || rec.owner,
 perms: myPerms,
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
 const rec = { code: fresh, owner: email, ownerName: user.name || email, createdAt: now, expiresAt, perms: cleanPerms(null), members: {} };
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
 // Record the member on the code, so the family admin can manage this person.
 const rec2 = await readShare(env, code);
 if (rec2 && rec2.owner !== email) {
 if (!rec2.members || typeof rec2.members !== 'object') rec2.members = {};
 if (!rec2.members[email]) rec2.members[email] = { joinedAt: Date.now(), perms: cleanPerms(null) };
 await env.REMINDER_KV.put('share:' + code, JSON.stringify(rec2), { expirationTtl: CODE_DAYS * 86400 + 86400 });
 }
 return json({ ok: true });
 }

 if (action === 'leave') {
 if (!code) return json({ error: 'Add the invite code.' }, 400);
 const list = await readList(env, 'joined:' + email);
 await env.REMINDER_KV.put('joined:' + email, JSON.stringify(list.filter((c) => c !== code)));
 const rec2 = await readShare(env, code);
 if (rec2 && rec2.members && rec2.members[email]) {
 delete rec2.members[email];
 await env.REMINDER_KV.put('share:' + code, JSON.stringify(rec2), { expirationTtl: CODE_DAYS * 86400 + 86400 });
 }
 return json({ ok: true });
 }

 // The family admin (code owner) changes what a member may do: view, create, complete.
 if (action === 'member') {
 if (!code) return json({ error: 'Add the invite code.' }, 400);
 const memberEmail = String(body?.member || '').trim().toLowerCase();
 if (!memberEmail) return json({ error: 'Add the member email.' }, 400);
 const rec2 = await readShare(env, code);
 if (!rec2 || rec2.owner !== email) return json({ error: 'You can only manage your own code.' }, 403);
 if (!rec2.members || typeof rec2.members !== 'object') rec2.members = {};
 const entry = rec2.members[memberEmail];
 if (!entry) return json({ error: 'That person has not joined this code yet.' }, 404);
 if (body?.['remove-member'] === true) {
 delete rec2.members[memberEmail];
 await env.REMINDER_KV.put('joined:' + memberEmail, JSON.stringify((await readList(env, 'joined:' + memberEmail)).filter((c) => c !== code)));
 } else {
 entry.perms = { ...entry.perms, ...cleanPerms(body?.perms) };
 }
 await env.REMINDER_KV.put('share:' + code, JSON.stringify(rec2), { expirationTtl: CODE_DAYS * 86400 + 86400 });
 return json({ ok: true });
 }

 if (action === 'revoke') {
 if (!code) return json({ error: 'Add the invite code.' }, 400);
 const rec = await readShare(env, code);
 if (!rec || rec.owner !== email) return json({ error: 'You can only revoke your own code.' }, 403);
 await env.REMINDER_KV.delete('share:' + code);
 // Drop the code from every member's joined list.
 const memberEmails = Object.keys(rec.members || {});
 for (const memberEmail of memberEmails) {
 await env.REMINDER_KV.put('joined:' + memberEmail, JSON.stringify((await readList(env, 'joined:' + memberEmail)).filter((c) => c !== code)));
 }
 const list = await readList(env, 'shares:' + email);
 await env.REMINDER_KV.put('shares:' + email, JSON.stringify(list.filter((c) => c !== code)));
 return json({ ok: true });
 }

 return json({ error: 'Unknown action.' }, 400);
}
