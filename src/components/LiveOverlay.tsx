import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Mic, Minimize2, Send, Square } from 'lucide-react';
import { useStore } from '../store';
import { AILogo } from './Logo';
import { createRecognizer, isAiVoiceActive, isEchoOfAiSpeech, isSpeaking, onSpeakingChange, stopSpeaking, type Recognizer } from '../lib/speech';
import { notifyPermission, requestNotifyPermission, type NotifyPermission } from '../lib/notify';
import { autoCorrectText } from '../lib/autocorrect';
import { pipSupported, requestPipWindow } from '../lib/pip';
import widgetCss from '../liveWidget.css?inline';

const QUICK = ['What are my goals?', 'Plan my day', 'How am I doing?'];

const MINI_SIZE = 54;
type Pos = { x: number; y: number };

/** Keep the floating logo inside the screen and away from the chat box, Send button and Live pill. */
function avoidRects(x: number, y: number): Pos {
  const margin = 8;
  const w = window.innerWidth;
  const h = window.innerHeight;
  let nx = Math.min(Math.max(margin, x), Math.max(margin, w - MINI_SIZE - margin));
  let ny = Math.min(Math.max(margin, y), Math.max(margin, h - MINI_SIZE - margin));
  for (const sel of ['.composer', '.fab-live']) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const hit =
      nx + MINI_SIZE > r.left - 6 && nx < r.right + 6 && ny + MINI_SIZE > r.top - 6 && ny < r.bottom + 6;
    if (!hit) continue;
    const above = r.top - MINI_SIZE - 10;
    const left = r.left - MINI_SIZE - 10;
    const right = r.right + 10;
    if (above >= margin) ny = above;
    else if (right + MINI_SIZE <= w - margin) nx = right;
    else if (left >= margin) nx = left;
  }
  return { x: nx, y: ny };
}

/** Default spot: bottom-right, above the bottom nav bar and the chat box. */
function defaultMiniPos(): Pos {
  const margin = 12;
  const nav = document.querySelector('.bottom-nav');
  const navRect = nav ? nav.getBoundingClientRect() : null;
  const navTop = navRect && navRect.height > 0 ? navRect.top : window.innerHeight;
  const x = window.innerWidth - MINI_SIZE - margin;
  const y = Math.min(window.innerHeight - MINI_SIZE - margin, navTop - MINI_SIZE - margin);
  return avoidRects(x, y);
}

type PipState = { win: Window; mount: HTMLElement };

/**
 * Live mode: a small floating widget with the logo.
 * On Chrome and Edge (laptop) it can move into an always-on-top window that stays
 * over other apps, and you can drag its edge to make it smaller or bigger.
 */
export function LiveOverlay() {
  const { state, isBusy, sendMessage, setLive } = useStore();
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [minimized, setMinimized] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const dragRef = useRef<{ id: number; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const movedRef = useRef(false);
  const [pip, setPip] = useState<PipState | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [canFloat] = useState(() => pipSupported());
  const recRef = useRef<Recognizer | null>(null);
  const pipRef = useRef<PipState | null>(null);
  const [notifyPerm, setNotifyPerm] = useState<NotifyPermission>(notifyPermission());
  const msgs = state.messages;
  const latest = msgs[msgs.length - 1];
  const shown = msgs.slice(-2);

  const autoRef = useRef(state.settings.autoCorrect);
  autoRef.current = state.settings.autoCorrect;

  const send = (text: string) => {
    const raw = text.trim();
    if (!raw || isBusy) return;
    void sendMessage(autoRef.current ? autoCorrectText(raw) : raw);
  };

   useEffect(() => {
 // One tap for every permission Live mode needs. The request runs inside this click,
 // so the phone always shows its pop-up, even if the app was open in the background.
 if (notifyPerm === 'default') void requestNotifyPermission().then(setNotifyPerm);
 try {
 navigator.mediaDevices?.getUserMedia({ audio: true })
 .then((stream) => stream.getTracks().forEach((t) => t.stop()))
 .catch(() => undefined);
 } catch {
 /* older browsers */
 }
 }, [notifyPerm]);

 useEffect(() => {
 const rec = createRecognizer({
 onFinal: (text) => {
 const raw = text.trim();
 if (!raw) return;
 // Ignore the AI's own voice coming back through the microphone. It is not the user,
 // so it never goes back to the AI as if the user said it.
 if (isEchoOfAiSpeech(raw) || isAiVoiceActive()) return;
 // The user is speaking: pause the voice at once and listen.
 if (isSpeaking()) stopSpeaking();
 const t = autoRef.current ? autoCorrectText(raw) : raw;
 void sendMessage(t);
 },
 onListeningChange: (v) => {
 setListening(v);
 if (v) setError(null);
 },
 onError: (err) => {
 setError(
 err === 'not-allowed' || err === 'service-not-allowed'
 ? 'The microphone is blocked. Tap Allow microphone below so the phone shows its permission pop-up.'
 : err === 'restart-loop'
 ? 'The microphone kept dropping out, so voice input paused to keep the app fast. Tap Allow microphone to try again.'
 : `Voice input error: ${err}. Tap Allow microphone to try again.`
 );
 },
 });
 recRef.current = rec;
 setSupported(rec.supported);
 if (!rec.supported) {
 setError('Voice input is not supported in this browser. Type your message below instead.');
 return () => {
 stopSpeaking();
 };
 }
 const off = onSpeakingChange(setSpeaking);
 // The AI may already be talking (for example the Live mode greeting).
 setSpeaking(isSpeaking());
 rec.start();
 return () => {
 off();
 rec.stop();
 stopSpeaking();
 };
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 // Solid echo guard: close the microphone while the AI voice plays from the
 // speakers, and open it again when the voice ends. Without this, the phone or
 // laptop hears the AI and types its words back as if the user said them.
 useEffect(() => {
 if (!supported) return;
 if (speaking) {
 recRef.current?.stop();
 return;
 }
 // Wait a moment so the last sound from the speakers dies away first.
 const timer = window.setTimeout(() => recRef.current?.start(), 650);
 return () => window.clearTimeout(timer);
 }, [speaking, supported]);

 // Phones sleep and mute the microphone when the app goes to the background.
 // When the user comes back, ask to listen again straight away, so Live mode keeps working.
 useEffect(() => {
 if (!supported) return;
 const wake = () => {
 if (document.visibilityState !== 'visible') return;
 setError(null);
 recRef.current?.start();
 };
 document.addEventListener('visibilitychange', wake);
 window.addEventListener('focus', wake);
 return () => {
 document.removeEventListener('visibilitychange', wake);
 window.removeEventListener('focus', wake);
 };
 }, [supported]);

  // Close the floating window when live mode stops.
  useEffect(() => {
    return () => {
      try {
        pipRef.current?.win.close();
      } catch {
        /* already closed */
      }
    };
  }, []);

  // Flash the newest assistant message (a check-in, for example).
  const lastIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = latest?.id ?? null;
    if (id && lastIdRef.current && lastIdRef.current !== id && latest?.role === 'assistant') {
      setFreshId(id);
      const t = window.setTimeout(() => setFreshId(null), 6000);
      lastIdRef.current = id;
      return () => window.clearTimeout(t);
    }
    lastIdRef.current = id;
  }, [latest]);

  // Place the small logo in a safe spot, and keep it on screen when the window changes size.
  useEffect(() => {
    if (!minimized) return;
    setPos((cur) => cur ?? defaultMiniPos());
    const onResize = () => setPos((cur) => (cur ? avoidRects(cur.x, cur.y) : defaultMiniPos()));
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [minimized]);

  const onMiniDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (pip) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const start = pos ?? { x: r.left, y: r.top };
    dragRef.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: start.x, oy: start.y, moved: false };
    movedRef.current = false;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* older browsers */
    }
  };

  const onMiniMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      d.moved = true;
      movedRef.current = true;
    }
    if (!d.moved) return;
    setPos(avoidRects(d.ox + dx, d.oy + dy));
  };

  const onMiniUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = null;
    if (d.moved) window.setTimeout(() => { movedRef.current = false; }, 80);
  };

  const usePip = (next: PipState | null) => {
    pipRef.current = next;
    setPip(next);
  };

  const openPip = async () => {
    if (!pipSupported() || pipRef.current) return;
    try {
      const win = await requestPipWindow(340, 250);
      const doc = win.document;
      doc.documentElement.className = 'lw-pip-html';
      doc.title = 'AI Reminder · Live';
      const style = doc.createElement('style');
      style.textContent = widgetCss;
      doc.head.appendChild(style);
      doc.body.className = 'lw-pip';
      const mount = doc.createElement('div');
      mount.id = 'lw-root';
      doc.body.appendChild(mount);
      win.addEventListener('pagehide', () => {
        // The user closed the floating window. Live mode stays on in this page.
        if (pipRef.current?.win === win) usePip(null);
      });
      usePip({ win, mount });
    } catch (e) {
      // The browser did not allow the floating window. Stay in this page and say why.
      setError(`The floating window did not open. ${e instanceof Error ? e.message : ''}`.trim());
    }
  };

   // One tap that runs the phone pop-ups, then starts listening again.
 const resume = () => {
 if (!supported) return;
 setError(null);
 // While the AI speaks, a tap on the logo stops its voice. Listening comes back
 // on its own when the voice stops.
 if (isSpeaking()) {
 stopSpeaking();
 return;
 }
 if (notifyPerm === 'default') void requestNotifyPermission().then(setNotifyPerm);
 try {
 navigator.mediaDevices?.getUserMedia({ audio: true })
 .then((stream) => stream.getTracks().forEach((t) => t.stop()))
 .catch(() => undefined);
 } catch {
 /* older browsers */
 }
 recRef.current?.start();
 };

  const status = isBusy ? 'Thinking…' : speaking ? 'Speaking…' : listening ? 'Listening…' : supported ? 'Tap the logo to resume' : 'Voice is off';
  const statusClass = isBusy ? 'is-thinking' : speaking ? 'is-speaking' : !listening ? 'is-off' : '';

  const card = (
    <section className="lw-card" role="dialog" aria-label="Live mode">
      <div className="lw-head">
        <span className="lw-logo-wrap">
          <span className="lw-logo-ring" />
          <button className="lw-logo-btn" onClick={resume} aria-label="Resume listening" title="Resume listening">
            <AILogo size={34} className="lw-logo" />
          </button>
        </span>
         <div className="lw-title">
 <strong>AI Reminder · Live</strong>
 <span className={`lw-status ${statusClass}`}>{status}</span>
 </div>
 <button className="lw-icon-btn" onClick={() => setMinimized(true)} aria-label="Minimize live mode" title="Minimize — it keeps listening">
 <Minimize2 size={13} />
 </button>
 <button className="lw-icon-btn" onClick={() => setLive(false)} aria-label="Pause live mode" title="Pause live mode">
 <Square size={13} fill="currentColor" />
 </button>
      </div>

      <div className="lw-thread">
        {!msgs.length && <p className="lw-hint">Speak now. Try: &quot;What are my goals?&quot; or &quot;Plan my day&quot;.</p>}
        {shown.map((m) => (
          <p key={m.id} className={`lw-msg ${m.role === 'user' ? 'is-user' : ''} ${m.id === freshId ? 'is-fresh' : ''}`}>
            {m.content}
          </p>
        ))}
        {isBusy && <p className="lw-hint">Reminder is thinking…</p>}
      </div>

      {error && (
 <div className="lw-error-wrap">
 <p className="lw-error">{error}</p>
 {supported && (
 <button className="lw-allow" onClick={resume}>
 <Mic size={13} /> Allow microphone
 </button>
 )}
 </div>
 )}

      <form
        className="lw-form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          send(draft);
          setDraft('');
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Type a message…" aria-label="Message" />
        <button type="submit" disabled={!draft.trim() || isBusy} aria-label="Send">
          <Send size={15} />
        </button>
      </form>

      {!pip && (
        <>
          <div className="lw-chips">
            {QUICK.map((q) => (
              <button key={q} className="lw-chip" onClick={() => send(q)}>
                {q}
              </button>
            ))}
          </div>
          {canFloat && (
            <button className="lw-float" onClick={() => void openPip()} title="Keep this window on top of other apps">
              <Maximize2 size={13} /> Float over other apps
            </button>
          )}
        </>
      )}
    </section>
  );

  // Minimized: only a small dot stays on screen. Drag it anywhere. Listening and check-ins keep running.
 if (minimized) {
 const bubble = (
 <button
 className="lw-mini"
 style={!pip && pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto', touchAction: 'none' } : undefined}
 onPointerDown={onMiniDown}
 onPointerMove={onMiniMove}
 onPointerUp={onMiniUp}
 onPointerCancel={onMiniUp}
 onClick={() => {
   if (movedRef.current) return;
   setMinimized(false);
 }}
 aria-label="Open live mode. Drag to move."
 title="Drag to move. Click to open live mode."
 >
 <AILogo size={34} className="lw-mini-img" />
 <span className={`lw-mini-ring ${listening && !isBusy && !speaking ? 'is-on' : ''}`} />
 </button>
 );
 return pip ? createPortal(bubble, pip.mount) : bubble;
 }

 return pip ? createPortal(card, pip.mount) : card;
}
