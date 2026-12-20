/* Voice output (speech synthesis) and voice input (speech recognition). */

let speaking = false;
let speakSeq = 0;
let watchdog: number | undefined;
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
  onEnd?: () => void;
}

export function speak(text: string, opts: SpeakOptions = {}): void {
  const synth = window.speechSynthesis;
  if (!synth) {
    opts.onEnd?.();
    return;
  }
  synth.cancel();
  const clean = cleanForSpeech(text);
  if (!clean) {
    opts.onEnd?.();
    return;
  }
  const u = new SpeechSynthesisUtterance(clean.slice(0, 1200));
  const voices = synth.getVoices();
  const voice =
    (opts.voiceURI && voices.find((v) => v.voiceURI === opts.voiceURI)) ||
    voices.find((v) => v.lang.startsWith('en')) ||
    null;
  if (voice) u.voice = voice;
  u.rate = 1.02;
  u.pitch = 1;

  // Some browsers never fire onend (for example when no voice is installed).
  // The watchdog makes sure Live mode starts listening again.
  const seq = ++speakSeq;
  let done = false;
  const finish = () => {
    if (done || seq !== speakSeq) return;
    done = true;
    window.clearTimeout(watchdog);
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
