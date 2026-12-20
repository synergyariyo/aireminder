import {
 clearSessionCookie,
 getSessionEmail,
 getUserByEmail,
 hashPassword,
 hashText,
 json,
 jsonWith,
 newSessionCookie,
 publicUser,
 randomHex,
} from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function addUser(env, email, user) {
 await env.REMINDER_KV.put('user:' + email, JSON.stringify(user));
 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 index = [];
 }
 if (!index.includes(email)) {
 index.push(email);
 if (index.length > 5000) index = index.slice(-5000);
 await env.REMINDER_KV.put('users:index', JSON.stringify(index));
 }
}

async function startSession(env, email, resBody) {
 const token = randomHex(24);
 await env.REMINDER_KV.put('sess:' + (await hashText(token)), email, { expirationTtl: 60 * 86400 });
 return jsonWith(resBody, 200, newSessionCookie(token));
}

// POST /api/auth  Body: { mode: "signup" | "login", email, password, name? }
export async function onRequestPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);

 let body;
 try {
 body = await request.json();
 } catch {
 return json({ error: 'The request body is not valid JSON.' }, 400);
 }

 const email = String(body?.email || '').trim().toLowerCase();
 const password = String(body?.password || '');

 if (body?.mode === 'login') {
 const user = await getUserByEmail(env, email);
 if (!user) return json({ error: 'No account found with this email.' }, 404);
 const ok = (await hashPassword(password, user.salt)) === user.passHash;
 if (!ok) return json({ error: 'The password is not correct.' }, 401);
 user.lastLogin = Date.now();
 await env.REMINDER_KV.put('user:' + email, JSON.stringify(user));
 return startSession(env, email, { ok: true, user: publicUser(user) });
 }

 // Default: signup
 const name = String(body?.name || '').trim().slice(0, 40);
 if (!EMAIL_RE.test(email) || email.length > 200) return json({ error: 'Add a valid email address.' }, 400);
 if (password.length < 8) return json({ error: 'The password must be at least 8 characters.' }, 400);
 if (await getUserByEmail(env, email)) return json({ error: 'An account with this email already exists. Sign in instead.' }, 409);

 const salt = randomHex(16);
 const passHash = await hashPassword(password, salt);
 let index = [];
 try {
 const raw = await env.REMINDER_KV.get('users:index');
 index = raw ? JSON.parse(raw) : [];
 } catch {
 index = [];
 }
 // The first account becomes the admin.
 const user = {
 email,
 name,
 passHash,
 salt,
 role: index.length === 0 ? 'admin' : 'user',
 plan: 'free',
 ownKey: '',
 createdAt: Date.now(),
 lastLogin: Date.now(),
 };
 await addUser(env, email, user);
 return startSession(env, email, { ok: true, user: publicUser(user) });
}

// DELETE /api/auth -> logout
export async function onRequestDelete(context) {
 const { request, env } = context;
 const email = await getSessionEmail(request, env);
 if (email && env.REMINDER_KV) {
 await env.REMINDER_KV.delete('sess:' + (await hashText(parseToken(request))));
 }
 return jsonWith({ ok: true }, 200, clearSessionCookie());
}

// GET /api/auth/me -> the signed-in user, or 401
export async function onRequestGet(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
 const email = await getSessionEmail(request, env);
 if (!email) return json({ error: 'You are not signed in.' }, 401);
 const user = await getUserByEmail(env, email);
 if (!user) return json({ error: 'You are not signed in.' }, 401);
 return json({ user: publicUser(user) });
}

function parseToken(request) {
 const header = request.headers.get('cookie') || '';
 for (const part of header.split(';')) {
 const idx = part.indexOf('=');
 if (idx > 0 && part.slice(0, idx).trim() === 'ar_sess') return part.slice(idx + 1).trim();
 }
 return '';
}