import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, Square, VolumeX } from 'lucide-react';
import { useStore } from '../store';
import { AILogo } from './Logo';
import { RichText } from './RichText';
import { createRecognizer, isAiVoiceActive, isEchoOfAiSpeech, isSpeaking, onSpeakingChange, stopSpeaking, type Recognizer } from '../lib/speech';
import { autoCorrectText } from '../lib/autocorrect';

const SUGGESTIONS = ['What are my goals?', 'Start my day', 'How am I doing?'];

/**
 * Live mode uses the same layout as the Chat page. The only differences:
 * the microphone is always listening, and tapping the logo in the head
 * stops the AI voice straight away.
 */
export function LiveOverlay() {
 const { state, isBusy, sendMessage, setLive } = useStore();
 const [listening, setListening] = useState(false);
 const [speaking, setSpeaking] = useState(false);
 const [supported, setSupported] = useState(true);
 const [error, setError] = useState<string | null>(null);
 const [draft, setDraft] = useState('');
 const recRef = useRef<Recognizer | null>(null);
 const msgs = state.messages;
 const endRef = useRef<HTMLDivElement | null>(null);
 const lastMsg = msgs[msgs.length - 1];

 const autoRef = useRef(state.settings.autoCorrect);
 autoRef.current = state.settings.autoCorrect;

 const send = (text: string) => {
 const raw = text.trim();
 if (!raw || isBusy) return;
 void sendMessage(autoRef.current ? autoCorrectText(raw) : raw);
 };

 useEffect(() => {
 const rec = createRecognizer({
 onFinal: (text) => {
 const raw = text.trim();
 if (!raw) return;
 // Ignore the AI's own voice coming back through the microphone.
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
 ? 'The microphone is blocked. Tap the mic button to try again.'
 : err === 'restart-loop'
 ? 'The microphone kept dropping out, so voice input paused. Tap the mic button to try again.'
 : `Voice input error: ${err}. Tap the mic button to try again.`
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
 setSpeaking(isSpeaking());
 rec.start();
 return () => {
 off();
 rec.stop();
 stopSpeaking();
 };
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 // Solid echo guard: close the microphone while the AI voice plays, and open it again when it ends.
 useEffect(() => {
 if (!supported) return;
 if (speaking) {
 recRef.current?.stop();
 return;
 }
 const timer = window.setTimeout(() => recRef.current?.start(), 650);
 return () => window.clearTimeout(timer);
 }, [speaking, supported]);

 // Phones mute the microphone in the background. Start again when the user returns.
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

 useEffect(() => {
 endRef.current?.scrollIntoView({ block: 'end' });
 }, [msgs, isBusy]);

 // Tap the logo: stop the AI voice at once. Listening comes back when the voice stops.
 const toggleVoice = () => {
 if (isSpeaking()) {
 stopSpeaking();
 return;
 }
 if (!supported) return;
 setError(null);
 recRef.current?.start();
 };

 const status = isBusy ? 'Thinking…' : speaking ? 'Speaking…' : listening ? 'Listening…' : supported ? 'Tap the logo to listen' : 'Voice is off';

 const submit = (e: FormEvent) => {
 e.preventDefault();
 send(draft);
 setDraft('');
 };

 return (
 <div className="page chat-page live-page">
 <div className="page-head chat-head">
 <div>
 <p className="eyebrow">Live mode</p>
 <h1>
 <button className="live-logo-btn" onClick={toggleVoice} title={speaking ? 'Tap to stop the voice' : 'Tap to listen'} aria-label={speaking ? 'Stop the voice' : 'Listen'}>
 <AILogo size={34} />
 </button>
 Live with Reminder
 </h1>
 <p className="sub">{status} · {supported ? 'The microphone is on while live mode is open.' : 'Type below to talk with Reminder.'}</p>
 </div>
 <div className="head-actions">
 <span className={`status-pill ${listening ? 'is-online' : ''}`}>
 <span className="dot" />
 {status}
 </span>
 {speaking && (
 <button className="btn btn-ghost" onClick={stopSpeaking} title="Stop the voice">
 <VolumeX size={16} /> Stop voice
 </button>
 )}
 <button className="btn btn-ghost" onClick={() => setLive(false)} title="Pause live mode">
 <Square size={14} fill="currentColor" /> Pause live
 </button>
 </div>
 </div>

 <div className="card chat-card">
 <div className="chat-scroll">
 {!msgs.length && (
 <div className="chat-empty">
 <div className="orb-mini orb-logo">
 <AILogo size={52} />
 </div>
 <h3>Live mode is on. I am listening.</h3>
 <p>Speak now, or tap a suggestion below.</p>
 <div className="chips center">
 {SUGGESTIONS.map((s) => (
 <button key={s} className="chip" onClick={() => send(s)}>
 {s}
 </button>
 ))}
 </div>
 </div>
 )}

 {msgs.map(
 (m) =>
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

 {error && (
 <p className="live-error" role="alert">
 {error}
 {supported && (
 <button className="btn btn-ghost" onClick={() => { setError(null); recRef.current?.start(); }}>
 <Mic size={14} /> Try again
 </button>
 )}
 </p>
 )}

 <form className="composer" onSubmit={submit}>
 <button type="button" className={`icon-btn ${listening ? 'is-rec' : ''}`} onClick={toggleVoice} title={listening ? 'Listening — tap to stop' : 'Start listening'} aria-label="Toggle microphone">
 {listening ? <MicOff size={18} /> : <Mic size={18} />}
 </button>
 <textarea
 rows={1}
 value={draft}
 onChange={(e) => setDraft(e.target.value)}
 onKeyDown={(e) => {
 if (e.key === 'Enter' && !e.shiftKey) {
 e.preventDefault();
 submit(e);
 }
 }}
 placeholder="Type a message…"
 aria-label="Message"
 />
 <button type="submit" className="icon-btn" disabled={!draft.trim() || isBusy} aria-label="Send">
 <Send size={18} />
 </button>
 </form>
 </div>
 </div>
 );
}
