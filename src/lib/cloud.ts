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
    timezone: typeof pub?.timezone === 'string' ? pub.timezone : '',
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
    timezone: draft.timezone ?? '',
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

/* ---------------- Full data sync (goals, check-ins, documents, chat) ---------------- */

export interface CloudData {
 empty: boolean;
 goals: any[];
 checkins: any[];
 docs: any[];
 messages: any[];
 lastBriefing: string | null;
}

/** Load the saved goals, documents and chat from Cloudflare KV. */
export async function loadCloudData(code: string): Promise<CloudData> {
 const res = await call('GET', '/data', code);
 const j: any = await res.json().catch(() => null);
 if (!j) throw new CloudError('Cloudflare sent an unexpected answer.');
 return {
 empty: !!j.empty,
 goals: Array.isArray(j.goals) ? j.goals : [],
 checkins: Array.isArray(j.checkins) ? j.checkins : [],
 docs: Array.isArray(j.docs) ? j.docs : [],
 messages: Array.isArray(j.messages) ? j.messages : [],
 lastBriefing: typeof j.lastBriefing === 'string' ? j.lastBriefing : null,
 };
}

/** Save the goals, documents and chat to Cloudflare KV. */
export async function saveCloudData(code: string, data: Partial<CloudData>): Promise<void> {
 await call('PUT', '/data', code, data);
}

/** Read a web page through Cloudflare so CORS never blocks us. */
export async function cloudReadUrl(url: string): Promise<{ title: string; text: string }> {
 const res = await call('POST', '/read', '', { url });
 const j: any = await res.json().catch(() => null);
 if (!j?.text) throw new CloudError('The page could not be read.');
 return { title: String(j.title || url), text: String(j.text) };
}

/** Send a voice recording to Cloudflare; it returns the spoken text. */
export async function cloudTranscribe(code: string, blob: Blob): Promise<string> {
 const form = new FormData();
 form.append('audio', blob, 'voice-note.webm');
 let res: Response;
 try {
 res = await fetch(`${API}/transcribe?code=${encodeURIComponent(code)}`, { method: 'POST', body: form });
 } catch {
 throw new CloudError('Cloudflare is not reachable. Check your internet connection.');
 }
 if (!res.ok) {
 let msg = '';
 try {
 const j: any = await res.json();
 msg = typeof j?.error === 'string' ? j.error : '';
 } catch {
 /* not JSON */
 }
 throw new CloudError(msg || `The recording could not be transcribed (status ${res.status}).`);
 }
 const j: any = await res.json().catch(() => null);
 const text = String(j?.text || '').trim();
 if (!text) throw new CloudError('The AI service returned no text for the recording.');
 return text;
}
