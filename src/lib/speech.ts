/* Voice output (speech synthesis) and voice input (speech recognition). */

import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { isAndroidApp } from './native';

let speaking = false;
let speakSeq = 0;
let watchdog: number | undefined;
let queue: string[] = [];
let running = false;
// Every piece of text the AI spoke in the last 2 minutes, with the time it started.
// Live mode uses this to tell the AI's own voice apart from the user's voice.
const spokenLog: { text: string; at: number }[] = [];
const ECHO_MEMORY_MS = 120000;

/** The words the AI spoke recently. Live mode uses this to ignore its own voice. */
export function recentSpoken(): string {
 const cutoff = Date.now() - ECHO_MEMORY_MS;
 while (spokenLog.length && spokenLog[0].at < cutoff) spokenLog.shift();
 return spokenLog.map((e) => e.text).join(' ').slice(-12000);
}

function tokenize(s: string): string[] {
 return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
}

/**
 * True when a voice transcript is only the AI's own voice coming back through
 * the microphone. Live mode calls this before it sends anything, so a reply is
 * never sent again as if the user said it.
 */
export function isEchoOfAiSpeech(transcript: string): boolean {
 const t = tokenize(transcript);
 if (!t.length) return true;
 const ai = tokenize(recentSpoken());
 if (!ai.length) return false;
 const n = t.length;
 // Short words like "yes" or "ok" are normal talk. Treat them as echo only when
 // the AI said the same words a moment ago.
 if (n <= 2) {
 // Only right after the AI spoke. A later "yes" or "ok" is the user.
 const lastAt = spokenLog.length ? spokenLog[spokenLog.length - 1].at : 0;
 if (!speaking && Date.now() - lastAt > 5000) return false;
 const tail = ai.slice(-14);
 return t.every((w) => tail.includes(w));
 }
 // Slide a window over the AI words and count how many transcript words it holds.
 // Voice typing is not exact, so some words can be missed or changed.
 const span = ai.slice(-1500);
 const win = Math.max(n + 4, Math.ceil(n * 1.5));
 const step = Math.max(1, Math.floor(n / 3));
 let best = 0;
 for (let start = 0; start < span.length; start += step) {
 const seen = new Map<string, number>();
 for (let j = start; j < Math.min(span.length, start + win); j++) {
 seen.set(span[j], (seen.get(span[j]) ?? 0) + 1);
 }
 let hit = 0;
 for (const w of t) {
 const c = seen.get(w) ?? 0;
 if (c > 0) {
 hit++;
 seen.set(w, c - 1);
 }
 }
 if (hit > best) best = hit;
 if (best / n >= 0.75) break;
 }
 return best / n >= 0.55;
}
const speakingListeners = new Set<(s: boolean) => void>();
// When the AI voice last stopped. Used to keep the microphone closed for a short
// moment after the voice ends, while the sound from the speakers fades away.
let speechEndedAt = 0;

function setSpeaking(v: boolean) {
  if (speaking === v) return;
  speaking = v;
  if (!v) speechEndedAt = Date.now();
  speakingListeners.forEach((fn) => fn(v));
}

export function isSpeaking(): boolean {
  return speaking;
}

/**
 * True while the AI is talking, and for a short time after it stops.
 * Live mode uses this to keep the microphone closed during AI speech, so the
 * AI's own voice never comes back as if the user said it.
 */
export function isAiVoiceActive(graceMs = 1200): boolean {
  return speaking || (speechEndedAt > 0 && Date.now() - speechEndedAt < graceMs);
}

export function onSpeakingChange(fn: (s: boolean) => void): () => void {
  speakingListeners.add(fn);
  return () => {
    speakingListeners.delete(fn);
  };
}

export function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/^\s*\|?\s*:?-{2,}.*$/gm, '')
    .replace(/[*_#`>|]/g, '')
    .replace(/^\s*[-•]\s*/gm, '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\n+/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export interface SpeakOptions {
 voiceURI?: string;
 /** Voice pitch, 0.5 to 2. Phones with one voice still change sound with this. */
 pitch?: number;
 /** Voice speed, 0.5 to 2. */
 rate?: number;
 onEnd?: () => void;
}

/**
 * Pick the best English voice. Natural / neural / online voices sound human.
 * Old desktop voices (for example "Microsoft David Desktop") sound robotic and lose.
 */
export function scoreVoice(v: SpeechSynthesisVoice): number {
 const name = v.name.toLowerCase();
 const lang = v.lang.toLowerCase();
 let score = 0;
 if (lang.startsWith('en-us')) score += 30;
 else if (lang.startsWith('en-gb')) score += 25;
 else if (lang.startsWith('en')) score += 15;
 else return -1000;
 if (/natural|neural/.test(name)) score += 120;
 else if (/online/.test(name)) score += 90;
 if (/google/.test(name)) score += 70;
 if (/samantha|aria|jenny|guy|sonia|libby|michelle|ava|emma|brian|daniel|karen|moira|tessa|serena|kate|oliver|arthur|charlie|nova/.test(name))
 score += 60;
 if (/desktop|espeak|compact/.test(name)) score -= 90;
 if (/microsoft (david|zira|mark|hazel|george|susan)/.test(name)) score -= 60;
 return score;
}

/** Voices sorted best first, for the Settings list. */
export function sortedVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
 return [...voices].filter((v) => v.lang.toLowerCase().startsWith('en')).sort((a, b) => scoreVoice(b) - scoreVoice(a));
}

export function pickVoice(voices: SpeechSynthesisVoice[], voiceURI?: string): SpeechSynthesisVoice | null {
 if (voiceURI) {
 const chosen = voices.find((v) => v.voiceURI === voiceURI);
 if (chosen) return chosen;
 }
 const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
 if (!english.length) return null;
 let best = english[0];
 let bestScore = scoreVoice(best);
 for (const v of english.slice(1)) {
 const sc = scoreVoice(v);
 if (sc > bestScore) {
 best = v;
 bestScore = sc;
 }
 }
 return best;
}

/** Start speaking from scratch. Any queued or ongoing speech is stopped first. */
export function speak(text: string, opts: SpeakOptions = {}): void {
 stopSpeaking();
 const clean = cleanForSpeech(text);
 if (!clean) {
 opts.onEnd?.();
 return;
 }
 if (!window.speechSynthesis && !isAndroidApp()) {
 opts.onEnd?.();
 return;
 }
 const chunk = clean.slice(0, 1200);
 queue.push(chunk);
 spokenLog.push({ text: chunk, at: Date.now() });
 pump(opts);
}

/**
 * Add text to the speech queue while another sentence is still playing.
 * Used with streaming replies, so the first sentence starts as soon as it
 * arrives instead of waiting for the whole reply.
 */
export function speakMore(text: string, opts: SpeakOptions = {}): void {
 const clean = cleanForSpeech(text);
 if (!clean) return;
 if (!window.speechSynthesis && !isAndroidApp()) return;
 queue.push(clean);
 spokenLog.push({ text: clean, at: Date.now() });
 pump(opts);
}

function pump(opts: SpeakOptions): void {
 if (running) return;
 const next = queue.shift();
 if (next === undefined) return;
 runUtterance(next, opts);
}

function runUtterance(clean: string, opts: SpeakOptions): void {
 const rate = Math.min(2, Math.max(0.5, opts.rate ?? 1.02));
 const pitch = Math.min(2, Math.max(0, opts.pitch ?? 1));
 running = true;
 spokenLog.push({ text: clean, at: Date.now() });
 if (spokenLog.length > 200) spokenLog.shift();

 if (isAndroidApp()) {
 // In the Android app, use the phone's own text-to-speech engine.
 const seq = ++speakSeq;
 let done = false;
 const finish = () => {
 if (done || seq !== speakSeq) return;
 done = true;
 window.clearTimeout(watchdog);
 running = false;
 if (queue.length) {
 pump(opts);
 return;
 }
 setSpeaking(false);
 opts.onEnd?.();
 };
 setSpeaking(true);
 window.clearTimeout(watchdog);
 watchdog = window.setTimeout(finish, Math.min(120000, clean.length * 85 + 4000));
 void TextToSpeech.speak({ text: clean, lang: 'en-US', rate, pitch, volume: 1, queueStrategy: 0 })
 .then(finish)
 .catch(finish);
 return;
 }

 const synth = window.speechSynthesis;
 const u = new SpeechSynthesisUtterance(clean);
 const voice = pickVoice(synth.getVoices(), opts.voiceURI);
 if (voice) u.voice = voice;
 u.rate = Math.min(2, Math.max(0.5, opts.rate ?? 1.02));
 u.pitch = Math.min(2, Math.max(0, opts.pitch ?? 1));

 // Some browsers never fire onend (for example when no voice is installed).
 // The watchdog makes sure Live mode starts listening again.
 const seq = ++speakSeq;
 let done = false;
 const finish = () => {
 if (done || seq !== speakSeq) return;
 done = true;
 window.clearTimeout(watchdog);
 running = false;
 if (queue.length) {
 pump(opts);
 return;
 }
 setSpeaking(false);
 opts.onEnd?.();
 };
 u.onstart = () => setSpeaking(true);
 u.onend = finish;
 u.onerror = finish;
 setSpeaking(true);
 window.clearTimeout(watchdog);
 watchdog = window.setTimeout(finish, Math.min(120000, clean.length * 85 + 4000));
 synth.speak(u);
}

 export function stopSpeaking(): void {
 speakSeq++;
 queue = [];
 running = false;
 window.clearTimeout(watchdog);
 try {
 window.speechSynthesis?.cancel();
 } catch {
 /* ignore */
 }
 if (isAndroidApp()) {
 void TextToSpeech.stop().catch(() => undefined);
 }
 setSpeaking(false);
}

export function getVoices(): SpeechSynthesisVoice[] {
  try {
    return window.speechSynthesis?.getVoices?.() ?? [];
  } catch {
    return [];
  }
}

/* ---------- Speech recognition ---------- */

export interface RecognizerHandlers {
  onFinal: (text: string) => void;
  onError?: (error: string) => void;
  onListeningChange?: (listening: boolean) => void;
  lang?: string;
}

export interface Recognizer {
  supported: boolean;
  start: () => void;
  stop: () => void;
}

export function createRecognizer(handlers: RecognizerHandlers): Recognizer {
  if (isAndroidApp()) return createNativeRecognizer(handlers);
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  const SR = (w.SpeechRecognition || w.webkitSpeechRecognition) as (new () => any) | undefined;
  if (!SR) {
    return { supported: false, start() {}, stop() {} };
  }

  let rec: any = null;
  let want = false;
  // Words the browser heard but has not marked as final yet. They are sent before a restart,
  // so fast speech is not lost between short pauses.
  let pending = '';
  // Hang guard: if the microphone keeps dying and restarting fast, stop for good.
  let restarts = 0;
  let lastStart = 0;

  const build = () => {
    rec = new SR();
    rec.lang = handlers.lang || 'en-US';
     rec.continuous = true;
 // Interim results are kept, so nothing is dropped while the user speaks fast.
 rec.interimResults = true;
 rec.maxAlternatives = 3;
 rec.onresult = (e: any) => {
 let finalText = '';
 let interimText = '';
 for (let i = e.resultIndex; i < e.results.length; i++) {
 const res = e.results[i];
 let best = '';
 // Take the reading the browser trusts most, not always the first one.
 for (let a = 0; a < (res?.length || 0); a++) {
 const t = String(res[a]?.transcript || '');
 if (t.length > best.length) best = t;
 }
 if (res?.isFinal) finalText += best;
 else interimText += best;
 }
 const fin = finalText.trim();
 const interim = interimText.trim();
 if (fin) {
 handlers.onFinal(fin);
 }
 // Keep any words that are heard but not final yet, even when a final part arrives
 // in the same event. Fast speech often comes in one long mixed result.
 pending = interim;
 };
    rec.onerror = (e: any) => {
      const err = String(e?.error || 'unknown');
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        want = false;
        handlers.onListeningChange?.(false);
        handlers.onError?.(err);
      }
      // 'no-speech', 'aborted' and 'network' are normal during pauses. onend restarts
      // the microphone, so slow speech with long pauses is still caught.
    };
     rec.onend = () => {
 handlers.onListeningChange?.(false);
 // Send the words that were heard but never marked final, so they are not lost.
 if (pending) {
 const last = pending;
 pending = '';
 handlers.onFinal(last);
 }
 if (!want) return;
 const now = Date.now();
 restarts = now - lastStart < 2000 ? restarts + 1 : 0;
 lastStart = now;
 if (restarts >= 6) {
 want = false;
 handlers.onListeningChange?.(false);
 handlers.onError?.('restart-loop');
 return;
 }
 // Restart quickly, so words spoken right after a pause are still heard.
 window.setTimeout(() => {
 if (!want) return;
 try {
 rec.start();
 handlers.onListeningChange?.(true);
 } catch {
 /* already started */
 }
 }, 150);
 };
  };

  return {
    supported: true,
    start() {
      if (!rec) build();
      if (want) return;
      want = true;
      try {
        rec.start();
        handlers.onListeningChange?.(true);
      } catch {
        /* already started */
      }
    },
    stop() {
      want = false;
      try {
        rec?.stop();
      } catch {
        /* ignore */
      }
      handlers.onListeningChange?.(false);
    },
  };
}

/**
 * Android app recognizer. It uses the phone's speech service, because the
 * Android WebView has no browser speech recognition. The phone stops
 * listening after each pause, so this restarts it to keep Live mode on.
 */
function createNativeRecognizer(handlers: RecognizerHandlers): Recognizer {
  let want = false;
  let pending = '';
  let availableChecked = false;
  let listenersReady: Promise<void> | null = null;
  let restartTimer: number | undefined;
  let finalizeTimer: number | undefined;
  let watchdog: number | undefined;

  const tell = (v: boolean) => handlers.onListeningChange?.(v);

  const clearTimers = () => {
    window.clearTimeout(restartTimer);
    window.clearTimeout(finalizeTimer);
    window.clearTimeout(watchdog);
    restartTimer = undefined;
    finalizeTimer = undefined;
    watchdog = undefined;
  };

  const fail = (code: string) => {
    want = false;
    clearTimers();
    tell(false);
    handlers.onError?.(code);
  };

  // Restart the microphone when no sound arrives for a while. Some phones
  // end listening on silence without telling the app.
  const armWatchdog = () => {
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(() => {
      if (!want) return;
      void SpeechRecognition.stop().catch(() => undefined);
      window.clearTimeout(restartTimer);
      restartTimer = window.setTimeout(() => {
        if (want) void listen();
      }, 400);
    }, 9000);
  };

  const finishedSpeech = () => {
    if (!want) return;
    window.clearTimeout(finalizeTimer);
    // Give the phone a moment to send the final words, then send them and listen again.
    finalizeTimer = window.setTimeout(() => {
      if (!want) return;
      const text = pending;
      pending = '';
      if (text) handlers.onFinal(text);
      if (!want) return;
      void listen();
    }, 900);
  };

  const ensureListeners = (): Promise<void> => {
    if (listenersReady) return listenersReady;
    listenersReady = (async () => {
      await SpeechRecognition.addListener('partialResults', (data) => {
        if (!want) return;
        const matches = Array.isArray(data?.matches) ? data.matches : [];
        let best = '';
        for (const m of matches) {
          const t = String(m || '').trim();
          if (t.length > best.length) best = t;
        }
        if (best) pending = best;
        armWatchdog();
      });
      await SpeechRecognition.addListener('listeningState', (data) => {
        if (!want) return;
        if (data?.status === 'stopped') {
          tell(false);
          finishedSpeech();
        }
      });
    })().catch(() => undefined);
    return listenersReady;
  };

  const listen = async (): Promise<void> => {
    if (!want) return;
    await ensureListeners();
    if (!want) return;
    try {
      if (!availableChecked) {
        const info = await SpeechRecognition.available();
        if (!info.available) {
          fail('not-supported');
          return;
        }
        availableChecked = true;
      }
      await SpeechRecognition.start({
        language: handlers.lang || 'en-US',
        maxResults: 3,
        partialResults: true,
        popup: false,
      });
      if (!want) {
        void SpeechRecognition.stop().catch(() => undefined);
        return;
      }
      tell(true);
      armWatchdog();
    } catch (e) {
      const err = e as { message?: string; code?: string };
      const text = `${err?.message ?? ''} ${err?.code ?? ''} ${String(e)}`;
      if (/permission|not-allowed|denied/i.test(text)) {
        fail('not-allowed');
        return;
      }
      if (/not available|unavailable/i.test(text)) {
        fail('not-supported');
        return;
      }
      // Busy or stopped for a moment. Try again shortly.
      window.clearTimeout(restartTimer);
      restartTimer = window.setTimeout(() => {
        if (want) void listen();
      }, 700);
    }
  };

  return {
    supported: true,
    start() {
      if (want) return;
      want = true;
      pending = '';
      void (async () => {
        try {
          const perm = await SpeechRecognition.checkPermissions();
          if (perm.speechRecognition !== 'granted') {
            const asked = await SpeechRecognition.requestPermissions();
            if (asked.speechRecognition !== 'granted') {
              if (want) fail('not-allowed');
              return;
            }
          }
        } catch {
          /* Older phones or no dialog: try to listen and see. */
        }
        if (!want) return;
        await listen();
      })();
    },
    stop() {
      want = false;
      pending = '';
      clearTimers();
      tell(false);
      void SpeechRecognition.stop().catch(() => undefined);
    },
  };
}
