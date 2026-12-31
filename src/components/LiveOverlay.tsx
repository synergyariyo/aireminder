import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Mic, MicOff, GripHorizontal, Send, Square, VolumeX, Minus } from 'lucide-react';
import { useStore } from '../store';
import { AILogo } from './Logo';
import { RichText } from './RichText';
import { createRecognizer, isAiVoiceActive, isEchoOfAiSpeech, isSpeaking, onSpeakingChange, stopSpeaking, type Recognizer } from '../lib/speech';
import { autoCorrectText } from '../lib/autocorrect';
import { startLiveBackground, stopLiveBackground } from '../lib/native';

const PANEL_W = 380;
const PANEL_H = 560;

/**
 * Live mode is a floating panel with the same layout as Chat.
 * The user can drag it anywhere on screen and keep browsing other pages.
 * A silent keep-alive tone plus Media Session make the tab behave like a
 * background audio service, so live mode keeps running when the user
 * switches to another app.
 */
export function LiveOverlay({ onMinimize }: { onMinimize?: () => void }) {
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
 const panelRef = useRef<HTMLDivElement | null>(null);

 // Panel position in memory. Not stored anywhere, so it resets on reload.
 const [pos, setPos] = useState(() => ({
 x: Math.max(8, window.innerWidth - PANEL_W - 16),
 y: Math.max(8, window.innerHeight - PANEL_H - 88),
 }));
 const drag = useRef<{ dx: number; dy: number; id: number } | null>(null);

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
 if (v) {
 setError(null);
 // In the Android app, keep the microphone running in the background.
 startLiveBackground();
 }
 },
 onError: (err) => {
 setError(
 err === 'not-allowed' || err === 'service-not-allowed'
 ? 'The microphone is blocked. Tap the mic button to try again.'
 : err === 'not-supported'
 ? 'Voice input is not supported on this phone. Type your message instead.'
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
 stopLiveBackground();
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

 // Background audio service: play a silent looping tone and register a Media Session.
 // This tells the phone and desktop that this tab plays audio, so the system
 // keeps the tab alive when the user switches to another app. The microphone
 // still needs the mic permission the browser gives; the voice keeps playing.
 useEffect(() => {
 let ctx: AudioContext | null = null;
 let osc: OscillatorNode | null = null;
 try {
 ctx = new AudioContext();
 osc = ctx.createOscillator();
 const gain = ctx.createGain();
 gain.gain.value = 0.0001; // silent
 osc.connect(gain);
 gain.connect(ctx.destination);
 osc.start();
 void ctx.resume().catch(() => undefined);
 } catch {
 ctx = null;
 }
 if ('mediaSession' in navigator) {
 try {
 navigator.mediaSession.metadata = new MediaMetadata({
 title: 'Live mode',
 artist: 'AI Reminder',
 });
 navigator.mediaSession.playbackState = 'playing';
 } catch {
 /* Media Session is optional. */
 }
 }
 const wake = () => {
 if (document.visibilityState !== 'visible') return;
 void ctx?.resume().catch(() => undefined);
 setError(null);
 recRef.current?.start();
 };
 document.addEventListener('visibilitychange', wake);
 window.addEventListener('focus', wake);
 return () => {
 document.removeEventListener('visibilitychange', wake);
 window.removeEventListener('focus', wake);
 try {
 osc?.stop();
 } catch {
 /* already stopped */
 }
 void ctx?.close().catch(() => undefined);
 if ('mediaSession' in navigator) {
 try {
 navigator.mediaSession.playbackState = 'none';
 navigator.mediaSession.metadata = null;
 } catch {
 /* optional */
 }
 }
 };
 }, []);

 useEffect(() => {
 endRef.current?.scrollIntoView({ block: 'end' });
 }, [msgs, isBusy]);

 // Drag the panel by its head. Pointer capture keeps the drag smooth.
 const onDragStart = (e: ReactPointerEvent<HTMLElement>) => {
 const el = panelRef.current;
 if (!el) return;
 const rect = el.getBoundingClientRect();
 drag.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top, id: e.pointerId };
 el.setPointerCapture(e.pointerId);
 };
 const onDragMove = (e: ReactPointerEvent<HTMLElement>) => {
 const d = drag.current;
 if (!d || d.id !== e.pointerId) return;
 const x = Math.min(Math.max(4, e.clientX - d.dx), window.innerWidth - 60);
 const y = Math.min(Math.max(4, e.clientY - d.dy), window.innerHeight - 48);
 setPos({ x, y });
 };
 const onDragEnd = (e: ReactPointerEvent<HTMLElement>) => {
 if (drag.current?.id === e.pointerId) drag.current = null;
 };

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
 <div
 ref={panelRef}
 className="live-dock"
 style={{ left: pos.x, top: pos.y, width: 'min(380px, calc(100vw - 16px))', height: 'min(560px, calc(100vh - 96px))' }}
 >
 <div
 className="live-dock-head"
 onPointerDown={onDragStart}
 onPointerMove={onDragMove}
 onPointerUp={onDragEnd}
 onPointerCancel={onDragEnd}
 >
 <GripHorizontal size={18} className="live-dock-grip" aria-hidden />
 <p className="live-dock-eyebrow">Live mode</p>
 <span className={`status-pill ${listening ? 'is-online' : ''}`}>
 <span className="dot" />
 {status}
 </span>
 <button className="live-logo-btn" onClick={toggleVoice} title={speaking ? 'Tap to stop the voice' : 'Tap to listen'} aria-label={speaking ? 'Stop the voice' : 'Listen'}>
 <AILogo size={26} />
 </button>
 {speaking && (
 <button className="icon-btn" onClick={stopSpeaking} title="Stop the voice" aria-label="Stop the voice">
 <VolumeX size={16} />
 </button>
 )}
 <button className="icon-btn" onClick={() => onMinimize?.()} title="Minimize" aria-label="Minimize live mode">
 <Minus size={14} />
 </button>
 <button className="icon-btn" onClick={() => setLive(false)} title="Pause live mode" aria-label="Pause live mode">
 <Square size={14} fill="currentColor" />
 </button>
 </div>

 <div className="chat-scroll live-dock-scroll">
 {!msgs.length && (
 <div className="chat-empty">
 <div className="orb-mini orb-logo">
 <AILogo size={44} />
 </div>
 <h3>Live mode is on. I am listening.</h3>
 <p>Speak now, or tap a suggestion below.</p>
 <div className="chips center">
 {['What are my goals?', 'Start my day', 'How am I doing?'].map((s) => (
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
 <AILogo size={26} />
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
 <AILogo size={26} />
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
 );
}