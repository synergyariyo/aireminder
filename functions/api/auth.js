import {
 clearSessionCookie,
 clientIp,
 getSessionEmail,
 getUserByEmail,
 hashPassword,
 hashText,
 json,
 jsonWith,
 PASSWORD_ITERATIONS,
 publicUser,
 randomHex,
 rateLimit,
 removeSession,
 revokeUserSessions,
 safeEqual,
 startSession,
 verifyUserPassword,
} from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind the REMINDER_KV namespace.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PWR_INDEX = 'pwr:index';
const RESET_MINUTES = 15;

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

async function addPwrIndex(env, email) {
 let index = [];
 try {
  const raw = await env.REMINDER_KV.get(PWR_INDEX);
  index = raw ? JSON.parse(raw) : [];
 } catch {
  index = [];
 }
 if (!Array.isArray(index)) index = [];
 if (!index.includes(email)) {
  index.push(email);
  await env.REMINDER_KV.put(PWR_INDEX, JSON.stringify(index.slice(-500)));
 }
}

async function removePwrIndex(env, email) {
 try {
  const raw = await env.REMINDER_KV.get(PWR_INDEX);
  const index = raw ? JSON.parse(raw) : [];
  if (Array.isArray(index) && index.includes(email)) {
   await env.REMINDER_KV.put(PWR_INDEX, JSON.stringify(index.filter((e) => e !== email)));
  }
 } catch {
  /* ignore */
 }
}

function tooMany(retryAfter) {
 const mins = Math.max(1, Math.ceil(retryAfter / 60));
 return { error: `Too many tries. Wait ${mins} minute${mins === 1 ? '' : 's'} and try again.`, status: 429 };
}

/** Send a one-time reset code by email through Cloudflare Email Routing. */
async function sendResetEmail(env, email, code) {
 const from = String(env.EMAIL_FROM || '').trim();
 if (!env.EMAIL || !from) return false;
 try {
  await env.EMAIL.send({
   from,
   to: email,
   subject: 'Your AI Reminder password reset code',
   text: `Your AI Reminder reset code is ${code}.\n\nIt works one time and expires in 15 minutes.\n\nIf you did not ask for this, ignore this email. Your password stays the same.`,
   html: `<p>Your AI Reminder reset code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It works one time and expires in 15 minutes.</p><p>If you did not ask for this, ignore this email. Your password stays the same.</p>`,
  });
  return true;
 } catch {
  // Mail can fail (for example a recipient not yet verified on the free plan).
  // The request still goes to the admin, so the user is never blocked.
  return false;
 }
}

// POST /api/auth
// Body: { mode: "signup" | "login" | "change" | "reset-request" | "reset", ... }
export async function onRequestPost(context) {
 try {
 return await authPost(context);
 } catch (err) {
 // Never show a raw 500 to the user. Log-free friendly message instead.
 console.error('auth error:', err && err.message);
 return json({ error: 'Something went wrong on our side. Please try again in a minute.' }, 500);
 }
}

async function authPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);

 let body;
 try {
  body = await request.json();
 } catch {
  return json({ error: 'The request body is not valid JSON.' }, 400);
 }

 const mode = String(body?.mode || '');
 const email = String(body?.email || '').trim().toLowerCase();
 const password = String(body?.password || '');
 const ip = clientIp(request);

 if (mode === 'login') {
  // A high limit for the whole address stops guessing many emails from one place.
  // Real users do not sign in 100 times in 15 minutes.
  const ipLimit = await rateLimit(env, 'login-ip:' + ip, 100, 900);
  if (!ipLimit.ok) {
   const t = tooMany(ipLimit.retryAfter);
   return json({ error: t.error }, t.status);
  }
  // Limit repeated guesses for this email from this address.
  const limit = await rateLimit(env, 'login:' + ip + ':' + email, 10, 900);
  if (!limit.ok) {
   const t = tooMany(limit.retryAfter);
   return json({ error: t.error }, t.status);
  }
  // One-time code sign-in: a backup code from Settings, or a login code the admin made.
  const code = String(body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code && !password) {
  const codeLimit = await rateLimit(env, 'code-login:' + ip + ':' + email, 10, 900);
  if (!codeLimit.ok) {
  const t = tooMany(codeLimit.retryAfter);
  return json({ error: t.error }, t.status);
  }
  const badCode = { error: 'The email or code is not correct.' };
  const user = await getUserByEmail(env, email);
  if (!user) return json(badCode, 401);
  // Accounts waiting to be deleted cannot sign in with a code either.
  if (user.archivedAt) return json(badCode, 401);
  let lgin = null;
  try {
  const raw = await env.REMINDER_KV.get('lgin:' + email);
  lgin = raw ? JSON.parse(raw) : null;
  } catch {
  lgin = null;
  }
  let ok = false;
  if (lgin && lgin.hash && Number(lgin.exp) > Date.now() && safeEqual(await hashText(code), lgin.hash)) {
  ok = true;
  try {
  await env.REMINDER_KV.delete('lgin:' + email);
  } catch {
  /* best-effort cleanup */
  }
  } else if (Array.isArray(user.bk)) {
  const codeHash = await hashText(code);
  const idx = user.bk.indexOf(codeHash);
  if (idx >= 0) {
  ok = true;
  user.bk = user.bk.filter((_, i) => i !== idx);
  }
  }
  if (!ok) return json(badCode, 401);
  user.lastLogin = Date.now();
  try {
  await env.REMINDER_KV.put('user:' + email, JSON.stringify(user));
  } catch {
  return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
  }
  return startSession(env, email, { ok: true, user: publicUser(user) });
  }

  if (password.length > 200) return json({ error: 'The email or password is not correct.' }, 401);
  const user = await getUserByEmail(env, email);
  if (!user || !user.passHash || !user.salt) return json({ error: 'The email or password is not correct.' }, 401);
  // Accounts waiting to be deleted cannot sign in until the admin restores them.
  if (user.archivedAt) return json({ error: 'This account is paused. Contact support to restore it.' }, 403);
  const check = await verifyUserPassword(user, password);
  if (!check.ok) return json({ error: 'The email or password is not correct.' }, 401);
   // Upgrade old password hashes to the stronger round count when the user signs in.
 if (check.needsRehash) {
 user.salt = randomHex(16);
 user.passHash = await hashPassword(password, user.salt);
 user.iter = PASSWORD_ITERATIONS;
 }
 user.lastLogin = Date.now();
 try {
 await env.REMINDER_KV.put('user:' + email, JSON.stringify(user));
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 return startSession(env, email, { ok: true, user: publicUser(user) });
 }

 if (mode === 'change') {
  const sessionEmail = await getSessionEmail(request, env);
  if (!sessionEmail) return json({ error: 'Sign in first.' }, 401);
  const limit = await rateLimit(env, 'change:' + sessionEmail, 10, 900);
  if (!limit.ok) {
   const t = tooMany(limit.retryAfter);
   return json({ error: t.error }, t.status);
  }
  const current = String(body?.currentPassword || '');
  const next = String(body?.newPassword || '');
  if (current.length > 200) return json({ error: 'The current password is not correct.' }, 401);
  const user = await getUserByEmail(env, sessionEmail);
  if (!user) return json({ error: 'Sign in first.' }, 401);
  const check = await verifyUserPassword(user, current);
  if (!check.ok) return json({ error: 'The current password is not correct.' }, 401);
  if (next.length < 8) return json({ error: 'The new password must be at least 8 characters.' }, 400);
  if (next.length > 200) return json({ error: 'The new password is too long.' }, 400);
  if (next === current) return json({ error: 'Pick a new password that is different from the old one.' }, 400);
  user.salt = randomHex(16);
  user.passHash = await hashPassword(next, user.salt);
  user.iter = PASSWORD_ITERATIONS;
  try {
  await env.REMINDER_KV.put('user:' + user.email, JSON.stringify(user));
  } catch {
  return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
  }
  // Sign out every other device that used the old password.
  try {
  await revokeUserSessions(env, user.email);
  } catch {
  /* do not fail the change if session cleanup hiccups */
  }
  return startSession(env, user.email, { ok: true, user: publicUser(user) });
 }

 if (mode === 'reset-request') {
  // Always answer the same way, so nobody can check if an email has an account.
  const limit = await rateLimit(env, 'pwr:' + ip, 5, 3600);
  if (!limit.ok) {
   const t = tooMany(limit.retryAfter);
   return json({ error: t.error }, t.status);
  }
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ ok: true });
  const user = await getUserByEmail(env, email);
  if (user) {
   let old = null;
   try {
    const raw = await env.REMINDER_KV.get('pwr:' + email);
    old = raw ? JSON.parse(raw) : null;
   } catch {
    old = null;
   }
   // Send a fresh code by email. Limit this so one person cannot flood another inbox.
   let sent = false;
   const hasLiveCode = old && old.hash && old.exp && old.exp > Date.now();
   const mailLimit = await rateLimit(env, 'pwrmail:' + email, 3, 3600);
   if (!hasLiveCode && mailLimit.ok) {
    const code = randomHex(3).toUpperCase();
    const expiresAt = Date.now() + RESET_MINUTES * 60 * 1000;
    sent = await sendResetEmail(env, email, code);
    if (sent) {
     await env.REMINDER_KV.put(
      'pwr:' + email,
      JSON.stringify({ requestedAt: Date.now(), exp: expiresAt, hash: await hashText(code) }),
      { expirationTtl: 24 * 3600 }
     );
     await removePwrIndex(env, email);
    }
   }
   // If email sending is off or fails, keep the admin reset flow as the fallback.
   if (!sent && (!old || !old.hash || !old.exp || old.exp < Date.now())) {
    await env.REMINDER_KV.put('pwr:' + email, JSON.stringify({ requestedAt: Date.now(), exp: 0, hash: '' }), {
     expirationTtl: 24 * 3600,
    });
    await addPwrIndex(env, email);
   }
  }
  return json({ ok: true });
 }

 if (mode === 'reset') {
  const limit = await rateLimit(env, 'reset:' + ip + ':' + email, 10, 900);
  if (!limit.ok) {
   const t = tooMany(limit.retryAfter);
   return json({ error: t.error }, t.status);
  }
  const code = String(body?.code || '').trim().toUpperCase();
  const next = String(body?.newPassword || '');
  if (next.length < 8) return json({ error: 'The new password must be at least 8 characters.' }, 400);
  if (next.length > 200) return json({ error: 'The new password is too long.' }, 400);
  if (!code) return json({ error: 'Add the reset code from the admin.' }, 400);
  let rec = null;
  try {
   const raw = await env.REMINDER_KV.get('pwr:' + email);
   rec = raw ? JSON.parse(raw) : null;
  } catch {
   rec = null;
  }
  const bad = { error: 'The reset code is not valid or has expired. Ask the admin for a new code.' };
  if (!rec || !rec.hash || !rec.exp || rec.exp < Date.now()) return json(bad, 400);
  if (!safeEqual(await hashText(code), rec.hash)) return json({ error: 'The reset code is not correct.' }, 400);
  const user = await getUserByEmail(env, email);
  if (!user) return json(bad, 400);
  user.salt = randomHex(16);
  user.passHash = await hashPassword(next, user.salt);
  user.iter = PASSWORD_ITERATIONS;
  try {
  await env.REMINDER_KV.put('user:' + user.email, JSON.stringify(user));
  } catch {
  return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
  }
  try {
  await env.REMINDER_KV.delete('pwr:' + email);
  await removePwrIndex(env, email);
  await revokeUserSessions(env, user.email);
  } catch {
  /* cleanup is best-effort; the new password is already saved */
  }
  return startSession(env, user.email, { ok: true, user: publicUser(user) });
 }

 // The signed-in user saves a recovery question and answer.
 if (mode === 'set-recovery') {
 const sessionEmail = await getSessionEmail(request, env);
 if (!sessionEmail) return json({ error: 'Sign in first.' }, 401);
 const q = String(body?.question || '').trim().slice(0, 120);
 const a = String(body?.answer || '').trim().slice(0, 120);
 if (q.length < 3 || a.length < 1) return json({ error: 'Add a short question and answer.' }, 400);
 const user = await getUserByEmail(env, sessionEmail);
 if (!user) return json({ error: 'Sign in first.' }, 401);
 user.recQ = q;
 user.recA = await hashText(a.toLowerCase());
 try {
 await env.REMINDER_KV.put('user:' + user.email, JSON.stringify(user));
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 return json({ ok: true });
 }

 // Show the recovery question for an email (only when one is saved).
 if (mode === 'get-question') {
 const limit = await rateLimit(env, 'getq:' + ip, 20, 3600);
 if (!limit.ok) {
 const t = tooMany(limit.retryAfter);
 return json({ error: t.error }, t.status);
 }
 const user = await getUserByEmail(env, email);
 if (!user || !user.recQ) return json({ error: 'No recovery question is saved for this email.' }, 404);
 return json({ ok: true, question: user.recQ });
 }

 // Reset the password with the recovery answer. No admin needed.
 if (mode === 'reset-question') {
 const limit = await rateLimit(env, 'resetq:' + ip + ':' + email, 10, 900);
 if (!limit.ok) {
 const t = tooMany(limit.retryAfter);
 return json({ error: t.error }, t.status);
 }
 const a = String(body?.answer || '').trim();
 const next = String(body?.newPassword || '');
 if (next.length < 8) return json({ error: 'The new password must be at least 8 characters.' }, 400);
 if (next.length > 200) return json({ error: 'The new password is too long.' }, 400);
 const user = await getUserByEmail(env, email);
 if (!user || !user.recA) return json({ error: 'The answer is not correct.' }, 400);
 if (!safeEqual(await hashText(a.toLowerCase()), user.recA)) {
 return json({ error: 'The answer is not correct.' }, 400);
 }
 user.salt = randomHex(16);
 user.passHash = await hashPassword(next, user.salt);
 user.iter = PASSWORD_ITERATIONS;
 try {
 await env.REMINDER_KV.put('user:' + user.email, JSON.stringify(user));
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 try {
 await revokeUserSessions(env, user.email);
 } catch {
 /* cleanup is best-effort; the new password is already saved */
 }
 return startSession(env, user.email, { ok: true, user: publicUser(user) });
 }

 // The signed-in user redeems a single-use promo code. The code turns the account into Pro
 // and is deleted straight away, so it can never be used again.
 if (mode === 'redeem') {
 const sessionEmail = await getSessionEmail(request, env);
 if (!sessionEmail) return json({ error: 'Sign in first.' }, 401);
 const limit = await rateLimit(env, 'redeem:' + sessionEmail, 20, 3600);
 if (!limit.ok) {
 const t = tooMany(limit.retryAfter);
 return json({ error: t.error }, t.status);
 }
 const raw = String(body?.code || '').trim().toUpperCase().replace(/\s+/g, '');
 if (raw.length < 4 || raw.length > 64) return json({ error: 'Add the promo code.' }, 400);
 const user = await getUserByEmail(env, sessionEmail);
 if (!user) return json({ error: 'Sign in first.' }, 401);
 const hash = await hashText(raw);
 let rec = null;
 try {
 const kv = await env.REMINDER_KV.get('promo:' + hash);
 rec = kv ? JSON.parse(kv) : null;
 } catch {
 rec = null;
 }
 if (!rec || typeof rec !== 'object') {
 return json({ error: 'That promo code is not valid.' }, 404);
 }
 // Single use: delete the code first, then upgrade the account.
 try {
 await env.REMINDER_KV.delete('promo:' + hash);
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 user.plan = 'pro';
 user.promoAt = Date.now();
 try {
 await env.REMINDER_KV.put('user:' + user.email, JSON.stringify(user));
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 return json({ ok: true, user: publicUser(user) });
 }

 // The signed-in user makes one-time backup codes for signing in.
 if (mode === 'backup-codes') {
 const sessionEmail = await getSessionEmail(request, env);
 if (!sessionEmail) return json({ error: 'Sign in first.' }, 401);
 const limit = await rateLimit(env, 'bkcodes:' + sessionEmail, 10, 3600);
 if (!limit.ok) {
 const t = tooMany(limit.retryAfter);
 return json({ error: t.error }, t.status);
 }
 const user = await getUserByEmail(env, sessionEmail);
 if (!user) return json({ error: 'Sign in first.' }, 401);
 const codes = [];
 const hashes = [];
 for (let i = 0; i < 8; i++) {
 const c = randomHex(3).toUpperCase();
 codes.push(c.slice(0, 4) + '-' + c.slice(4));
 hashes.push(await hashText(c));
 }
 user.bk = hashes;
 try {
 await env.REMINDER_KV.put('user:' + user.email, JSON.stringify(user));
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 // Plain codes are shown once and never stored.
 return json({ ok: true, codes });
 }

 // Default: signup
 if (mode && mode !== 'signup') return json({ error: 'Unknown auth action.' }, 400);
 const limit = await rateLimit(env, 'signup:' + ip, 10, 3600);
 if (!limit.ok) {
  const t = tooMany(limit.retryAfter);
  return json({ error: t.error }, t.status);
 }
 const name = String(body?.name || '').trim().slice(0, 40);
 if (!EMAIL_RE.test(email) || email.length > 200) return json({ error: 'Add a valid email address.' }, 400);
 if (password.length < 8) return json({ error: 'The password must be at least 8 characters.' }, 400);
 if (password.length > 200) return json({ error: 'The password is too long.' }, 400);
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
  iter: PASSWORD_ITERATIONS,
  role: index.length === 0 ? 'admin' : 'user',
  plan: 'free',
  ownKey: '',
  createdAt: Date.now(),
  lastLogin: Date.now(),
 };
 try {
 await addUser(env, email, user);
 } catch {
 return json({ error: 'Storage did not save. Please try again in a minute.' }, 500);
 }
 return startSession(env, email, { ok: true, user: publicUser(user) });
}

// DELETE /api/auth -> logout
export async function onRequestDelete(context) {
 const { request, env } = context;
 if (env.REMINDER_KV) await removeSession(env, request);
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
