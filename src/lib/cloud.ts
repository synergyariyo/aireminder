import type { Settings } from '../types';

/** Base path of our Cloudflare Pages Functions. Set VITE_API_BASE to use another Worker. */
const API = (((import.meta.env.VITE_API_BASE as string | undefined) || '/api').trim()).replace(/\/+$/, '');

export class CloudError extends Error {}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Create a private sync code. It is the only key to your settings in Cloudflare. */
export function newSyncCode(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  let raw = '';
  for (const b of bytes) raw += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return raw.replace(/(.{6})(?=.)/g, '$1-');
}

async function readError(res: Response): Promise<string> {
  try {
    const j = await res.json();
    const msg = typeof j?.error === 'string' ? j.error : j?.error?.message || j?.message || '';
    if (msg) return String(msg);
  } catch {
    /* not JSON */
  }
  return '';
}

async function callRaw(method: 'GET' | 'PUT' | 'POST', path: string, code: string, body?: unknown): Promise<Response> {
  try {
    return await fetch(`${API}${path}?code=${encodeURIComponent(code)}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new CloudError('Cloudflare is not reachable. Check your internet connection.');
  }
}

async function call(method: 'GET' | 'PUT' | 'POST', path: string, code: string, body?: unknown): Promise<Response> {
  const res = await callRaw(method, path, code, body);
  if (!res.ok) {
    let msg = await readError(res);
    if (!msg && (res.status === 404 || res.status === 503)) msg = 'Cloudflare storage is not set up on this site yet.';
    if (!msg) msg = `Cloudflare answered with status ${res.status}.`;
    throw new CloudError(msg);
  }
  return res;
}

/** `onboarded` is not stored in Cloudflare; callers keep the local value. */
function cloudSettings(pub: any, code: string): Settings {
  return {
    name: typeof pub?.name === 'string' ? pub.name : '',
    apiBaseUrl: typeof pub?.apiBaseUrl === 'string' ? pub.apiBaseUrl : '',
    apiKey: '',
    model: typeof pub?.model === 'string' ? pub.model : '',
    briefingTime: typeof pub?.briefingTime === 'string' ? pub.briefingTime : '07:00',
    speakReplies: pub?.speakReplies !== false,
    voiceURI: typeof pub?.voiceURI === 'string' ? pub.voiceURI : '',
    onboarded: false,
    syncCode: code,
    cloud: true,
    hasKey: !!pub?.hasKey,
  };
}

/** Save the connection in Cloudflare KV. An empty apiKey keeps the key that is already stored. */
export async function saveCloudSettings(code: string, draft: Partial<Settings>): Promise<Settings> {
  const res = await call('PUT', '/settings', code, {
    name: draft.name ?? '',
    apiBaseUrl: draft.apiBaseUrl ?? '',
    apiKey: draft.apiKey ?? '',
    model: draft.model ?? '',
    briefingTime: draft.briefingTime || '07:00',
    speakReplies: draft.speakReplies !== false,
    voiceURI: draft.voiceURI ?? '',
  });
  const pub = await res.json().catch(() => null);
  return cloudSettings(pub, code);
}

/** Load a connection that was saved in Cloudflare (for example on another device). */
export async function loadCloudSettings(code: string): Promise<Settings> {
  const res = await call('GET', '/settings', code);
  const pub = await res.json().catch(() => null);
  return cloudSettings(pub, code);
}

/** Ask Cloudflare to call the saved AI endpoint. The key never goes to the browser. */
export async function cloudAi(code: string, path: '/models' | '/chat/completions', body?: Record<string, any>): Promise<Response> {
  return callRaw('POST', '/ai', code, body === undefined ? { path } : { path, body });
}
