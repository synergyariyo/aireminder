// Shared helpers for the AI Reminder Cloudflare Pages Functions.
// Files and folders that start with "_" are not turned into routes.

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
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

const BG_PRESETS = ['none', 'aurora', 'sunset', 'ocean', 'forest', 'blossom', 'midnight'];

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
    voiceURI: str(s.voiceURI, 200),
    theme: s.theme === 'dark' || s.theme === 'light' ? s.theme : 'system',
    avatar: cleanAvatar(s.avatar),
    offlineMode: s.offlineMode === true,
    themePreset: BG_PRESETS.includes(s.themePreset) ? s.themePreset : 'none',
    appBg: cleanImage(s.appBg, 300000),
    chatBg: cleanImage(s.chatBg, 300000),
    updatedAt: Date.now(),
  };
}

/** Never send the API key back to the browser. Tell the client only that a key is stored. */
export function publicSettings(s) {
 const { apiKey, ...rest } = s;
 return { ...rest, hasKey: !!apiKey };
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

export async function hashPassword(password, salt) {
 const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
 const bits = await crypto.subtle.deriveBits(
 { name: 'PBKDF2', salt: encoder.encode(salt), iterations: 60000, hash: 'SHA-256' },
 key,
 256
 );
 return toHex(new Uint8Array(bits));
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
 const email = await env.REMINDER_KV.get('sess:' + (await hashText(token)));
 return email || '';
}

/** Storage key source: a legacy sync code, or the signed-in user's email. */
export async function resolveCode(request, env) {
 const code = getCode(request);
 if (code.length >= 16) return code;
 const email = await getSessionEmail(request, env);
 return email ? 'user:' + email.toLowerCase() : '';
}

export async function getUserByEmail(env, email) {
 if (!env || !env.REMINDER_KV) return null;
 const raw = await env.REMINDER_KV.get('user:' + String(email).toLowerCase());
 return raw ? JSON.parse(raw) : null;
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
