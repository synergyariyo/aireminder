import { htmlToText, json } from '../_shared.js';

// POST /api/read  Body: { url }
// Cloudflare fetches the page (no CORS problems in the browser) and returns plain text.
export async function onRequestPost(context) {
 const { request } = context;

 let body;
 try {
 body = await request.json();
 } catch {
 return json({ error: 'The request body is not valid JSON.' }, 400);
 }

 let target;
 try {
 target = new URL(String(body?.url || '').trim());
 if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Error('bad protocol');
 } catch {
 return json({ error: 'Add a full web address that starts with https://' }, 400);
 }

 let res;
 try {
 res = await fetch(target.toString(), {
 headers: { 'User-Agent': 'Mozilla/5.0 (AI Reminder reader)', Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8' },
 signal: AbortSignal.timeout(15000),
 });
 } catch {
 return json({ error: 'Could not reach that website. Check the address and try again.' }, 502);
 }

 if (!res.ok) return json({ error: `The website answered with status ${res.status}.` }, 502);

 const buf = await res.arrayBuffer();
 const text = new TextDecoder().decode(new Uint8Array(buf).slice(0, 1_200_000));
 const type = res.headers.get('content-type') || '';
 const looksHtml = /html/i.test(type) || /^\s*</.test(text);

 const titleMatch = looksHtml ? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text) : null;
 const title = titleMatch ? htmlToText(titleMatch[1]).slice(0, 120) : target.hostname;
 const plain = (looksHtml ? htmlToText(text) : text).replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000);

 if (!plain) return json({ error: 'The page has no readable text.' }, 422);
 return json({ title, url: target.toString(), text: plain });
}