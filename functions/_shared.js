// Shared helpers for the AI Reminder Cloudflare Pages Functions.
// Files and folders that start with "_" are not turned into routes.

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

export function json(data, status = 200, extra) {
 return new Response(JSON.stringify(data), {
  status,
  headers: {
   ...SECURITY_HEADERS,
   ...(extra && typeof extra === 'object' ? extra : {}),
   'Content-Type': 'application/json; charset=utf-8',
   'Cache-Control': 'no-store',
  },
 });
}

export function getCode(request) {
  const url = new URL(request.url);
  return (url.searchParams.get('code') || '').trim();
}

/** The KV key is a hash of the sync code, so the code itself is never stored as a key. */
export async function storageKey(code) {
 const bytes = new TextEncoder().encode('ai-reminder-settings:' + code);
 const hash = await crypto.subtle.digest('SHA-256', bytes);
 const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
 return 'settings:' + hex;
}

/** KV key for the user's goals, check-ins, documents and chat messages. */
export async function dataKey(code) {
 const bytes = new TextEncoder().encode('ai-reminder-data:' + code);
 const hash = await crypto.subtle.digest('SHA-256', bytes);
 const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
 return 'data:' + hex;
}

/** Remove HTML tags and turn a page into plain text. */
export function htmlToText(html) {
 return String(html)
 .replace(/<script[\s\S]*?<\/script>/gi, ' ')
 .replace(/<style[\s\S]*?<\/style>/gi, ' ')
 .replace(/<head[\s\S]*?<\/head>/gi, ' ')
 .replace(/<!--[\s\S]*?-->/g, ' ')
 .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/td)[^>]*>/gi, '\n')
 .replace(/<[^>]+>/g, ' ')
 .replace(/&nbsp;/gi, ' ')
 .replace(/&amp;/gi, '&')
 .replace(/&lt;/gi, '<')
 .replace(/&gt;/gi, '>')
 .replace(/&quot;/gi, '"')
 .replace(/&#0?39;/g, "'")
 .replace(/[ \t]+/g, ' ')
 .replace(/\n\s*\n+/g, '\n')
 .trim();
}

/** A small profile picture data URL. Anything else becomes empty (uses the name letter). */
function cleanAvatar(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) return '';
  if (s.length > 120000) return ''; // about 90 KB max, so KV storage stays small
  return s;
}

const BG_PRESETS = [
 'none', 'aurora', 'sunset', 'ocean', 'forest', 'blossom', 'midnight', 'lavender', 'ember', 'mint', 'rose', 'slate', 'sand', 'candy',
];

/** A background picture data URL. Anything else becomes empty (uses no picture). */
function cleanImage(v, max) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) return '';
  if (s.length > max) return ''; // keep KV storage small
  return s;
}

export function cleanSettings(input) {
  const s = input && typeof input === 'object' ? input : {};
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  let base = str(s.apiBaseUrl, 300).replace(/\/+$/, '');
  if (base && !/^https?:\/\//i.test(base)) base = 'https://' + base;
  return {
    name: str(s.name, 40),
    apiBaseUrl: base,
    apiKey: str(s.apiKey, 400),
    model: str(s.model, 100),
    briefingTime: /^\d{2}:\d{2}$/.test(s.briefingTime) ? s.briefingTime : '07:00',
    timezone: str(s.timezone, 60),
    speakReplies: s.speakReplies !== false,
    autoCorrect: s.autoCorrect !== false,
    voiceURI: str(s.voiceURI, 200),
 voicePitch: Number.isFinite(Number(s.voicePitch)) ? Math.min(2, Math.max(0, Number(s.voicePitch))) : 1,
 voiceRate: Number.isFinite(Number(s.voiceRate)) ? Math.min(2, Math.max(0.5, Number(s.voiceRate))) : 1.02,
    theme: s.theme === 'dark' || s.theme === 'light' ? s.theme : 'system',
    avatar: cleanAvatar(s.avatar),
    offlineMode: s.offlineMode === true,
    themePreset: BG_PRESETS.includes(s.themePreset) ? s.themePreset : 'none',
 // True when the user allowed notifications and wants reminders even with the app closed.
 notifyWhenClosed: s.notifyWhenClosed === true,
    appBg: cleanImage(s.appBg, 300000),
    chatBg: cleanImage(s.chatBg, 300000),
    // True once the user has seen the onboarding tour. Saved in Cloudflare, never in the browser.
    onboardingTour: s.onboardingTour === true,
    updatedAt: Date.now(),
  };
}

/** Never send the API key back to the browser. Tell the client only that a key is stored. */
export function publicSettings(s) {
 const { apiKey, ...rest } = s;
 return { ...rest, hasKey: !!apiKey };
}

/** The saved shared admin key, read straight from KV. Returns null when nothing is saved yet. */
export async function getSharedConfig(env) {
 if (!env || !env.REMINDER_KV) return null;
 try {
 const raw = await env.REMINDER_KV.get('admin:shared');
 const s = raw ? JSON.parse(raw) : null;
 return s && typeof s === 'object' ? s : null;
 } catch {
 return null;
 }
}

/** True when the shared key is saved and ready to power every user. */
export async function hasSharedKey(env) {
 const s = await getSharedConfig(env);
 return !!(s && s.apiKey && s.apiBaseUrl);
}

/* ---------------- Accounts (email + password, sessions via cookie) ---------------- */

const encoder = new TextEncoder();
const SESSION_COOKIE = 'ar_sess';
const SESSION_DAYS = 30;

function toHex(bytes) {
 return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashText(text) {
 const hash = await crypto.subtle.digest('SHA-256', encoder.encode(String(text)));
 return toHex(new Uint8Array(hash));
}

export function randomHex(byteLength) {
 const bytes = new Uint8Array(byteLength);
 crypto.getRandomValues(bytes);
 return toHex(bytes);
}

// Cloudflare Workers reject PBKDF2 with more than 100000 iterations (NotSupportedError).
// 100000 is the strongest count the runtime allows, so every password save works.
export const PASSWORD_ITERATIONS = 100000;

/** Old accounts were saved with 60000 rounds. New saves use the stronger count. */
export const OLD_PASSWORD_ITERATIONS = 60000;

export async function hashPassword(password, salt, iterations = PASSWORD_ITERATIONS) {
 const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
 const bits = await crypto.subtle.deriveBits(
 { name: 'PBKDF2', salt: encoder.encode(salt), iterations, hash: 'SHA-256' },
 key,
 256
 );
 return toHex(new Uint8Array(bits));
}

/** Compare two strings in constant time, so timing cannot reveal a secret. */
export function safeEqual(a, b) {
 const x = String(a);
 const y = String(b);
 let diff = x.length ^ y.length;
 const len = Math.max(x.length, y.length);
 for (let i = 0; i < len; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
 return diff === 0;
}

/** Check a password against a saved user. Tells us if the stored hash uses an old round count. */
export async function verifyUserPassword(user, password) {
 const iterations = Number(user.iter) || OLD_PASSWORD_ITERATIONS;
 const hash = await hashPassword(password, user.salt, iterations);
 return { ok: safeEqual(hash, user.passHash), needsRehash: iterations < PASSWORD_ITERATIONS };
}

/** The visitor's IP address, as Cloudflare sees it. */
export function clientIp(request) {
 return (request.headers.get('CF-Connecting-IP') || '').trim() || 'unknown';
}

/** Simple limit on repeated tries, saved in KV. Returns { ok, retryAfter } (seconds). */
export async function rateLimit(env, name, max, windowSec) {
 if (!env || !env.REMINDER_KV) return { ok: true, retryAfter: 0 };
 const key = 'rl:' + name;
 const now = Date.now();
 const windowMs = windowSec * 1000;
 let rec = null;
 try {
  const raw = await env.REMINDER_KV.get(key);
  rec = raw ? JSON.parse(raw) : null;
 } catch {
  rec = null;
 }
 if (!rec || now - (rec.start || 0) > windowMs) {
  rec = { start: now, count: 1 };
 } else {
  rec.count = (rec.count || 0) + 1;
 }
 if (rec.count > max) {
  const retryAfter = Math.max(1, Math.ceil((windowMs - (now - rec.start)) / 1000));
  return { ok: false, retryAfter };
 }
 try {
  await env.REMINDER_KV.put(key, JSON.stringify(rec), { expirationTtl: Math.max(60, windowSec) });
 } catch {
  /* limiting is best-effort; do not block the request on a KV hiccup */
 }
 return { ok: true, retryAfter: 0 };
}

/* ---------------- Sessions ---------------- */

const SESSION_INDEX_PREFIX = 'sessidx:';
const SESSION_VERSION_PREFIX = 'sessver:';
const MAX_SESSIONS = 30;

/** A number that goes up each time all sessions of a user are ended. */
async function readSessionVersion(env, email) {
 try {
  return Number(await env.REMINDER_KV.get(SESSION_VERSION_PREFIX + email)) || 0;
 } catch {
  return 0;
 }
}

async function readSessionIndex(env, email) {
 try {
  const raw = await env.REMINDER_KV.get(SESSION_INDEX_PREFIX + email);
  const list = raw ? JSON.parse(raw) : [];
  return Array.isArray(list) ? list.filter((h) => typeof h === 'string') : [];
 } catch {
  return [];
 }
}

/** Create a session cookie response and list its hash under the user. */
export async function startSession(env, email, resBody) {
 const token = randomHex(24);
 const hash = await hashText(token);
 const ver = await readSessionVersion(env, email);
 await env.REMINDER_KV.put('sess:' + hash, email + '|' + ver, { expirationTtl: 60 * 86400 });
 const list = await readSessionIndex(env, email);
 if (!list.includes(hash)) list.push(hash);
 await env.REMINDER_KV.put(SESSION_INDEX_PREFIX + email, JSON.stringify(list.slice(-MAX_SESSIONS)), {
  expirationTtl: 60 * 86400,
 });
 return jsonWith(resBody, 200, newSessionCookie(token));
}

/** End this device's session. */
export async function removeSession(env, request) {
 const token = parseCookies(request)[SESSION_COOKIE];
 if (!token || token.length < 20) return;
 const hash = await hashText(token);
 const raw = await env.REMINDER_KV.get('sess:' + hash);
 await env.REMINDER_KV.delete('sess:' + hash);
 const email = raw ? raw.split('|')[0] : '';
 if (!email) return;
 const list = await readSessionIndex(env, email);
 const next = list.filter((h) => h !== hash);
 if (next.length) await env.REMINDER_KV.put(SESSION_INDEX_PREFIX + email, JSON.stringify(next), { expirationTtl: 60 * 86400 });
 else await env.REMINDER_KV.delete(SESSION_INDEX_PREFIX + email);
}

/** End every session for this user (used when a password changes or resets). */
export async function revokeUserSessions(env, email) {
 const ver = (await readSessionVersion(env, email)) + 1;
 await env.REMINDER_KV.put(SESSION_VERSION_PREFIX + email, String(ver));
 const list = await readSessionIndex(env, email);
 await Promise.all(list.map((h) => env.REMINDER_KV.delete('sess:' + h)));
 await env.REMINDER_KV.delete(SESSION_INDEX_PREFIX + email);
}

export function parseCookies(request) {
 const header = request.headers.get('cookie') || '';
 const out = {};
 for (const part of header.split(';')) {
 const idx = part.indexOf('=');
 if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
 }
 return out;
}

/** The email of the signed-in user, or '' when nobody is signed in. */
export async function getSessionEmail(request, env) {
 if (!env || !env.REMINDER_KV) return '';
 const token = parseCookies(request)[SESSION_COOKIE];
 if (!token || token.length < 20) return '';
 let raw = '';
 try {
  raw = (await env.REMINDER_KV.get('sess:' + (await hashText(token)))) || '';
 } catch {
  return '';
 }
 if (!raw) return '';
 const cut = raw.lastIndexOf('|');
 // Sessions made before session ends were versioned have no "|version" part.
 if (cut < 0) return raw;
 const email = raw.slice(0, cut);
 const ver = raw.slice(cut + 1);
 if (String(await readSessionVersion(env, email)) !== ver) return '';
 return email;
}

/** Storage key source: only the signed-in user's email. */
export async function resolveCode(request, env) {
 const email = await getSessionEmail(request, env);
 return email ? 'user:' + email.toLowerCase() : '';
}

/* ---------------- Plan limits (must match src/lib/plan.ts) ---------------- */

export const FREE_GOAL_LIMIT = 10;
export const FREE_MILESTONE_LIMIT = 4;
export const FREE_DOC_LIMIT = 15;
export const PRO_DOC_LIMIT = 50;

/* ---------------- AI usage limits (must match src/lib/plan.ts) ---------------- */

// Hard caps on AI calls, saved in KV. A loop, a bug or abuse cannot spend tokens without end.
export const AI_LIMITS = {
 free: { perMinute: 15, perHour: 60, perDay: 200 },
 pro: { perMinute: 15, perHour: 120, perDay: 500 },
 transcribe: { perMinute: 5, perHour: 20, perDay: 60 },
 // Calls the shared key can make in total, across all users.
 shared: { perMinute: 150, perHour: Infinity, perDay: 5000 },
};

/** Count one call in a time window. Returns { ok, retryAfter } (seconds). */
function bumpWindow(rec, name, max, ms, now) {
 const w = rec[name] && typeof rec[name] === 'object' ? rec[name] : null;
 if (!w || now - Number(w.start || 0) >= ms) {
  rec[name] = { start: now, count: 1 };
  return { ok: true, retryAfter: 0 };
 }
 if (Number(w.count || 0) >= max) {
  return { ok: false, retryAfter: Math.max(1, Math.ceil((ms - (now - w.start)) / 1000)) };
 }
 w.count = Number(w.count || 0) + 1;
 return { ok: true, retryAfter: 0 };
}

/** Take one AI call from a bucket (one user, or the shared key). Saved in KV. */
export async function consumeAiQuota(env, name, limits) {
 if (!env || !env.REMINDER_KV) return { ok: true, retryAfter: 0 };
 const key = 'aiq:' + name;
 const now = Date.now();
 let rec = null;
 try {
  const raw = await env.REMINDER_KV.get(key);
  rec = raw ? JSON.parse(raw) : null;
 } catch {
  rec = null;
 }
 if (!rec || typeof rec !== 'object') rec = {};
 let result = { ok: true, retryAfter: 0 };
 for (const c of [
  ['burst', limits.perMinute, 60 * 1000],
  ['hour', limits.perHour, 3600 * 1000],
  ['day', limits.perDay, 86400 * 1000],
 ]) {
  const r = bumpWindow(rec, c[0], c[1], c[2], now);
  if (!r.ok && result.ok) result = r;
 }
 try {
  await env.REMINDER_KV.put(key, JSON.stringify(rec), { expirationTtl: 2 * 86400 });
 } catch {
  /* limiting is best-effort; never crash the request on a KV hiccup */
 }
 return result;
}

/** Short, clear text for a user who hit the AI limit. */
export function limitMessage(retryAfter) {
 const s = Math.max(1, Math.ceil(Number(retryAfter) || 1));
 if (s < 60) return `Too many AI requests. Wait ${s} second${s === 1 ? '' : 's'} and try again.`;
 const m = Math.ceil(s / 60);
 if (m < 60) return `You used many AI requests. Wait ${m} minute${m === 1 ? '' : 's'} and try again.`;
 const h = Math.ceil(m / 60);
 return `You reached your AI limit for now. Try again in about ${h} hour${h === 1 ? '' : 's'}.`;
}

/** Plan of the signed-in account: 'free' or 'pro'. */
export async function getUserPlan(env, email) {
 const u = await getUserByEmail(env, email);
 return u && u.plan === 'pro' ? 'pro' : 'free';
}

export async function getUserByEmail(env, email) {
 if (!env || !env.REMINDER_KV) return null;
 let raw = '';
 try {
 raw = await env.REMINDER_KV.get('user:' + String(email).toLowerCase());
 } catch {
 return null; // KV hiccup: treat as missing instead of crashing
 }
 if (!raw) return null;
 try {
 const u = JSON.parse(raw);
 return u && typeof u === 'object' ? u : null;
 } catch {
 return null; // corrupt record: never crash the request
 }
}

export function publicUser(u) {
 if (!u) return null;
 return {
 email: u.email,
 name: u.name || '',
 role: u.role || 'user',
 plan: u.plan === 'pro' ? 'pro' : 'free',
 hasOwnKey: !!u.ownKey,
 createdAt: u.createdAt || 0,
 lastLogin: u.lastLogin || 0,
 };
}

function cookieLine(token, on) {
 const base = `${SESSION_COOKIE}=${on ? token : ''}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${on ? SESSION_DAYS * 86400 : 0}`;
 return base;
}

export function jsonWith(data, status, setCookie) {
 const headers = {
 ...SECURITY_HEADERS,
 'Content-Type': 'application/json; charset=utf-8',
 'Cache-Control': 'no-store',
 };
 if (setCookie) headers['Set-Cookie'] = cookieLine(setCookie.token, !!setCookie.on);
 return new Response(JSON.stringify(data), { status, headers });
}

export function newSessionCookie(token) {
 return { token, on: true };
}

export function clearSessionCookie() {
 return { token: '', on: false };
}
