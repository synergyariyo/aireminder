import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Eraser, Mic, MicOff, Sparkles } from 'lucide-react';
import { useStore } from '../store';
import { isOnline } from '../lib/ai';
import { createRecognizer, type Recognizer } from '../lib/speech';
import { RichText } from './RichText';

const SUGGESTIONS = ['Start my day', 'What are my goals?', 'How am I doing?', 'Add goal: exercise for 30 minutes every day'];

export function Chat() {
  const { state, sendMessage, isBusy, clearChat, setLive, notify } = useStore();
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const recRef = useRef<Recognizer | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const online = isOnline(state.settings);
  const name = state.settings.name.trim();

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state.messages.length, isBusy]);

  useEffect(() => () => recRef.current?.stop(), []);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || isBusy) return;
    setInput('');
    recRef.current?.stop();
    void sendMessage(text);
  };

  const sendQuick = (text: string) => {
    if (!isBusy) void sendMessage(text);
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    if (!recRef.current) {
      recRef.current = createRecognizer({
        onFinal: (t) => setInput((prev) => (prev ? prev + ' ' : '') + t),
        onListeningChange: setListening,
        onError: () => notify('Microphone is blocked. Allow it in your browser settings.'),
      });
    }
    if (!recRef.current.supported) {
      notify('Voice input is not supported in this browser. Use Chrome, Edge or Safari, or type your message.');
      return;
    }
    recRef.current.start();
  };

  return (
    <div className="page chat-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">AI agent</p>
          <h1>Chat with Reminder</h1>
        </div>
        <div className="head-actions">
          <span className={`status-pill ${online ? 'is-online' : ''}`}>
            <span className="dot" />
            {online ? `Online · ${state.settings.model}` : 'Offline helper'}
          </span>
          <button className="btn btn-soft" onClick={() => setLive(true)}>
            <Mic size={16} /> Live mode
          </button>
          <button className="btn btn-ghost" onClick={clearChat} disabled={!state.messages.length}>
            <Eraser size={16} /> Clear
          </button>
        </div>
      </div>

      <div className="card chat-card">
        <div className="chat-scroll">
          {!state.messages.length && (
            <div className="chat-empty">
              <div className="orb-mini">
                <Sparkles size={22} />
              </div>
              <h3>Hi{name ? `, ${name}` : ''}. What do you want to do today?</h3>
              <p>Ask for a plan. Add goals. Upload documents. Or switch on Live mode and talk to me.</p>
              <div className="chips center">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => sendQuick(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {state.messages.map((m) => (
            <div key={m.id} className={`msg ${m.role}`}>
              {m.role === 'assistant' && (
                <div className="avatar">
                  <Sparkles size={15} />
                </div>
              )}
              <div className="bubble">
                <RichText text={m.content} />
                <time>{new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
              </div>
            </div>
          ))}

          {isBusy && (
            <div className="msg assistant">
              <div className="avatar">
                <Sparkles size={15} />
              </div>
              <div className="bubble typing">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form className="composer" onSubmit={submit}>
          <button type="button" className={`icon-btn ${listening ? 'is-rec' : ''}`} onClick={toggleMic} title="Voice input">
            {listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={listening ? 'Listening… speak now' : 'Message Reminder…'}
          />
          <button type="submit" className="send-btn" disabled={!input.trim() || isBusy} aria-label="Send">
            <ArrowUp size={18} />
          </button>
        </form>
      </div>
    </div>
  );
}
