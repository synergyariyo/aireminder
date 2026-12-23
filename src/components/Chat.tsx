import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, AudioLines, Eraser, Globe, Mic, MicOff, Paperclip, Square, VolumeX, X } from 'lucide-react';
import { AILogo } from './Logo';
import { useStore } from '../store';
import { isOnline } from '../lib/ai';
import { createRecognizer, isSpeaking, onSpeakingChange, stopSpeaking, type Recognizer } from '../lib/speech';
import { fileToDoc } from '../lib/docs';
import { cloudReadUrl, cloudTranscribe } from '../lib/cloud';
import { RichText } from './RichText';
import type { DocFile } from '../types';

const SUGGESTIONS = ['Start my day', 'What are my goals?', 'How am I doing?', 'Add goal: exercise for 30 minutes every day'];

export function Chat() {
 const { state, sendMessage, isBusy, clearChat, notify, addDoc } = useStore();
 const [input, setInput] = useState('');
 const [listening, setListening] = useState(false);
 const recRef = useRef<Recognizer | null>(null);
 const endRef = useRef<HTMLDivElement | null>(null);
 const inputRef = useRef<HTMLTextAreaElement | null>(null);
 const fileRef = useRef<HTMLInputElement | null>(null);
 const [siteOpen, setSiteOpen] = useState(false);
 const [siteUrl, setSiteUrl] = useState('');
 const [siteQ, setSiteQ] = useState('');
 const [siteBusy, setSiteBusy] = useState(false);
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

  /* ---------- Read a website ---------- */
  const readSite = async (e?: FormEvent) => {
  e?.preventDefault();
  const url = siteUrl.trim();
  if (!url || siteBusy) return;
  setSiteBusy(true);
  try {
  const page = await cloudReadUrl(url);
  const doc: DocFile = {
  id: `${Date.now()}-web`,
  name: page.title.slice(0, 80) || url,
  size: page.text.length,
  kind: 'text',
  text: page.text.slice(0, 20000),
  addedAt: Date.now(),
  };
  addDoc(doc);
  const q = siteQ.trim() || 'Summarize this page for me.';
  setSiteOpen(false);
  setSiteUrl('');
  setSiteQ('');
  await sendMessage(`I just read the webpage “${doc.name}” (${url}). It is now in my documents. ${q}`);
  } catch (err) {
  notify(err instanceof Error ? err.message : 'The website could not be read.');
  } finally {
  setSiteBusy(false);
  }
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
  const text = await cloudTranscribe(blob);
  await sendMessage(text);
  } catch (err) {
  notify(err instanceof Error ? err.message : 'The voice note could not be transcribed.');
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

         {siteOpen && (
 <form className="site-row" onSubmit={readSite}>
 <button type="button" className="icon-btn" onClick={() => setSiteOpen(false)} title="Close" aria-label="Close">
 <X size={16} />
 </button>
 <input
 value={siteUrl}
 onChange={(e) => setSiteUrl(e.target.value)}
 placeholder="https://example.com/article"
 aria-label="Website address"
 required
 />
 <input
 value={siteQ}
 onChange={(e) => setSiteQ(e.target.value)}
 placeholder="Your question (optional)"
 aria-label="Question about the page"
 />
 <button type="submit" className="btn btn-soft" disabled={siteBusy || !siteUrl.trim()}>
 <Globe size={15} /> {siteBusy ? 'Reading…' : 'Read page'}
 </button>
 </form>
 )}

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
 <button type="button" className={`icon-btn ${siteOpen ? 'is-rec' : ''}`} onClick={() => setSiteOpen((v) => !v)} title="Read a website" aria-label="Read a website">
 <Globe size={18} />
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
