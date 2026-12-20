import { getCode, json, storageKey } from '../_shared.js';

const MAX_AUDIO_BYTES = 12_000_000;

// POST /api/transcribe?code=...  Multipart form field "audio" (and optional "model").
// Cloudflare sends the recording to the saved AI endpoint (/audio/transcriptions).
export async function onRequestPost(context) {
 const { request, env } = context;
 if (!env.REMINDER_KV) return json({ error: 'Cloudflare storage is not set up yet.' }, 503);

 const code = getCode(request);
 if (code.length < 16) return json({ error: 'Add your sync code.' }, 400);

 const raw = await env.REMINDER_KV.get(await storageKey(code));
 if (!raw) return json({ error: 'Save the connection in Cloudflare first.' }, 404);
 const saved = JSON.parse(raw);
 if (!saved.apiBaseUrl) return json({ error: 'No API base URL is saved.' }, 400);

 let form;
 try {
 form = await request.formData();
 } catch {
 return json({ error: 'The recording could not be read.' }, 400);
 }
 const file = form.get('audio');
 if (!file || typeof file === 'string') return json({ error: 'No audio file was received.' }, 400);
 if (file.size > MAX_AUDIO_BYTES) return json({ error: 'The recording is too long. Keep it under 2 minutes.' }, 413);

 const model = String(form.get('model') || 'whisper-1').slice(0, 60);
 let target;
 try {
 target = new URL(saved.apiBaseUrl.replace(/\/+$/, '') + '/audio/transcriptions');
 } catch {
 return json({ error: 'The saved API base URL is not valid.' }, 400);
 }

 const headers = {};
 if (saved.apiKey) headers.Authorization = 'Bearer ' + saved.apiKey;
 const up = new FormData();
 up.append('file', file, file.name || 'voice.webm');
 up.append('model', model);

 let res;
 try {
 res = await fetch(target.toString(), { method: 'POST', headers, body: up });
 } catch {
 return json({ error: 'Cloudflare could not reach the AI endpoint.' }, 502);
 }

 const text = await res.text();
 return new Response(text, {
 status: res.status,
 headers: {
 'Content-Type': res.headers.get('content-type') || 'application/json; charset=utf-8',
 'Cache-Control': 'no-store',
 },
 });
}