import { getCode, json, storageKey } from '../_shared.js';

const ROUTES = { '/models': 'GET', '/chat/completions': 'POST' };

// POST /api/ai?code=...
// Body: { path: "/models" | "/chat/completions", body?: {...} }
// Cloudflare calls the AI endpoint for you. The API key stays on the server, and
// providers that block browser (CORS) requests work through this route.
export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.REMINDER_KV) return json({ error: 'Cloudflare storage is not set up yet.' }, 503);

  const code = getCode(request);
  if (code.length < 16) return json({ error: 'Add your sync code.' }, 400);

  const raw = await env.REMINDER_KV.get(await storageKey(code));
  if (!raw) return json({ error: 'Save the connection in Cloudflare first.' }, 404);
  const saved = JSON.parse(raw);
  if (!saved.apiBaseUrl) return json({ error: 'No API base URL is saved.' }, 400);

  let input;
  try {
    input = await request.json();
  } catch {
    return json({ error: 'The request body is not valid JSON.' }, 400);
  }

  const path = String(input?.path || '');
  const method = ROUTES[path];
  if (!method) return json({ error: 'Unsupported AI route.' }, 400);

  let target;
  try {
    target = new URL(saved.apiBaseUrl.replace(/\/+$/, '') + path);
    if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Error('bad protocol');
  } catch {
    return json({ error: 'The saved API base URL is not valid.' }, 400);
  }

  const headers = {};
  if (saved.apiKey) headers.Authorization = 'Bearer ' + saved.apiKey;
  const init = { method, headers };
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(input.body ?? {});
  }

  let res;
  try {
    res = await fetch(target.toString(), init);
  } catch {
    return json({ error: 'Cloudflare could not reach the AI endpoint. Check the API base URL.' }, 502);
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
