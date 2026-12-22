/* Voice output (speech synthesis) and voice input (speech recognition). */

let speaking = false;
let speakSeq = 0;
let watchdog: number | undefined;
let queue: string[] = [];
let running = false;
let spokenRecent = '';

/** The words the AI spoke recently. Live mode uses this to ignore its own voice. */
export function recentSpoken(): string {
 return spokenRecent;
}
const speakingListeners = new Set<(s: boolean) => void>();

function setSpeaking(v: boolean) {
  if (speaking === v) return;
  speaking = v;
  speakingListeners.forEach((fn) => fn(v));
}

export function isSpeaking(): boolean {
  return speaking;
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
    .replace(/[*_#`>]/g, '')
    .replace(/^\s*[-•]\s*/gm, '')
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
 if (!window.speechSynthesis) {
 opts.onEnd?.();
 return;
 }
 queue.push(clean.slice(0, 1200));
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
 if (!window.speechSynthesis) return;
 queue.push(clean);
 pump(opts);
}

function pump(opts: SpeakOptions): void {
 if (running) return;
 const next = queue.shift();
 if (next === undefined) return;
 runUtterance(next, opts);
}

function runUtterance(clean: string, opts: SpeakOptions): void {
 const synth = window.speechSynthesis;
 running = true;
 spokenRecent = (spokenRecent + ' ' + clean).slice(-500);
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
 spokenRecent = '';
 window.clearTimeout(watchdog);
 try {
 window.speechSynthesis?.cancel();
 } catch {
 /* ignore */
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
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  const SR = (w.SpeechRecognition || w.webkitSpeechRecognition) as (new () => any) | undefined;
  if (!SR) {
    return { supported: false, start() {}, stop() {} };
  }

  let rec: any = null;
  let want = false;
  // Hang guard: if the microphone keeps dying and restarting fast, stop for good.
  let restarts = 0;
  let lastStart = 0;

  const build = () => {
    rec = new SR();
    rec.lang = handlers.lang || 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      let text = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) text += e.results[i][0].transcript;
      }
      text = text.trim();
      if (text) handlers.onFinal(text);
    };
    rec.onerror = (e: any) => {
      const err = String(e?.error || 'unknown');
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        want = false;
        handlers.onListeningChange?.(false);
        handlers.onError?.(err);
      }
    };
     rec.onend = () => {
 handlers.onListeningChange?.(false);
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
 window.setTimeout(() => {
 if (!want) return;
 try {
 rec.start();
 handlers.onListeningChange?.(true);
 } catch {
 /* already started */
 }
 }, 350);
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
