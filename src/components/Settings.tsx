import { useEffect, useRef, useState } from 'react';
import { Bell, Camera, ChevronLeft, Download, KeyRound, LogOut, Monitor, Moon, RotateCcw, Sun, Trash2, Upload, User, Volume2, WifiOff } from 'lucide-react';
import { useStore } from '../store';
import { saveCloudSettings } from '../lib/cloud';
import { getVoices, sortedVoices, speak } from '../lib/speech';
import { notifyPermission, requestNotifyPermission, showNotification, type NotifyPermission } from '../lib/notify';
import { dayKey } from '../lib/date';

const MAX_AVATAR_CHARS = 120000;

/** Shrink the chosen picture to a small square JPEG so Cloudflare storage stays small. */
async function resizeAvatar(file: File): Promise<string> {
 if (!file.type.startsWith('image/')) throw new Error('Pick an image file.');
 const url = URL.createObjectURL(file);
 try {
 const img = await new Promise<HTMLImageElement>((resolve, reject) => {
 const el = new Image();
 el.onload = () => resolve(el);
 el.onerror = () => reject(new Error('That image could not be opened.'));
 el.src = url;
 });
 const size = 256;
 const canvas = document.createElement('canvas');
 canvas.width = size;
 canvas.height = size;
 const ctx = canvas.getContext('2d');
 if (!ctx) throw new Error('Your browser could not resize the image.');
 const w = img.naturalWidth || size;
 const h = img.naturalHeight || size;
 const side = Math.min(w, h);
 ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
 const out = canvas.toDataURL('image/jpeg', 0.82);
 if (out.length > MAX_AVATAR_CHARS) throw new Error('That picture is too big. Pick a smaller one.');
 return out;
 } finally {
 URL.revokeObjectURL(url);
 }
}

const TIMEZONES: { value: string; label: string }[] = [
 { value: 'Africa/Lagos', label: 'Africa/Lagos (Nigeria, WAT)' },
 { value: 'Africa/Accra', label: 'Africa/Accra (Ghana, GMT)' },
 { value: 'Africa/Nairobi', label: 'Africa/Nairobi (Kenya, EAT)' },
 { value: 'Africa/Johannesburg', label: 'Africa/Johannesburg (South Africa, SAST)' },
 { value: 'Africa/Cairo', label: 'Africa/Cairo (Egypt, EET)' },
 { value: 'Africa/Casablanca', label: 'Africa/Casablanca (Morocco, WEST)' },
 { value: 'Africa/Khartoum', label: 'Africa/Khartoum (Sudan, CAT)' },
 { value: 'Africa/Addis_Ababa', label: 'Africa/Addis Ababa (Ethiopia, EAT)' },
 { value: 'Europe/London', label: 'Europe/London (UK, GMT/BST)' },
 { value: 'America/New_York', label: 'America/New_York (US East)' },
];

export function SettingsPage({ onBack }: { onBack: () => void }) {
 const { state, user, updateSettings, importData, resetAll, notify, signOut } = useStore();
 const s = state.settings;

 const [name, setName] = useState(s.name);
 const [ownKeyOpen, setOwnKeyOpen] = useState(false);
 const [ownBase, setOwnBase] = useState(s.apiBaseUrl);
 const [ownKeyInput, setOwnKeyInput] = useState('');
 const [savingKey, setSavingKey] = useState(false);
 const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(getVoices());
 const [perm, setPerm] = useState<NotifyPermission>(notifyPermission());
 const importRef = useRef<HTMLInputElement | null>(null);
 const avatarRef = useRef<HTMLInputElement | null>(null);
 const [savingAvatar, setSavingAvatar] = useState(false);

 useEffect(() => {
 const load = () => setVoices(getVoices());
 load();
 const synth = window.speechSynthesis;
 synth?.addEventListener?.('voiceschanged', load);
 return () => synth?.removeEventListener?.('voiceschanged', load);
 }, []);

 const saveProfile = () => {
 updateSettings({ name: name.trim() });
 void saveCloudSettings({ name: name.trim() }).catch(() => undefined);
 notify('Profile saved.');
 };

 const onAvatarFile = async (file: File) => {
 setSavingAvatar(true);
 try {
 const avatar = await resizeAvatar(file);
 await saveCloudSettings({ avatar });
 updateSettings({ avatar });
 notify('Profile picture saved.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The picture could not be saved.');
 }
 setSavingAvatar(false);
 };

 const removeAvatar = async () => {
 setSavingAvatar(true);
 try {
 await saveCloudSettings({ avatar: '' });
 updateSettings({ avatar: '' });
 notify('Profile picture removed.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The picture could not be removed.');
 }
 setSavingAvatar(false);
 };

 const chooseModel = (model: 'reminder-1.0' | 'reminder-pro') => {
 if (model === 'reminder-pro' && s.plan !== 'pro') {
 notify('Reminder Pro is part of the Pro plan. Ask the admin to upgrade you.');
 return;
 }
 updateSettings({ model });
 void saveCloudSettings({ model }).catch(() => undefined);
 notify(model === 'reminder-pro' ? 'Reminder Pro is on.' : 'Reminder 1.0 is on. It is fast and free.');
 };

 /** Theme choice. Saved in Cloudflare with the other settings, never in the browser. */
 const chooseTheme = (theme: 'light' | 'dark' | 'system') => {
 updateSettings({ theme });
 void saveCloudSettings({ theme }).catch(() => undefined);
 notify(theme === 'system' ? 'Theme follows your phone or computer.' : `${theme === 'dark' ? 'Dark' : 'Light'} mode is on.`);
 };

 /** Connect your own API key. It is stored in Cloudflare only, never in this browser. */
 const saveOwnKey = async () => {
 const base = ownBase.trim();
 const key = ownKeyInput.trim();
 if (!base || !key) {
 notify('Add both the API base URL and the key.');
 return;
 }
 setSavingKey(true);
 try {
 const saved = await saveCloudSettings({ apiBaseUrl: base, apiKey: key });
 updateSettings({ ...s, apiBaseUrl: saved.apiBaseUrl, apiKey: '', hasKey: saved.hasKey, ownKey: true });
 setOwnKeyInput('');
 setOwnKeyOpen(false);
 notify('Your own API key is connected. It powers your AI.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The key could not be saved.');
 }
 setSavingKey(false);
 };

 const removeOwnKey = async () => {
 if (!window.confirm('Stop using your own key? Your AI will run on the shared service again.')) return;
 try {
 await saveCloudSettings({ apiBaseUrl: '', apiKey: '' });
 updateSettings({ ...s, apiBaseUrl: '', apiKey: '', hasKey: false, ownKey: false });
 notify('Own key removed. The shared AI service is on.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'Could not remove the key.');
 }
 };

 const enableNotify = async () => {
 const p = await requestNotifyPermission();
 setPerm(p);
 if (p === 'granted') {
 notify('Notifications are on.');
 showNotification('AI Reminder', 'Notifications are on. I will send your briefing at your set time.');
 } else if (p === 'denied') {
 notify('Notifications are blocked. Allow them in your browser settings.');
 }
 };

 const exportData = () => {
 const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
 const url = URL.createObjectURL(blob);
 const a = document.createElement('a');
 a.href = url;
 a.download = `ai-reminder-backup-${dayKey()}.json`;
 a.click();
 URL.revokeObjectURL(url);
 notify('Backup file downloaded.');
 };

 const onImportFile = async (file: File) => {
 const text = await file.text();
 notify(importData(text) ? 'Data imported.' : 'That file is not a valid AI Reminder backup.');
 };

 const doReset = () => {
 if (!window.confirm('Delete all your goals, check-ins, documents and chats from Cloudflare?')) return;
 resetAll();
 setName('');
 notify('Your data was reset.');
 };

 return (
 <div className="page settings-page">
 <div className="page-head">
 <div>
 <p className="eyebrow">Preferences</p>
 <h1>Settings</h1>
 <p className="sub">Choose your model, voice, and reminder time.</p>
 </div>
 <button className="btn btn-ghost" onClick={onBack}>
 <ChevronLeft size={16} /> Back
 </button>
 </div>

 {user && (
 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <User size={18} />
 </span>
 <div>
 <h3>Account</h3>
 <p className="muted">
 {user.email} · {user.role === 'admin' ? 'Admin' : s.plan === 'pro' ? 'Reminder Pro' : 'Free plan'}
 </p>
 </div>
 <button className="btn btn-ghost" onClick={() => void signOut()}>
 <LogOut size={15} /> Sign out
 </button>
 </div>
 <div className="set-row avatar-row">
 <span className="avatar-preview">
 {s.avatar ? (
 <img src={s.avatar} alt="Your profile picture" />
 ) : (
 <span>{(name.trim()[0] || user.email[0] || 'R').toUpperCase()}</span>
 )}
 </span>
 <div>
 <strong>Profile picture</strong>
 <p className="fine">Shown on your sidebar. Saved in Cloudflare for your account on every device.</p>
 </div>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={() => avatarRef.current?.click()} disabled={savingAvatar}>
 <Camera size={15} /> {savingAvatar ? 'Saving…' : s.avatar ? 'Change picture' : 'Add picture'}
 </button>
 {s.avatar && (
 <button className="btn btn-ghost" onClick={() => void removeAvatar()} disabled={savingAvatar}>
 <Trash2 size={15} /> Remove
 </button>
 )}
 <input
 ref={avatarRef}
 type="file"
 accept="image/*"
 hidden
 onChange={(e) => {
 const f = e.target.files?.[0];
 if (f) void onAvatarFile(f);
 e.target.value = '';
 }}
 />
 </div>
 </div>

 <div className="set-row">
 <label className="field grow">
 <span>Your name</span>
 <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name" maxLength={40} />
 </label>
 <button className="btn btn-primary" onClick={saveProfile}>
 Save
 </button>
 </div>
 </section>
 )}

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <KeyRound size={18} />
 </span>
 <div>
 <h3>Your AI model</h3>
 <p className="muted">Pick the model that powers your reminders and chat.</p>
 </div>
 </div>

 <div className="model-cards">
 <button type="button" className={`model-card ${s.model === 'reminder-pro' ? '' : 'is-active'}`} onClick={() => chooseModel('reminder-1.0')}>
 <strong>Reminder 1.0</strong>
 <span>Fast, light, free. Great for daily reminders and check-ins.</span>
 {!s.model.startsWith('reminder-pro') && <em className="fine">Current</em>}
 </button>
 <button type="button" className={`model-card ${s.model === 'reminder-pro' ? 'is-active' : ''}`} onClick={() => chooseModel('reminder-pro')}>
 <strong>Reminder Pro</strong>
 <span>Deeper thinking and richer plans. Part of the Pro plan.</span>
 {s.model === 'reminder-pro' && <em className="fine">Current</em>}
 </button>
 </div>

 <div className="own-key">
 {!ownKeyOpen ? (
 <div className="set-actions">
 {s.ownKey ? (
 <>
 <span className="status-pill is-online">
 <span className="dot" />
 Own API key connected
 </span>
 <button className="btn btn-ghost" onClick={() => void removeOwnKey()}>Remove own key</button>
 </>
 ) : (
 <button className="btn btn-ghost" onClick={() => setOwnKeyOpen(true)}>
 Connect your own API key
 </button>
 )}
 <em className="fine">No key? No problem. The shared AI service already powers you.</em>
 </div>
 ) : (
 <div className="set-grid">
 <label className="field span-2">
 <span>API base URL</span>
 <input value={ownBase} onChange={(e) => setOwnBase(e.target.value)} placeholder="https://your-api.example/v1" spellCheck={false} />
 </label>
 <label className="field span-2">
 <span>API key</span>
 <input type="password" value={ownKeyInput} onChange={(e) => setOwnKeyInput(e.target.value)} placeholder="Paste your API key" autoComplete="off" spellCheck={false} />
 <em className="fine">Stored in Cloudflare only. Never in this browser. Leave the key empty later to keep it.</em>
 </label>
 <div className="set-actions span-2">
 <button className="btn btn-primary" onClick={() => void saveOwnKey()} disabled={savingKey}>
 {savingKey ? 'Saving…' : 'Save own key'}
 </button>
 <button className="btn btn-ghost" onClick={() => setOwnKeyOpen(false)}>Cancel</button>
 </div>
 </div>
 )}
 </div>
 </section>

   <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <WifiOff size={18} />
 </span>
 <div>
 <h3>Offline mode</h3>
 <p className="muted">Use Reminder without internet. Reminders, reports and simple chat still work on this device.</p>
 </div>
 </div>
 <div className="set-row">
 <label className="field grow">
 <span>Work offline (no internet needed)</span>
 </label>
 <button
 className={`switch ${s.offlineMode ? 'on' : ''}`}
 role="switch"
 aria-checked={s.offlineMode}
 aria-label="Offline mode"
 onClick={() => {
 const next = !s.offlineMode;
 updateSettings({ offlineMode: next });
 notify(next ? 'Offline mode is on. Reminder works without internet now.' : 'Offline mode is off. Reminder uses the full AI again.');
 }}
 >
 <span />
 </button>
 </div>
 <p className="fine">
 Your goals and settings still save to Cloudflare. If the internet drops while Offline mode is off, Reminder switches to offline help by itself and syncs when the internet returns.
 </p>
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Moon size={18} />
 </span>
 <div>
 <h3>Appearance</h3>
 <p className="muted">Light mode, dark mode, or follow your phone. Saved in Cloudflare.</p>
 </div>
 </div>
 <div className="seg" role="group" aria-label="Theme">
 <button type="button" className={s.theme === 'light' ? 'active' : ''} onClick={() => chooseTheme('light')}>
 <Sun size={15} /> Light
 </button>
 <button type="button" className={s.theme === 'dark' ? 'active' : ''} onClick={() => chooseTheme('dark')}>
 <Moon size={15} /> Dark
 </button>
 <button type="button" className={s.theme === 'system' ? 'active' : ''} onClick={() => chooseTheme('system')}>
 <Monitor size={15} /> Auto
 </button>
 </div>
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Volume2 size={18} />
 </span>
 <div>
 <h3>Voice</h3>
 <p className="muted">Reminders are read aloud here and in Live mode. The automatic voice picks a natural voice when your device has one.</p>
 </div>
 </div>

 <div className="set-row">
 <label className="field grow">
 <span>Voice</span>
 <select value={s.voiceURI} onChange={(e) => updateSettings({ voiceURI: e.target.value })}>
 <option value="">Automatic (professional voice)</option>
 {sortedVoices(voices).map((v) => (
 <option key={v.voiceURI} value={v.voiceURI}>
 {v.name} ({v.lang})
 </option>
 ))}
 </select>
 </label>
 <button
 className="btn btn-ghost"
 onClick={() => speak('Hello! I am Reminder. I will keep you on track with your goals.', { voiceURI: s.voiceURI })}
 >
 Test voice
 </button>
 </div>

 <div className="set-row">
 <label className="field grow">
 <span>Speak replies and reminders aloud</span>
 </label>
 <button
 className={`switch ${s.speakReplies ? 'on' : ''}`}
 role="switch"
 aria-checked={s.speakReplies}
 aria-label="Speak replies"
 onClick={() => updateSettings({ speakReplies: !s.speakReplies })}
 >
 <span />
 </button>
 </div>
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Bell size={18} />
 </span>
 <div>
 <h3>Daily reminder</h3>
 <p className="muted">The agent sends your morning briefing at this time and asks what you want to do today.</p>
 </div>
 </div>

 <div className="set-row">
 <label className="field grow">
 <span>Briefing time</span>
 <input type="time" value={s.briefingTime} onChange={(e) => updateSettings({ briefingTime: e.target.value || '07:00' })} />
 </label>
 <label className="field grow">
 <span>Your time zone</span>
 <select value={s.timezone} onChange={(e) => updateSettings({ timezone: e.target.value })}>
 <option value="">Automatic (this device)</option>
 {TIMEZONES.map((tz) => (
 <option key={tz.value} value={tz.value}>
 {tz.label}
 </option>
 ))}
 </select>
 </label>
 <button className="btn btn-ghost" onClick={() => void enableNotify()} disabled={perm === 'granted' || perm === 'unsupported'}>
 {perm === 'granted' ? 'Notifications are on' : perm === 'unsupported' ? 'Not supported here' : 'Enable notifications'}
 </button>
 </div>
 <p className="fine">
 Reminders work while AI Reminder is open in a tab or installed as an app. On a phone, use “Add to Home Screen” so it behaves like an app.
 </p>
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Download size={18} />
 </span>
 <div>
 <h3>Your data</h3>
 <p className="muted">Everything is saved in Cloudflare under your account. You can still make a backup file.</p>
 </div>
 </div>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={exportData}>
 <Download size={16} /> Export backup
 </button>
 <button className="btn btn-ghost" onClick={() => importRef.current?.click()}>
 <Upload size={16} /> Import backup
 </button>
 <button className="btn btn-danger-ghost" onClick={doReset}>
 <RotateCcw size={16} /> Reset all data
 </button>
 <input
 ref={importRef}
 type="file"
 accept="application/json,.json"
 hidden
 onChange={(e) => {
 const f = e.target.files?.[0];
 if (f) void onImportFile(f);
 e.target.value = '';
 }}
 />
 </div>
 </section>
 </div>
 );
}