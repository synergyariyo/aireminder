import { cleanSettings, getCode, json, publicSettings, storageKey } from '../_shared.js';

const NO_KV = 'Cloudflare storage is not set up yet. Bind a KV namespace named REMINDER_KV to this Pages project.';

// GET /api/settings?code=...  -> load the saved connection
export async function onRequestGet(context) {
  const { request, env } = context;
  if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
  const code = getCode(request);
  if (code.length < 16) return json({ error: 'Add your sync code.' }, 400);
  const raw = await env.REMINDER_KV.get(await storageKey(code));
  if (!raw) return json({ error: 'No settings were found for this sync code.' }, 404);
  return json(publicSettings(JSON.parse(raw)));
}

// PUT /api/settings?code=...  -> save the connection (AI base URL, key, model, voice, profile)
export async function onRequestPut(context) {
  const { request, env } = context;
  if (!env.REMINDER_KV) return json({ error: NO_KV }, 503);
  const code = getCode(request);
  if (code.length < 16) return json({ error: 'The sync code must be at least 16 characters.' }, 400);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'The request body is not valid JSON.' }, 400);
  }

  const next = cleanSettings(body);
  if (!next.apiBaseUrl) return json({ error: 'Add an API base URL first.' }, 400);

  const key = await storageKey(code);
  let old = null;
  try {
    const raw = await env.REMINDER_KV.get(key);
    old = raw ? JSON.parse(raw) : null;
  } catch {
    old = null;
  }
  // An empty key field means "keep the key that is already saved".
  if (!next.apiKey && old && old.apiKey) next.apiKey = old.apiKey;

  await env.REMINDER_KV.put(key, JSON.stringify(next));
  return json(publicSettings(next));
}
