import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2, Send, Square } from 'lucide-react';
import { useStore } from '../store';
import { createRecognizer, isSpeaking, onSpeakingChange, stopSpeaking, type Recognizer } from '../lib/speech';
import { pipSupported, requestPipWindow } from '../lib/pip';
import widgetCss from '../liveWidget.css?inline';

const QUICK = ['What are my goals?', 'Plan my day', 'How am I doing?'];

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
  const [pip, setPip] = useState<PipState | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [canFloat] = useState(() => pipSupported());
  const recRef = useRef<Recognizer | null>(null);
  const pipRef = useRef<PipState | null>(null);
  const msgs = state.messages;
  const latest = msgs[msgs.length - 1];
  const shown = msgs.slice(-2);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || isBusy) return;
    void sendMessage(t);
  };

  useEffect(() => {
    const rec = createRecognizer({
      onFinal: (text) => {
        void sendMessage(text);
      },
      onListeningChange: (v) => {
        setListening(v);
        if (v) setError(null);
      },
       onError: (err) => {
 setError(
 err === 'not-allowed' || err === 'service-not-allowed'
 ? 'The microphone is blocked. Allow it in your browser settings, then tap the logo to resume.'
 : err === 'restart-loop'
 ? 'The microphone kept dropping out, so voice input paused to keep the app fast. Tap the logo to try again.'
 : `Voice input error: ${err}. Tap the logo to try again.`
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
    const off = onSpeakingChange((s) => {
      setSpeaking(s);
      if (s) rec.stop();
      else rec.start();
    });
    if (!isSpeaking()) rec.start();
    return () => {
      off();
      rec.stop();
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const resume = () => {
    if (!supported) return;
    setError(null);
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
            <img src="/icon.png" alt="" className="lw-logo" />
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

      {error && <p className="lw-error">{error}</p>}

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

  // Minimized: only a small dot stays on screen. Listening and check-ins keep running.
 if (minimized) {
 const bubble = (
 <button
 className="lw-mini"
 onClick={() => setMinimized(false)}
 aria-label="Open live mode"
 title="Live mode is still running. Click to open."
 >
 <img src="/icon.png" alt="" className="lw-mini-img" />
 <span className={`lw-mini-ring ${listening && !isBusy && !speaking ? 'is-on' : ''}`} />
 </button>
 );
 return pip ? createPortal(bubble, pip.mount) : bubble;
 }

 return pip ? createPortal(card, pip.mount) : card;
}
