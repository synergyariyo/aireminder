// Web Push sending for AI Reminder (VAPID + aes128gcm, RFC 8188 / 8291).
// Pure WebCrypto so it runs on Cloudflare Workers.

const b64urlEncode = (bytes) => {
 let bin = '';
 const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
 for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
 return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64urlDecode = (str) => {
 const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
 const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
 const out = new Uint8Array(bin.length);
 for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
 return out;
};

const VAPID_PUBLIC = 'BPImbkkCxw0--XxYZ1VHyc4DtZgFfOvrdWrn2ljucR7YSAh_FpSSiVC0Qq-8cBHD6QXMuK6SfJgZ-kbfqJsDukI';
// Private key of the VAPID key pair (P-256). Keep this out of public repos.
const VAPID_JWK = {
 kty: 'EC',
 crv: 'P-256',
 x: '8iZuSQLHDT75fFhnVUfJzgO1mAV86-t1aufaWO5xHtg',
 y: 'SAh_FpSSiVC0Qq-8cBHD6QXMuK6SfJgZ-kbfqJsDukI',
 d: 's2j3KJj2DDiYx2DUza6sf82U2mikRHis2TJcYx17akg',
 ext: true,
};
const VAPID_SUBJECT = 'https://aireminder.synergysolutionsagency.workers.dev';

export function vapidPublicKey() {
 return VAPID_PUBLIC;
}

async function vapidHeaders(endpoint) {
 const aud = new URL(endpoint).origin;
 const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
 const enc = (obj) => b64urlEncode(new TextEncoder().encode(JSON.stringify(obj)));
 const jwt = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud, exp, sub: VAPID_SUBJECT })}`;
 const key = await crypto.subtle.importKey('jwk', VAPID_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
 const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(jwt));
 return `vapid t=${jwt}.${b64urlEncode(sig)}, k=${VAPID_PUBLIC}`;
}

async function hkdf(salt, ikm, infoBytes, length) {
 const key = await crypto.subtle.importKey('raw', ikm, { name: 'HKDF' }, false, ['deriveBits']);
 return new Uint8Array(
 await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: infoBytes }, key, length * 8)
 );
}

function concatBytes(...parts) {
 const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
 let at = 0;
 for (const p of parts) {
 out.set(p, at);
 at += p.length;
 }
 return out;
}

/** Encrypt a payload for one push subscription and send it. Returns true on success. */
export async function sendPush(subscription, payload) {
 try {
 const endpoint = subscription.endpoint;
 const p256dh = b64urlDecode(subscription.keys.p256dh);
 const authSecret = b64urlDecode(subscription.keys.auth);
 if (!endpoint || p256dh.length !== 65 || authSecret.length < 16) return false;

 // Ephemeral server key pair for this message.
 const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
 const ephPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
 const uaKey = await crypto.subtle.importKey('raw', p256dh, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
 const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256);

 // RFC 8291 key derivation.
 const asPub = b64urlDecode(VAPID_PUBLIC);
 const enc = new TextEncoder();
 const prkKey = await hkdf(authSecret, new Uint8Array(shared), concatBytes(enc.encode('WebPush: info\u0000'), p256dh, asPub), 32);
 const salt = crypto.getRandomValues(new Uint8Array(16));
 const cek = await hkdf(salt, prkKey, enc.encode('Content-Encoding: aes128gcm\u0000'), 16);
 const nonce = await hkdf(salt, prkKey, enc.encode('Content-Encoding: nonce\u0000'), 12);

 const body = enc.encode(JSON.stringify(payload));
 const plain = new Uint8Array(body.length + 1);
 plain.set(body);
 plain[body.length] = 2; // padding delimiter

 const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
 const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, plain));

 // aes128gcm record: salt(16) + rs(4) + idlen(1) + keyid(65) + ciphertext.
 const rs = 4096;
 const record = new Uint8Array(16 + 4 + 1 + 65 + cipher.length);
 record.set(salt, 0);
 new DataView(record.buffer).setUint32(16, rs);
 record[20] = 65;
 record.set(ephPubRaw, 21);
 record.set(cipher, 86);

 const res = await fetch(endpoint, {
 method: 'POST',
 headers: {
 TTL: '2419200',
 Urgency: 'normal',
 'Content-Encoding': 'aes128gcm',
 'Content-Type': 'application/octet-stream',
 'Crypto-Key': `p256ecdh=${b64urlEncode(ephPubRaw)};encryption=aes128gcm`,
 Authorization: await vapidHeaders(endpoint),
 },
 body: record,
 });
 return res.ok || res.status === 201 || res.status === 202;
 } catch {
 return false;
 }
}
