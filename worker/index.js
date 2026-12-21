// Cloudflare Worker entry for AI Reminder.
// It serves the built app from ./dist and handles the /api routes with the same
// code as the Pages Functions in functions/api/.
import { json, SECURITY_HEADERS } from '../functions/_shared.js';

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

async function serveAsset(env, request) {
  const res = await env.ASSETS.fetch(request);
  const headers = new Headers(res.headers);
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', CSP);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
import { onRequestGet as getSettings, onRequestPut as putSettings } from '../functions/api/settings.js';
import { onRequestPost as postAi } from '../functions/api/ai.js';
import { onRequestGet as getData, onRequestPut as putData } from '../functions/api/data.js';
import { onRequestPost as postRead } from '../functions/api/read.js';
import { onRequestPost as postTranscribe } from '../functions/api/transcribe.js';
import { onRequestPost as postAuth, onRequestDelete as deleteAuth, onRequestGet as getMe } from '../functions/api/auth.js';
import { onRequestGet as getAdmin, onRequestPost as postAdmin } from '../functions/api/admin.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    // Block cross-site form posts. The session cookie is SameSite=Lax; this adds a second lock.
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const origin = request.headers.get('origin');
      if (origin) {
        let originHost = '';
        try {
          originHost = new URL(origin).host;
        } catch {
          originHost = '';
        }
        if (!originHost || originHost !== url.host) return json({ error: 'Cross-site request blocked.' }, 403);
      }
    }

    if (path === '/api/settings') {
      if (request.method === 'GET') return getSettings({ request, env });
      if (request.method === 'PUT') return putSettings({ request, env });
      return json({ error: 'Method not allowed.' }, 405);
    }
     if (path === '/api/ai') {
 if (request.method === 'POST') return postAi({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/data') {
 if (request.method === 'GET') return getData({ request, env });
 if (request.method === 'PUT') return putData({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/read') {
 if (request.method === 'POST') return postRead({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/auth') {
 if (request.method === 'POST') return postAuth({ request, env });
 if (request.method === 'DELETE') return deleteAuth({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/auth/me') {
 if (request.method === 'GET') return getMe({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/admin') {
 if (request.method === 'GET') return getAdmin({ request, env });
 if (request.method === 'POST') return postAdmin({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
 if (path === '/api/transcribe') {
 if (request.method === 'POST') return postTranscribe({ request, env });
 return json({ error: 'Method not allowed.' }, 405);
 }
    if (path.startsWith('/api/')) return json({ error: 'Not found.' }, 404);

    return serveAsset(env, request);
  },
};
