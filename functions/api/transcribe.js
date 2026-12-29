import { AI_LIMITS, consumeAiQuota, json, limitMessage, resolveCode, storageKey } from '../_shared.js';
import { providerUrl } from './ai.js';

const MAX_AUDIO_BYTES = 12_000_000;

/** True when this Worker has the Cloudflare AI binding, which does speech to text for free. */
function hasAI(env) {
 return !!(env && env.AI && typeof env.AI.run === 'function');
}

function toBase64(bytes) {
 let out = '';
 const step = 0x8000;
 for (let i = 0; i < bytes.length; i += step) out += String.fromCharCode(...bytes.subarray(i, i + step));
 return btoa(out);
}

/**
 * Speak a voice note with Cloudflare's own speech model. No key and no outside service.
 * It tries the new model first, then the older one, and both ways of giving the audio.
 * Returns the text, or null when Cloudflare has no speech model on this account.
 */
async function speakWithCloud(env, file, prompt) {
 if (!hasAI(env)) return null;
 let bytes;
 try {
 bytes = new Uint8Array(await file.arrayBuffer());
 } catch {
 return null;
 }
 const b64 = toBase64(bytes);
 const tries = [
 { model: '@cf/openai/whisper-large-v3-turbo', input: { audio: b64, task: 'transcribe', language: 'en', initial_prompt: prompt } },
 { model: '@cf/openai/whisper-large-v3-turbo', input: { audio: bytes } },
 { model: '@cf/openai/whisper', input: { audio: b64 } },
 { model: '@cf/openai/whisper', input: { audio: bytes } },
 ];
 for (const t of tries) {
 try {
 const out = await env.AI.run(t.model, t.input);
 const text = (typeof out === 'string' ? out : String((out && (out.text || (out.result && out.result.text))) || '')).trim();
 if (text) return text;
 } catch {
 /* try the next shape */
 }
 }
 return null;
}

// POST /api/transcribe  Multipart form field "audio" (and optional "model").
// Cloudflare sends the recording to the saved AI endpoint (/audio/transcriptions).
// When the user's own key fails, the admin shared key is used instead.
export async function onRequestPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: 'Cloudflare storage is not set up yet.' }, 503);

 const code = await resolveCode(request, env);
 if (!code) return json({ error: 'Sign in first.' }, 401);

 let saved = null;
 try {
 const raw = await env.REMINDER_KV.get(await storageKey(code));
 const s = raw ? JSON.parse(raw) : null;
 saved = s && typeof s === 'object' ? s : null;
 } catch {
 saved = null;
 }
 let shared = null;
 try {
 const rawShared = await env.REMINDER_KV.get('admin:shared');
 const s = rawShared ? JSON.parse(rawShared) : null;
 shared = s && typeof s === 'object' ? s : null;
 } catch {
 shared = null;
 }
 const ownOk = !!(saved && saved.apiBaseUrl && saved.apiKey);
 const sharedOk = !!(shared && shared.apiBaseUrl && shared.apiKey);
 const cloudOk = hasAI(env);
 if (!ownOk && !sharedOk && !cloudOk) {
 return json({ error: 'Voice notes are not set up on this account yet. Use the mic button to speak your note instead.' }, 503);
 }

 let form;
 try {
 form = await request.formData();
 } catch {
 return json({ error: 'The recording could not be read.' }, 400);
 }
 const file = form.get('audio');
 if (!file || typeof file === 'string') return json({ error: 'No audio file was received.' }, 400);
 if (file.size > MAX_AUDIO_BYTES) return json({ error: 'The recording is too long. Keep it under 2 minutes.' }, 413);

 // Limit transcriptions for each user, so a loop cannot spend tokens without end.
 const quota = await consumeAiQuota(env, 'user:' + code.replace(/^user:/, ''), AI_LIMITS.transcribe);
 if (!quota.ok) {
 return json({ error: limitMessage(quota.retryAfter), limit: true }, 429, { 'Retry-After': String(quota.retryAfter) });
 }

 const ownModel = String(form.get('model') || 'whisper-1').slice(0, 60);

 // Some providers only accept certain transcription model names. Ask /models for one.
 const findAudioModel = async (env, base, key) => {
 try {
 const cached = await env.REMINDER_KV.get('admin:transcribeModel');
 if (cached) return cached;
 const listUrl = providerUrl(base, '/models');
 if (!listUrl) return null;
 const res = await fetch(listUrl.toString(), { headers: { Authorization: 'Bearer ' + key } });
 if (!res.ok) return null;
 const data = await res.json();
 const names = Array.isArray(data && data.data) ? data.data.map((m) => String(m && m.id || '')) : [];
 const pick = names.find((n) => /whisper/i.test(n)) || names.find((n) => /transcri/i.test(n)) || names.find((n) => /audio/i.test(n)) || null;
 if (pick) await env.REMINDER_KV.put('admin:transcribeModel', pick, { expirationTtl: 7 * 24 * 3600 });
 return pick;
 } catch {
 return null;
 }
 };

 // Help the model with fast speech, Nigerian-accented English, and the user's own names.
 const hints = String(form.get('context') || '').trim().slice(0, 900);
 const prompt =
 'Transcribe this voice note carefully. The speaker may speak slowly or fast, with pauses or without pauses. The speaker may have a Nigerian accent. ' +
 'Do not drop any words. Write every word the speaker said, in order. ' +
 'Keep names, place names and brand names exactly as said. This is a personal goal and task note. ' +
 (hints ? 'Names and topics the user often mentions: ' + hints + '. ' : '');

 const send = async (base, key, modelName) => {
 const target = providerUrl(base, '/audio/transcriptions');
 if (!target) return { res: null, badUrl: true };
 const up = new FormData();
 up.append('file', file, file.name || 'voice.webm');
 up.append('model', modelName);
 up.append('language', 'en');
 up.append('prompt', prompt);
 try {
 const res = await fetch(target.toString(), { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: up });
 return { res, badUrl: false };
 } catch {
 return { res: null, badUrl: false };
 }
 };

 // 1) Try the user's own key first. 2) Fall back to the shared key on any failure.
 let ownRes = null;
 if (ownOk) {
 const out = await send(saved.apiBaseUrl, saved.apiKey, ownModel);
 ownRes = out.res;
 if (ownRes && ownRes.ok) {
 const text = await ownRes.text();
 return new Response(text, {
 status: ownRes.status,
 headers: { 'Content-Type': ownRes.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
 });
 }
 }
 // 2) Cloudflare's own speech model. It needs no key, so every user gets it.
 // The per-user limit above already covers this call, so no extra count here.
 if (cloudOk) {
 const text = await speakWithCloud(env, file, prompt);
 if (text) return json({ text, word_count: text.split(/\s+/).length, source: 'cloudflare' });
 }

 if (sharedOk) {
 // Total shared-key calls are also capped, across all users.
 const sharedQuota = await consumeAiQuota(env, 'shared', AI_LIMITS.shared);
 if (!sharedQuota.ok) {
 if (ownRes) {
 const text = await ownRes.text();
 return new Response(text, {
 status: ownRes.status,
 headers: { 'Content-Type': ownRes.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
 });
 }
 return json({ error: limitMessage(sharedQuota.retryAfter), limit: true }, 429, { 'Retry-After': String(sharedQuota.retryAfter) });
 }
 const sharedModel = String(shared.transcribeModel || (await findAudioModel(env, shared.apiBaseUrl, shared.apiKey)) || 'whisper-1').slice(0, 60);
 const out = await send(shared.apiBaseUrl, shared.apiKey, sharedModel);
 if (out.res) {
 const text = await out.res.text();
 return new Response(text, {
 status: out.res.status,
 headers: { 'Content-Type': out.res.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
 });
 }
 if (ownRes) {
 const text = await ownRes.text();
 return new Response(text, {
 status: ownRes.status,
 headers: { 'Content-Type': ownRes.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
 });
 }
 return json({ error: 'Cloudflare could not reach the AI endpoint.' }, 502);
 }
 if (ownRes) {
 const text = await ownRes.text();
 return new Response(text, {
 status: ownRes.status,
 headers: { 'Content-Type': ownRes.headers.get('content-type') || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
 });
 }
 return json({ error: 'Cloudflare could not reach the AI endpoint.' }, 502);
}
