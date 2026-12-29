import { useEffect, useRef, useState } from 'react';
import { Bell, Camera, ChevronLeft, Cloud, Download, Image as ImageIcon, KeyRound, Lock, LogOut, Monitor, Moon, Palette, RotateCcw, Sun, Trash2, Upload, User, Users, Volume2, WifiOff } from 'lucide-react';
import { useStore } from '../store';
import { changePassword, loadSharing, makeBackupCodes, redeemPromo, saveCloudSettings, setRecovery, sharingAction, type ShareCode, type SharedBoard } from '../lib/cloud';
import { PRO_UPGRADE_HINT } from '../lib/plan';
import { THEME_PRESETS } from '../lib/themes';
import { RANKS, THEME_RANKS, rewardStats } from '../lib/rewards';
import { getVoices, sortedVoices, speak } from '../lib/speech';
import { notifyPermission, requestNotifyPermission, savePushSubscription, showNotification, type NotifyPermission } from '../lib/notify';
import { dayKey } from '../lib/date';

const MAX_AVATAR_CHARS = 120000;
const MAX_BG_CHARS = 240000;

/** Shrink a chosen background picture so it looks good and stays small in Cloudflare storage. */
async function resizeBackground(file: File): Promise<string> {
 if (!file.type.startsWith('image/')) throw new Error('Pick an image file.');
 const url = URL.createObjectURL(file);
 try {
 const img = await new Promise<HTMLImageElement>((resolve, reject) => {
 const el = new Image();
 el.onload = () => resolve(el);
 el.onerror = () => reject(new Error('That image could not be opened.'));
 el.src = url;
 });
 let maxSide = 1440;
 let quality = 0.72;
 for (let attempt = 0; attempt < 7; attempt++) {
 const side = Math.max(img.naturalWidth || maxSide, img.naturalHeight || maxSide);
 const scale = Math.min(1, maxSide / side);
 const w = Math.max(1, Math.round((img.naturalWidth || maxSide) * scale));
 const h = Math.max(1, Math.round((img.naturalHeight || maxSide) * scale));
 const canvas = document.createElement('canvas');
 canvas.width = w;
 canvas.height = h;
 const ctx = canvas.getContext('2d');
 if (!ctx) throw new Error('Your browser could not resize the image.');
 ctx.drawImage(img, 0, 0, w, h);
 const out = canvas.toDataURL('image/jpeg', quality);
 if (out.length <= MAX_BG_CHARS) return out;
 if (quality > 0.5) quality -= 0.08;
 else maxSide = Math.round(maxSide * 0.8);
 }
 throw new Error('That picture is too big. Pick a smaller one.');
 } finally {
 URL.revokeObjectURL(url);
 }
}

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
 const { state, user, isPro, updateSettings, importData, resetAll, restoreBackup, notify, signOut, refreshUser } = useStore();
 const s = state.settings;
 const rewardInfo = rewardStats(state.checkins, state.rewards, new Date());
 const themeLock = (id: string): string => {
 const need = THEME_RANKS[id];
 if (need === undefined || rewardInfo.rankIndex >= need) return '';
 return RANKS[need]?.name || 'a higher rank';
 };

 const [name, setName] = useState(s.name);
 const [ownKeyOpen, setOwnKeyOpen] = useState(false);
 const [allThemes, setAllThemes] = useState(false);
 const [ownBase, setOwnBase] = useState(s.apiBaseUrl);
 const [ownKeyInput, setOwnKeyInput] = useState('');
 const [savingKey, setSavingKey] = useState(false);
 const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(getVoices());
 const [perm, setPerm] = useState<NotifyPermission>(notifyPermission());
 const importRef = useRef<HTMLInputElement | null>(null);
 const avatarRef = useRef<HTMLInputElement | null>(null);
 const [savingAvatar, setSavingAvatar] = useState(false);
 const appBgRef = useRef<HTMLInputElement | null>(null);
 const chatBgRef = useRef<HTMLInputElement | null>(null);
 const [savingBg, setSavingBg] = useState<'' | 'app' | 'chat'>('');
 const [currentPw, setCurrentPw] = useState('');
 const [newPw, setNewPw] = useState('');
 const [confirmPw, setConfirmPw] = useState('');
 const [savingPw, setSavingPw] = useState(false);
 const [recQ, setRecQ] = useState('');
 const [recA, setRecA] = useState('');
 const [savingRec, setSavingRec] = useState(false);
 const [backupCodes, setBackupCodes] = useState<string[]>([]);
 const [makingCodes, setMakingCodes] = useState(false);
 const [mine, setMine] = useState<ShareCode[]>([]);
 const [joined, setJoined] = useState<SharedBoard[]>([]);
 const [joinCode, setJoinCode] = useState('');
 const [newShare, setNewShare] = useState('');
 const [shareBusy, setShareBusy] = useState(false);
 const [restoring, setRestoring] = useState(false);
 const [promoCode, setPromoCode] = useState('');
 const [redeeming, setRedeeming] = useState(false);

 useEffect(() => {
 const load = () => setVoices(getVoices());
 load();
 const synth = window.speechSynthesis;
 synth?.addEventListener?.('voiceschanged', load);
 return () => synth?.removeEventListener?.('voiceschanged', load);
 }, []);

 // Load family sharing codes and shared boards.
 const refreshSharing = async () => {
 try {
 const d = await loadSharing();
 setMine(d.mine);
 setJoined(d.joined);
 } catch {
 /* keep the list as it is */
 }
 };

 useEffect(() => {
 void refreshSharing();
 }, []);

 const createShare = async () => {
 setShareBusy(true);
 try {
 const res = await sharingAction({ action: 'create' });
 if (res?.code) {
 setNewShare(String(res.code));
 notify('Invite code made. Send it to your family member or teammate.');
 await refreshSharing();
 }
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The code could not be made.');
 }
 setShareBusy(false);
 };

 const joinShare = async () => {
 const code = joinCode.trim();
 if (!code) return;
 setShareBusy(true);
 try {
 await sharingAction({ action: 'join', code });
 setJoinCode('');
 notify('Joined. Their goals now show on your Goals page.');
 await refreshSharing();
 } catch (e) {
 notify(e instanceof Error ? e.message : 'That code could not be used.');
 }
 setShareBusy(false);
 };

 const leaveShare = async (code: string) => {
 setShareBusy(true);
 try {
 await sharingAction({ action: 'leave', code });
 notify('You left that shared board.');
 await refreshSharing();
 } catch (e) {
 notify(e instanceof Error ? e.message : 'Could not leave. Try again.');
 }
 setShareBusy(false);
 };

 const revokeShare = async (code: string) => {
 if (!window.confirm('Revoke this invite code? People who joined with it stop seeing your goals.')) return;
 setShareBusy(true);
 try {
 await sharingAction({ action: 'revoke', code });
 if (newShare === code) setNewShare('');
 notify('Invite code revoked.');
 await refreshSharing();
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The code could not be revoked.');
 }
 setShareBusy(false);
 };

 // Family admin: change what one member may do (view, create, complete shared goals).
 const setMemberPerm = async (code: string, member: string, key: 'view' | 'create' | 'complete', value: boolean) => {
 setShareBusy(true);
 try {
 await sharingAction({ action: 'member', code, member, perms: { [key]: value } });
 await refreshSharing();
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The permission could not be changed.');
 }
 setShareBusy(false);
 };

 const removeMember = async (code: string, member: string) => {
 if (!window.confirm(`Remove ${member} from this code? They stop seeing your goals.`)) return;
 setShareBusy(true);
 try {
 await sharingAction({ action: 'member', code, member, perms: {}, 'remove-member': true });
 await refreshSharing();
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The member could not be removed.');
 }
 setShareBusy(false);
 };

 const doRestore = async () => {
 if (!window.confirm('Put back the last backup copy? Your current goals, check-ins, documents and chat will be replaced by that copy.')) return;
 setRestoring(true);
 try {
 const ok = await restoreBackup();
 notify(ok ? 'Backup restored.' : 'There is no backup to restore yet.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The backup could not be restored.');
 }
 setRestoring(false);
 };

 // Redeem a single-use promo code. The account upgrades to Pro at once.
 const doRedeem = async () => {
 const code = promoCode.trim().toUpperCase();
 if (!code) {
 notify('Type the promo code first.');
 return;
 }
 setRedeeming(true);
 try {
 const updated = await redeemPromo(code);
 setPromoCode('');
 // The response has the fresh account. Show the upgrade at once, no reload needed.
 if (updated) refreshUser(updated);
 notify('Code accepted. Your account is now Premium (Pro).');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'That promo code could not be used.');
 } finally {
 setRedeeming(false);
 }
 };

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

 const savePassword = async () => {
 if (!currentPw) {
 notify('Type your current password first.');
 return;
 }
 if (newPw.length < 8) {
 notify('The new password must be at least 8 characters.');
 return;
 }
 if (newPw !== confirmPw) {
 notify('The two new passwords do not match.');
 return;
 }
 setSavingPw(true);
 try {
 await changePassword(currentPw, newPw);
 setCurrentPw('');
 setNewPw('');
 setConfirmPw('');
 notify('Password changed. Other devices are signed out.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The password could not be changed.');
 }
 setSavingPw(false);
 };

 const saveRecovery = async () => {
 if (recQ.trim().length < 3 || !recA.trim()) {
 notify('Add a short question and answer.');
 return;
 }
 setSavingRec(true);
 try {
 await setRecovery(recQ.trim(), recA.trim());
 setRecA('');
 notify('Recovery question saved. You can use it to reset your password on any device.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The question could not be saved.');
 }
 setSavingRec(false);
 };

 const createCodes = async () => {
 setMakingCodes(true);
 try {
 const codes = await makeBackupCodes();
 setBackupCodes(codes);
 notify('New backup codes made. Save them now. Old codes stop working.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The codes could not be made.');
 }
 setMakingCodes(false);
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

 /** Built-in background scene. Pure CSS, so it uses no storage and works offline. */
 const choosePreset = (id: string) => {
 const lock = themeLock(id);
 if (lock) {
 notify(`This theme unlocks when you reach the ${lock} rank. Keep going!`);
 return;
 }
 updateSettings({ themePreset: id });
 void saveCloudSettings({ themePreset: id }).catch(() => undefined);
 };

 const onBgFile = async (kind: 'app' | 'chat', file: File) => {
 setSavingBg(kind);
 try {
 const image = await resizeBackground(file);
 const patch = kind === 'app' ? { appBg: image } : { chatBg: image };
 await saveCloudSettings(patch);
 updateSettings(patch);
 notify(kind === 'app' ? 'App background saved.' : 'Chat background saved.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The picture could not be saved.');
 }
 setSavingBg('');
 };

 const removeBg = async (kind: 'app' | 'chat') => {
 setSavingBg(kind);
 try {
 const patch = kind === 'app' ? { appBg: '' } : { chatBg: '' };
 await saveCloudSettings(patch);
 updateSettings(patch);
 notify(kind === 'app' ? 'App background removed.' : 'Chat background removed.');
 } catch (e) {
 notify(e instanceof Error ? e.message : 'The picture could not be removed.');
 }
 setSavingBg('');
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
 updateSettings({ ...s, apiBaseUrl: saved.apiBaseUrl, apiKey: '', hasKey: saved.hasKey, ownKey: true, sharedKey: !!saved.sharedKey });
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
 // Save this device for push, so reminders arrive even when the app is closed.
 const saved = await savePushSubscription();
 notify(saved ? 'Notifications are on. Reminders will come even when the app is closed.' : 'Notifications are on.');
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

 {!isPro && (
 <div className="set-row">
 <label className="field grow">
 <span>Promo code</span>
 <input
 value={promoCode}
 onChange={(e) => setPromoCode(e.target.value)}
 placeholder="PROMO-XXXXXX"
 maxLength={64}
 spellCheck={false}
 autoCapitalize="characters"
 disabled={redeeming}
 />
 <em className="fine">One-time code. It upgrades this account to Premium and stops working after one use.</em>
 </label>
 <button className="btn btn-primary" onClick={() => void doRedeem()} disabled={redeeming || !promoCode.trim()}>
 {redeeming ? 'Checking…' : 'Upgrade to Premium'}
 </button>
 </div>
 )}
 </section>
 )}

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Users size={18} />
 </span>
 <div>
 <h3>Family &amp; team sharing</h3>
 <p className="muted">Share your goals with family or teammates. They see your goals and progress, read only.</p>
 </div>
 <span className={`status-pill ${isPro ? 'is-online' : ''}`}>
 <span className="dot" />
 {isPro ? 'Pro plan' : 'Pro feature'}
 </span>
 </div>

 {isPro ? (
 <div className="set-row">
 <div>
 <strong>Invite someone</strong>
 <p className="fine">Make a code and send it to the person. The code works for 30 days.</p>
 </div>
 <div className="set-actions">
 <button className="btn btn-primary" onClick={() => void createShare()} disabled={shareBusy}>
 {shareBusy ? 'Working…' : 'Create invite code'}
 </button>
 </div>
 </div>
 ) : (
 <p className="fine">
 Family and team sharing is part of Reminder Pro. {PRO_UPGRADE_HINT} You can still join someone else&apos;s code below.
 </p>
 )}

 {newShare && (
 <div className="set-row">
 <span className="status-pill is-online">
 <span className="dot" /> Invite code ready
 </span>
 <code className="reset-code share-code">{newShare}</code>
 </div>
 )}

 {mine.length > 0 && (
 <div className="share-list">
 {mine.map((c) => (
 <div key={c.code}>
 <div className="set-row">
 <div>
 <code className="reset-code">{c.code}</code>
 <p className="fine">Works until {new Date(c.expiresAt).toLocaleDateString()}</p>
 </div>
 <button className="btn btn-ghost" onClick={() => void revokeShare(c.code)} disabled={shareBusy}>
 Revoke
 </button>
 </div>
 {c.members.length > 0 && (
 <div className="perm-list">
 <p className="fine" style={{ padding: '0 4px' }}>Who joined, and what they may do:</p>
 {c.members.map((m) => (
 <div key={m.email} className="perm-row">
 <div className="perm-name">
 <strong>{m.name}</strong>
 <span className="fine">{m.email}</span>
 </div>
 <div className="perm-checks">
 {(['view', 'create', 'complete'] as const).map((k) => (
 <label key={k} className="perm-check">
 <input
 type="checkbox"
 checked={m.perms[k]}
 disabled={shareBusy}
 onChange={(e) => {
 void setMemberPerm(c.code, m.email, k, e.target.checked);
 }}
 />
 <span>{k === 'view' ? 'View goals' : k === 'create' ? 'Add goals' : 'Mark done'}</span>
 </label>
 ))}
 </div>
 <button className="btn btn-ghost" onClick={() => void removeMember(c.code, m.email)} disabled={shareBusy}>
 Remove
 </button>
 </div>
 ))}
 </div>
 )}
 </div>
 ))}
 </div>
 )}

 <div className="set-divider" />

 <div className="set-row">
 <label className="field grow">
 <span>Join with a code</span>
 <input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="FAM-XXXXXX" maxLength={12} spellCheck={false} />
 </label>
 <button className="btn btn-soft" onClick={() => void joinShare()} disabled={shareBusy || !joinCode.trim()}>
 Join
 </button>
 </div>

 {joined.length > 0 && (
 <div className="share-list">
 {joined.map((b) => (
 <div key={b.code} className="set-row">
 <div>
 <strong>{b.ownerName}</strong>
 <p className="fine">
 {b.goals.length} goal{b.goals.length === 1 ? '' : 's'} · code {b.code}
 {b.perms.view ? '' : ' · view is off'}
 {b.perms.create ? '' : ' · cannot add goals'}
 {b.perms.complete ? '' : ' · cannot mark done'}
 </p>
 </div>
 <button className="btn btn-ghost" onClick={() => void leaveShare(b.code)} disabled={shareBusy}>
 Leave
 </button>
 </div>
 ))}
 </div>
 )}
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Cloud size={18} />
 </span>
 <div>
 <h3>Priority backup &amp; sync for scriptures</h3>
 <p className="muted">Pro keeps a backup copy in Cloudflare, gives more space for your scriptures and notes, and syncs sooner across devices.</p>
 </div>
 <span className={`status-pill ${isPro ? 'is-online' : ''}`}>
 <span className="dot" />
 {isPro ? 'On' : 'Pro feature'}
 </span>
 </div>
 {isPro ? (
 <div className="set-row">
 <div>
 <strong>Backup copy is kept</strong>
 <p className="fine">Every save keeps the last copy safe. You can put it back at any time. Saves and sync run faster on Pro.</p>
 </div>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={() => void doRestore()} disabled={restoring}>
 <RotateCcw size={15} /> {restoring ? 'Restoring…' : 'Restore last backup'}
 </button>
 </div>
 </div>
 ) : (
 <p className="fine">Priority backups and sync are part of Reminder Pro. {PRO_UPGRADE_HINT}</p>
 )}
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Lock size={18} />
 </span>
 <div>
 <h3>Password</h3>
 <p className="muted">Change your password. Other devices are signed out after the change.</p>
 </div>
 </div>
 <div className="set-grid">
 <label className="field span-2">
 <span>Current password</span>
 <input type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} autoComplete="current-password" />
 </label>
 <label className="field">
 <span>New password</span>
 <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" />
 </label>
 <label className="field">
 <span>Repeat new password</span>
 <input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" />
 </label>
 <div className="set-actions span-2">
 <button className="btn btn-primary" onClick={() => void savePassword()} disabled={savingPw || !currentPw || !newPw}>
 {savingPw ? 'Saving…' : 'Change password'}
 </button>
 <em className="fine">Forgot it? Sign out, then choose “Forgot password?” on the sign-in page.</em>
 </div>
 </div>
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Lock size={18} />
 </span>
 <div>
 <h3>Recovery question & backup codes</h3>
 <p className="muted">Extra ways to get back into your account on any device. Keep your answers secret, like a password.</p>
 </div>
 </div>
 <div className="set-grid">
 <label className="field">
 <span>Recovery question</span>
 <input value={recQ} onChange={(e) => setRecQ(e.target.value)} placeholder="For example: Your first pet's name?" maxLength={120} />
 </label>
 <label className="field">
 <span>Your answer</span>
 <input type="password" value={recA} onChange={(e) => setRecA(e.target.value)} placeholder="Type your answer" autoComplete="off" maxLength={120} />
 </label>
 <div className="set-actions span-2">
 <button className="btn btn-primary" onClick={() => void saveRecovery()} disabled={savingRec || !recQ.trim() || !recA.trim()}>
 {savingRec ? 'Saving…' : 'Save recovery question'}
 </button>
 <em className="fine">On the sign-in page, choose “Forgot password?” and answer it to set a new password. No admin or email needed.</em>
 </div>
 <div className="set-actions span-2">
 <button className="btn btn-ghost" onClick={() => void createCodes()} disabled={makingCodes}>
 {makingCodes ? 'Making…' : 'Make 8 backup codes'}
 </button>
 <em className="fine">On the sign-in page, choose “Use a one-time code instead” and type one code. Each code works one time.</em>
 </div>
 {!!backupCodes.length && (
 <div className="span-2">
 <p className="fine">Save these codes now. They are not stored in this browser and cannot be shown again:</p>
 <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
 {backupCodes.map((c) => (
 <code key={c} className="reset-code" style={{ textAlign: 'center' }}>{c}</code>
 ))}
 </div>
 </div>
 )}
 </div>
 </section>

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

 {s.ownKey ? (
 <div className="set-row" style={{ marginBottom: 10 }}>
 <span className="status-pill is-online">
 <span className="dot" />
 Own API key connected
 </span>
 <p className="fine" style={{ margin: 0 }}>
 Your own key powers your AI. The shared key stays for everyone else.
 </p>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={() => void removeOwnKey()}>Remove own key</button>
 </div>
 </div>
 ) : s.sharedKey ? (
 <div className="set-row" style={{ marginBottom: 10 }}>
 <span className="status-pill is-online">
 <span className="dot" />
 Shared AI key active (••••••••)
 </span>
 <p className="fine" style={{ margin: 0 }}>
 The shared key is set up and powers Reminder for every user. It stays active through all future updates. Your key is not shown here, because you use the shared key.
 </p>
 </div>
 ) : null}

 {!s.ownKey && !s.sharedKey && (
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
 )}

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

 <div className="set-divider" />
 <div className="bg-title">
 <Palette size={15} /> <strong>Background themes</strong>
 </div>
 <p className="fine">Pick a built-in scene. It changes the app and chat background in light and dark mode, and works offline.</p>
 <div className="theme-presets" role="group" aria-label="Background themes">
 {(allThemes ? THEME_PRESETS : THEME_PRESETS.filter((p) => p.id === 'none' || p.id === (s.themePreset || 'none'))).map((p) => (
 <button
 key={p.id}
 type="button"
 className={`theme-preset ${(s.themePreset || 'none') === p.id ? 'is-active' : ''} ${themeLock(p.id) ? 'is-locked' : ''}`}
 onClick={() => choosePreset(p.id)}
 title={themeLock(p.id) ? `Unlocks at the ${themeLock(p.id)} rank` : p.name}
 >
 <span className="theme-swatch" style={{ background: p.swatch }} />
 <span className="theme-name">
 {p.name}
 {themeLock(p.id) ? ` · ${themeLock(p.id)}` : ''}
 </span>
 </button>
 ))}
 </div>
 <div className="set-actions" style={{ marginTop: 8 }}>
 <button type="button" className="btn btn-ghost" onClick={() => setAllThemes((v) => !v)}>
 {allThemes ? 'Show less' : `See all themes (${THEME_PRESETS.length})`}
 </button>
 </div>

 <div className="set-divider" />
 <div className="bg-title">
 <ImageIcon size={15} /> <strong>Your own background pictures</strong>
 </div>
 <p className="fine">Upload a picture from your device. It is shrunk and saved in Cloudflare with your account, so it follows you to every device. A custom picture replaces the built-in scene.</p>

 <div className="set-row bg-row">
 <span className="bg-preview" style={s.appBg ? { backgroundImage: `url(${s.appBg})` } : undefined}>
 {!s.appBg && <ImageIcon size={16} />}
 </span>
 <div>
 <strong>App background</strong>
 <p className="fine">Shown behind the whole app.</p>
 </div>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={() => appBgRef.current?.click()} disabled={savingBg !== ''}>
 <Upload size={15} /> {savingBg === 'app' ? 'Saving…' : s.appBg ? 'Change image' : 'Upload image'}
 </button>
 {s.appBg && (
 <button className="btn btn-ghost" onClick={() => void removeBg('app')} disabled={savingBg !== ''}>
 <Trash2 size={15} /> Remove
 </button>
 )}
 <input
 ref={appBgRef}
 type="file"
 accept="image/*"
 hidden
 onChange={(e) => {
 const f = e.target.files?.[0];
 if (f) void onBgFile('app', f);
 e.target.value = '';
 }}
 />
 </div>
 </div>

 <div className="set-row bg-row">
 <span className="bg-preview" style={s.chatBg ? { backgroundImage: `url(${s.chatBg})` } : undefined}>
 {!s.chatBg && <ImageIcon size={16} />}
 </span>
 <div>
 <strong>Chat background</strong>
 <p className="fine">Shown behind your chat messages.</p>
 </div>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={() => chatBgRef.current?.click()} disabled={savingBg !== ''}>
 <Upload size={15} /> {savingBg === 'chat' ? 'Saving…' : s.chatBg ? 'Change image' : 'Upload image'}
 </button>
 {s.chatBg && (
 <button className="btn btn-ghost" onClick={() => void removeBg('chat')} disabled={savingBg !== ''}>
 <Trash2 size={15} /> Remove
 </button>
 )}
 <input
 ref={chatBgRef}
 type="file"
 accept="image/*"
 hidden
 onChange={(e) => {
 const f = e.target.files?.[0];
 if (f) void onBgFile('chat', f);
 e.target.value = '';
 }}
 />
 </div>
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
 {!isPro && (
 <em className="fine" style={{ padding: '0 4px' }}>
 Premium gives you the most modern natural voices and faster sync.
 </em>
 )}
 <button
 className="btn btn-ghost"
 onClick={() => speak('Hello! I am Reminder. I will keep you on track with your goals.', { voiceURI: s.voiceURI, pitch: s.voicePitch, rate: s.voiceRate })}
 >
 Test voice
 </button>
 </div>

 <div className="set-row">
 <label className="field grow">
 <span>Voice pitch: {s.voicePitch.toFixed(1)}</span>
 <input
 type="range"
 min={0.5}
 max={2}
 step={0.1}
 value={s.voicePitch}
 onChange={(e) => updateSettings({ voicePitch: Number(e.target.value) })}
 />
 <em className="fine">Lower is deeper, higher is brighter. Phones with only one voice still change with this.</em>
 </label>
 <button className="btn btn-ghost" onClick={() => speak('This is my voice.', { voiceURI: s.voiceURI, pitch: s.voicePitch, rate: s.voiceRate })}>
 Test pitch
 </button>
 </div>

 <div className="set-row">
 <label className="field grow">
 <span>Voice speed: {s.voiceRate.toFixed(1)}×</span>
 <input
 type="range"
 min={0.5}
 max={2}
 step={0.1}
 value={s.voiceRate}
 onChange={(e) => updateSettings({ voiceRate: Number(e.target.value) })}
 />
 <em className="fine">Slower or faster speech. Saved in Cloudflare with your other settings.</em>
 </label>
 <button className="btn btn-ghost" onClick={() => speak('This is how fast I speak.', { voiceURI: s.voiceURI, pitch: s.voicePitch, rate: s.voiceRate })}>
 Test speed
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

 <div className="set-row">
 <label className="field grow">
 <span>Auto-correct my words</span>
 <em className="fine">Fixes common spelling mistakes in typed text and voice input. Saved in Cloudflare with your other settings.</em>
 </label>
 <button
 className={`switch ${s.autoCorrect ? 'on' : ''}`}
 role="switch"
 aria-checked={s.autoCorrect}
 aria-label="Auto-correct my words"
 onClick={() => updateSettings({ autoCorrect: !s.autoCorrect })}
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
 <div className="set-row">
 <label className="field grow">
 <span>Remind me even when the app is closed</span>
 </label>
 <button
 className={`switch ${s.notifyWhenClosed && perm === 'granted' ? 'on' : ''}`}
 role="switch"
 aria-checked={s.notifyWhenClosed && perm === 'granted'}
 aria-label="Remind me even when the app is closed"
 disabled={perm !== 'granted'}
 onClick={async () => {
 const next = !s.notifyWhenClosed;
 updateSettings({ notifyWhenClosed: next });
 if (next) await savePushSubscription();
 notify(next ? 'Reminders will also come when the app is closed.' : 'Reminders will come only while the app is open.');
 }}
 >
 <span />
 </button>
 </div>
 <p className="fine">
 Reminders work while AI Reminder is open in a tab or installed as an app. With “Remind me even when the app is closed” on, the server checks your goals and sends a notification at the goal time, even with the app closed. On a phone, use “Add to Home Screen” so it behaves like an app.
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