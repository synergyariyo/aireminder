import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, AudioLines, Eraser, Mic, MicOff, Paperclip, Square, VolumeX } from 'lucide-react';
import { AILogo } from './Logo';
import { useStore } from '../store';
import { isOnline } from '../lib/ai';
import { createRecognizer, isSpeaking, onSpeakingChange, stopSpeaking, type Recognizer } from '../lib/speech';
import { fileToDoc } from '../lib/docs';
import { cloudTranscribe, CloudError } from '../lib/cloud';
import { autoCorrectText } from '../lib/autocorrect';
import { RichText } from './RichText';

const SUGGESTIONS = ['Start my day', 'What are my goals?', 'How am I doing?', 'Add goal: exercise for 30 minutes every day'];

export function Chat() {
 const { state, sendMessage, isBusy, clearChat, notify, addDoc } = useStore();
 const [input, setInput] = useState('');
 const [listening, setListening] = useState(false);
 const recRef = useRef<Recognizer | null>(null);
 const endRef = useRef<HTMLDivElement | null>(null);
 const inputRef = useRef<HTMLTextAreaElement | null>(null);
 const fileRef = useRef<HTMLInputElement | null>(null);
 // On a phone keyboard, Enter adds a new line, so the message needs a second Enter or the send button.
 const touchRef = useRef(false);
 const lastEnterRef = useRef(0);
 const [enterHint, setEnterHint] = useState(false);
 useEffect(() => {
 touchRef.current = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
 }, []);
 const [recording, setRecording] = useState(false);
 const recorderRef = useRef<MediaRecorder | null>(null);
 const chunksRef = useRef<Blob[]>([]);

  const [netUp, setNetUp] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const on = () => setNetUp(true);
    const off = () => setNetUp(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  const online = isOnline(state.settings) && netUp;
 const [speaking, setSpeaking] = useState(() => (typeof window === 'undefined' ? false : isSpeaking()));
 useEffect(() => onSpeakingChange(setSpeaking), []);
  const offlineLabel = state.settings.offlineMode ? 'Offline mode' : netUp ? 'Offline help' : 'Offline · no internet';
  const name = state.settings.name.trim();

   const lastMsg = state.messages[state.messages.length - 1];
 useEffect(() => {
 endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
 }, [state.messages.length, isBusy, lastMsg?.content]);

  useEffect(() => () => recRef.current?.stop(), []);

  // Grow the message box as the user types, so long messages stay easy to read.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const raw = input.trim();
    if (!raw || isBusy) return;
    const text = state.settings.autoCorrect ? autoCorrectText(raw) : raw;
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
        onFinal: (t) => {
          const fixed = state.settings.autoCorrect ? autoCorrectText(t) : t;
          setInput((prev) => (prev ? prev + ' ' : '') + fixed);
        },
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

  /* ---------- Document upload ---------- */
  const onFiles = async (files: FileList | null) => {
  if (!files?.length) return;
  for (const file of Array.from(files)) {
  try {
  const doc = await fileToDoc(file);
  addDoc(doc);
  notify(`“${doc.name}” is attached. Ask me anything about it.`);
  } catch (e) {
  notify(e instanceof Error ? e.message : `Could not read ${file.name}.`);
  }
  }
  if (fileRef.current) fileRef.current.value = '';
  };

  /* ---------- Voice note ---------- */
  const toggleRecording = async () => {
  if (recording) {
  recorderRef.current?.stop();
  return;
  }
  if (!state.settings.cloud) {
  notify('Sign in first. Voice notes are transcribed in Cloudflare.');
  return;
  }
  if (typeof MediaRecorder === 'undefined') {
  notify('Recording is not supported in this browser. Use the mic button to dictate instead.');
  return;
  }
  try {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  chunksRef.current = [];
  rec.ondataavailable = (e) => {
  if (e.data.size) chunksRef.current.push(e.data);
  };
  rec.onstop = () => {
  stream.getTracks().forEach((t) => t.stop());
  setRecording(false);
  const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
  if (blob.size < 1500) {
  notify('That recording was too short.');
  return;
  }
  void (async () => {
  try {
  notify('Transcribing your voice note…');
  // Send the user's own names and goal topics, so the model hears them right.
 const names = state.goals.slice(0, 12).map((g) => g.title).join(', ');
 const heard = await cloudTranscribe(blob, [state.settings.name.trim(), names].filter(Boolean).join('. '));
  await sendMessage(state.settings.autoCorrect ? autoCorrectText(heard) : heard);
  } catch (err) {
  // No speech model on the account: fall back to live voice typing, which the browser does itself.
  const msg = err instanceof Error ? err.message : '';
  if (err instanceof CloudError && (err.status === 503 || /not set up|not connected/i.test(msg))) {
  notify('Voice notes are not set up yet. I started voice typing instead — speak your note now.');
  if (!listening) toggleMic();
  return;
  }
  notify(msg || 'The voice note could not be transcribed.');
  }
  })();
  };
  rec.start();
  recorderRef.current = rec;
  setRecording(true);
  } catch {
  notify('The microphone is blocked. Allow it in your browser settings.');
  }
  };

  return (
    <div className="page chat-page">
      <div className="page-head chat-head">
        <div>
          <p className="eyebrow">AI agent</p>
          <h1>Chat with Reminder</h1>
        </div>
        <div className="head-actions">
          <span className={`status-pill ${online ? 'is-online' : ''}`}>
            <span className="dot" />
            {online ? `Online · ${state.settings.model}` : offlineLabel}
          </span>
          {speaking && (
            <button className="btn btn-ghost" onClick={stopSpeaking} title="Stop the voice">
              <VolumeX size={16} /> Stop voice
            </button>
          )}
          <button className="icon-btn" onClick={clearChat} disabled={!state.messages.length} title="Clear chat" aria-label="Clear chat">
            <Eraser size={17} />
          </button>
        </div>
      </div>

      <div className="card chat-card">
        <div className="chat-scroll">
          {!state.messages.length && (
            <div className="chat-empty">
              <div className="orb-mini orb-logo">
                <AILogo size={52} />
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

          {state.messages.map((m) =>
            // While the reply is still empty, the typing bubble below shows the logo once.
            m.role === 'assistant' && isBusy && !m.content && m.id === lastMsg?.id ? null : (
              <div key={m.id} className={`msg ${m.role}`}>
                {m.role === 'assistant' && (
                  <div className="avatar avatar-ai">
                    <AILogo size={30} />
                  </div>
                )}
                <div className="bubble">
                  <RichText text={m.content} />
                  <time>{new Date(m.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                </div>
              </div>
            )
          )}

           {isBusy && !(lastMsg?.role === 'assistant' && lastMsg.content) && (
 <div className="msg assistant">
 <div className="avatar avatar-ai">
 <AILogo size={30} />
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
 <button type="button" className={`icon-btn ${listening ? 'is-rec' : ''}`} onClick={toggleMic} title="Dictate into the text box">
 {listening ? <MicOff size={18} /> : <Mic size={18} />}
 </button>
 <button type="button" className={`icon-btn ${recording ? 'is-rec' : ''}`} onClick={() => void toggleRecording()} title={recording ? 'Stop voice note' : 'Record a voice note'}>
 {recording ? <Square size={16} fill="currentColor" /> : <AudioLines size={18} />}
 </button>
 <button type="button" className="icon-btn" onClick={() => fileRef.current?.click()} title="Attach a document" aria-label="Attach a document">
 <Paperclip size={18} />
 </button>
 <input ref={fileRef} type="file" multiple accept=".txt,.md,.csv,.json,.log,.yaml,.yml,text/*" className="visually-hidden" onChange={(e) => void onFiles(e.target.files)} style={{ display: 'none' }} />
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
             onKeyDown={(e) => {
 if (e.key === 'Enter' && !e.shiftKey) {
 e.preventDefault();
 if (!touchRef.current) {
 submit();
 return;
 }
 // Phone keyboards: the first Enter only marks your place. Press again within 3 seconds to send.
 const now = Date.now();
 if (now - lastEnterRef.current < 3000) {
 lastEnterRef.current = 0;
 setEnterHint(false);
 submit();
 } else {
 lastEnterRef.current = now;
 setEnterHint(true);
 window.setTimeout(() => {
 if (Date.now() - lastEnterRef.current >= 2900) setEnterHint(false);
 }, 3100);
 }
 }
 }}
            placeholder={listening ? 'Listening… speak now' : 'Message Reminder…'}
            spellCheck
            autoCorrect="on"
            autoCapitalize="sentences"
          />
           <button type="submit" className="send-btn" disabled={!input.trim() || isBusy} aria-label="Send">
 <ArrowUp size={18} />
 </button>
 </form>
 {enterHint && <p className="hint-line">Press Enter again to send, or tap the send button.</p>}
      </div>
    </div>
  );
}
