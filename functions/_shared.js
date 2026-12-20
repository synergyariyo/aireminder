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
    speakReplies: s.speakReplies !== false,
    voiceURI: str(s.voiceURI, 200),
    updatedAt: Date.now(),
  };
}

/** Never send the API key back to the browser. Tell the client only that a key is stored. */
export function publicSettings(s) {
  const { apiKey, ...rest } = s;
  return { ...rest, hasKey: !!apiKey };
}
