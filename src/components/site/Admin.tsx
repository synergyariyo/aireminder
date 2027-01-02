import { useEffect, useState } from 'react';
import { Archive, ChevronLeft, KeyRound, Lock, MessageSquare, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { adminAction, adminList, adminSupport, markSupportRead, approveReview, type AdminPasswordRequest, type AdminUsage, type AdminUserRow, type ArchivedRow, type SupportItem } from '../../lib/cloud';

export function AdminPage({ onBack }: { onBack: () => void }) {
 const [rows, setRows] = useState<AdminUserRow[]>([]);
 const [archived, setArchived] = useState<ArchivedRow[]>([]);
 const [requests, setRequests] = useState<AdminPasswordRequest[]>([]);
 const [codes, setCodes] = useState<Record<string, string>>({});
 const [promoCount, setPromoCount] = useState('5');
 const [promoCodes, setPromoCodes] = useState<string[]>([]);
 const [shared, setShared] = useState<{ apiBaseUrl: string; hasKey: boolean; keyPreview?: string; model: string; proModel: string } | null>(null);
 const [usage, setUsage] = useState<AdminUsage>({ sharedToday: 0, sharedHour: 0, sharedDayLimit: 0, usersTodayTotal: 0, topUsers: [] });
 const [base, setBase] = useState('');
 const [key, setKey] = useState('');
 const [model, setModel] = useState('brewkeg-nano');
 const [proModel, setProModel] = useState('brewkeg-pro');
 const [busy, setBusy] = useState(false);
 const [err, setErr] = useState('');
 const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
 const [support, setSupport] = useState<SupportItem[]>([]);

 const loadSupport = async () => {
 try {
 const s = await adminSupport();
 setSupport(s.items);
 } catch {
 /* keep the last list */
 }
 };

 const load = async () => {
 setErr('');
 void loadSupport();
 try {
 const r = await adminList();
 setRows(r.users);
 setArchived(r.archived || []);
 setShared(r.shared);
 setRequests(r.passwordRequests);
 setUsage(r.usage);
 setBase(r.shared?.apiBaseUrl || 'https://brewkeg.dev/v1');
 setModel(r.shared?.model || 'brewkeg-nano');
 setProModel(r.shared?.proModel || 'brewkeg-pro');
 } catch (e) {
 setErr(e instanceof Error ? e.message : 'Could not load the user list.');
 }
 };

 useEffect(() => {
 void load();
 }, []);

 const act = async (body: Record<string, any>) => {
 setBusy(true);
 try {
 const res = await adminAction(body);
 await load();
 return res;
 } catch (e) {
 setErr(e instanceof Error ? e.message : 'The action failed.');
 } finally {
 setBusy(false);
 }
 return null;
 };

 const makeResetCode = async (email: string) => {
 setErr('');
 const res = await act({ action: 'resetCode', email });
 if (res && res.code) setCodes((c) => ({ ...c, [email]: String(res.code) }));
 };

 const makeLoginCode = async (email: string) => {
 setErr('');
 const res = await act({ action: 'loginCode', email });
 if (res && res.code) setCodes((c) => ({ ...c, ['login:' + email]: String(res.code) }));
 };

 const setTempPassword = async (email: string) => {
 setErr('');
 const pw = window.prompt(`Type a new password for ${email} (at least 8 characters).\nSend it to the user in a safe way. They sign in with it, then change it in Settings.`);
 if (!pw) return;
 if (pw.length < 8) {
 setErr('The password must be at least 8 characters.');
 return;
 }
 const res = await act({ action: 'tempPassword', email, password: pw });
 if (res && res.ok) setCodes((c) => ({ ...c, ['temp:' + email]: 'Password set. Other devices are signed out.' }));
 };

 const saveShared = () => {
 setTest(null);
 void act({ action: 'sharedKey', apiBaseUrl: base.trim(), apiKey: key.trim(), model: model.trim(), proModel: proModel.trim() });
 setKey('');
 };

 /** Ask the server to try the saved shared key and show the real answer. */
 const testShared = async () => {
 setTest(null);
 setBusy(true);
 try {
 const res = await adminAction({ action: 'testShared' });
 setTest({ ok: !!res?.ok, text: String(res?.message || 'The test gave no answer.') });
 } catch (e) {
 setTest({ ok: false, text: e instanceof Error ? e.message : 'The test failed.' });
 } finally {
 setBusy(false);
 }
 };

 return (
 <div className="page admin-page">
 <div className="page-head">
 <div>
 <p className="eyebrow">Admin</p>
 <h1>Users & shared AI key</h1>
 <p className="sub">Every account saves in Cloudflare first, then shows up here.</p>
 </div>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={() => void load()} disabled={busy}>
 <RefreshCw size={15} /> Refresh
 </button>
 <button className="btn btn-ghost" onClick={onBack}>
 <ChevronLeft size={16} /> Back
 </button>
 </div>
 </div>

 {err && <p className="test-result bad">{err}</p>}

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <KeyRound size={18} />
 </span>
 <div>
 <h3>Promo codes</h3>
 <p className="muted">One-time codes. A free account that enters one becomes Premium, and the code stops working.</p>
 </div>
 </div>
 <div className="set-row">
 <label className="field grow">
 <span>How many codes?</span>
 <input
 type="number"
 min={1}
 max={20}
 value={promoCount}
 onChange={(e) => setPromoCount(e.target.value)}
 style={{ maxWidth: '120px' }}
 />
 </label>
 <button
 className="btn btn-primary"
 disabled={busy}
 onClick={async () => {
 const n = Math.max(1, Math.min(20, parseInt(promoCount, 10) || 1));
 const res = await act({ action: 'promo', count: n });
 if (res && Array.isArray(res.codes)) setPromoCodes(res.codes.map(String));
 }}
 >
 Make codes
 </button>
 </div>
 {promoCodes.length > 0 && (
 <div className="promo-list">
 {promoCodes.map((c) => (
 <code key={c} className="reset-code">{c}</code>
 ))}
 </div>
 )}
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <MessageSquare size={18} />
 </span>
 <div>
 <h3>Support messages ({support.filter((s) => !s.read).length} new)</h3>
 <p className="muted">Feedback and reviews sent from the Support page on the site.</p>
 </div>
 </div>
 {support.length === 0 ? (
 <p className="muted">No messages yet.</p>
 ) : (
 <ul className="support-list">
 {support.map((s) => (
 <li key={s.id} className={`support-item ${s.read ? '' : 'is-new'}`}>
 <div className="support-meta">
 <strong>{s.kind}</strong>
 {s.rating > 0 && <span>{'★'.repeat(s.rating)}</span>}
 <span className="muted">{new Date(s.at).toLocaleString()}</span>
 {s.name && <span className="muted">{s.name}</span>}
 {s.email && <a href={`mailto:${s.email}`} className="muted">{s.email}</a>}
 </div>
 <p>{s.message}</p>
 {!s.read && (
 <button
 className="btn btn-ghost"
 disabled={busy}
 onClick={async () => {
 try {
 await markSupportRead(s.id);
 await loadSupport();
 } catch (e) {
 setErr(e instanceof Error ? e.message : 'Could not mark this message.');
 }
 }}
 >
 Mark as read
 </button>
 )}
 {s.kind === 'review' && !s.approved && (
 <button
 className="btn btn-primary"
 disabled={busy}
 onClick={async () => {
 try {
 await approveReview(s.id);
 await loadSupport();
 } catch (e) {
 setErr(e instanceof Error ? e.message : 'Could not approve this review.');
 }
 }}
 >
 Approve for live site
 </button>
 )}
 {s.kind === 'review' && s.approved && (
 <span className="status-pill is-online"><span className="dot" /> Live on site</span>
 )}
 </li>
 ))}
 </ul>
 )}
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <ShieldCheck size={18} />
 </span>
 <div>
 <h3>AI calls today</h3>
 <p className="muted">Counts from Cloudflare for the last 24 hours. They show how much of the shared key is used.</p>
 </div>
 </div>
 <div className="ai-usage">
 <div className="ai-usage-stat">
 <span className="fine">Shared-key calls today</span>
 <strong>
 {usage.sharedToday}
 {usage.sharedDayLimit ? ` / ${usage.sharedDayLimit}` : ''}
 </strong>
 </div>
 <div className="ai-usage-stat">
 <span className="fine">Shared-key calls in the last hour</span>
 <strong>{usage.sharedHour}</strong>
 </div>
 <div className="ai-usage-stat">
 <span className="fine">User calls today (all users)</span>
 <strong>{usage.usersTodayTotal}</strong>
 </div>
 </div>
 {!usage.topUsers.length && <p className="muted">No user calls in the last 24 hours.</p>}
 {!!usage.topUsers.length && (
 <div className="admin-table">
 <div className="admin-row admin-head ai-usage-row">
 <span>Email</span>
 <span>Calls today</span>
 <span>In the last hour</span>
 </div>
 {usage.topUsers.map((u) => (
 <div className="admin-row ai-usage-row" key={u.email}>
 <span className="admin-email">{u.email}</span>
 <span>{u.today}</span>
 <span>{u.hour}</span>
 </div>
 ))}
 </div>
 )}
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <ShieldCheck size={18} />
 </span>
 <div>
 <h3>Password reset requests ({requests.length})</h3>
 <p className="muted">A user who forgot their password asks first. Make a one-time code, then send it to them. The code expires in 15 minutes.</p>
 </div>
 </div>
 {!requests.length && <p className="muted">No reset requests right now.</p>}
 {requests.map((r) => (
 <div className="set-row reset-row" key={r.email}>
 <div>
 <strong>{r.email}</strong>
 <p className="fine">
 {r.requestedAt ? `Asked ${new Date(r.requestedAt).toLocaleString()}` : 'Asked for a reset'}
 {r.codeReady ? ' · code is active' : ''}
 </p>
 </div>
 <div className="set-actions">
 <button className="btn btn-ghost" onClick={() => void makeResetCode(r.email)} disabled={busy}>
 <KeyRound size={15} /> Make reset code
 </button>
 {codes[r.email] && <code className="reset-code">{codes[r.email]}</code>}
 {codes['login:' + r.email] && <code className="reset-code">Login code: {codes['login:' + r.email]}</code>}
 </div>
 </div>
 ))}
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <ShieldCheck size={18} />
 </span>
 <div>
 <h3>Shared AI connection</h3>
 <p className="muted">This key powers every user who did not connect their own key. Users never see the key itself, only that it is active.</p>
 </div>
 <span className={`status-pill ${shared?.hasKey ? 'is-online' : ''}`}>
 <span className="dot" />
 {shared?.hasKey ? 'Key is active for all users' : 'No key yet'}
 </span>
 {shared?.hasKey && shared.keyPreview && (
 <p className="fine" style={{ margin: '4px 0 0' }}>
 Saved key (hidden): <code className="reset-code">{shared.keyPreview}</code>
 </p>
 )}
 </div>
 <div className="set-grid">
 <label className="field">
 <span>API base URL</span>
 <input value={base} onChange={(e) => setBase(e.target.value)} spellCheck={false} />
 </label>
 <label className="field">
 <span>Shared model name (users see “Reminder 1.0”)</span>
 <input value={model} onChange={(e) => setModel(e.target.value)} spellCheck={false} />
 </label>
 <label className="field">
 <span>Pro model name (users see “Reminder Pro”)</span>
 <input value={proModel} onChange={(e) => setProModel(e.target.value)} spellCheck={false} />
 </label>
 <label className="field">
 <span>API key</span>
 <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={shared?.hasKey ? 'Saved. Type a new key to replace it.' : 'Paste the API key'} autoComplete="off" spellCheck={false} />
 </label>
 </div>
 <div className="set-actions">
 <button className="btn btn-primary" onClick={saveShared} disabled={busy}>
 <KeyRound size={15} /> Save shared key
 </button>
 <button className="btn btn-ghost" onClick={() => void testShared()} disabled={busy || !shared?.hasKey} title="Test the saved shared key">
 <ShieldCheck size={15} /> Test saved key
 </button>
 </div>
 {test && (
 <p className={`test-result ${test.ok ? 'ok' : 'bad'}`} style={{ margin: '8px 0 0' }}>
 {test.text}
 </p>
 )}
 <p className="fine" style={{ margin: '8px 0 0' }}>
 Save first, then test. If a user connected their own key, the shared key is still their fallback when their key fails.
 </p>
 </section>

 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <KeyRound size={18} />
 </span>
 <div>
 <h3>Users ({rows.length})</h3>
 <p className="muted">Change a role or plan. Only the first account is admin until you change it.</p>
 </div>
 </div>

 <div className="admin-table">
 <div className="admin-row admin-head">
 <span>Name</span>
 <span>Email</span>
 <span>Plan</span>
 <span>Role</span>
 <span>Own key</span>
 <span>Past edit</span>
 <span>Access help</span>
 <span>Archive</span>
 </div>
 {rows.map((u) => (
 <div className="admin-row" key={u.email}>
 <span>{u.name || '—'}</span>
 <span className="admin-email">{u.email}</span>
 <span>
 <select
 value={u.plan}
 disabled={busy}
 onChange={(e) => void act({ action: 'plan', email: u.email, plan: e.target.value })}
 >
 <option value="free">Free</option>
 <option value="pro">Pro</option>
 </select>
 </span>
 <span>
 <select
 value={u.role}
 disabled={busy}
 onChange={(e) => void act({ action: 'role', email: u.email, role: e.target.value })}
 >
 <option value="user">User</option>
 <option value="admin">Admin</option>
 </select>
 </span>
 <span>{u.hasOwnKey ? 'Yes' : 'Shared'}</span>
 <span className="set-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
 <button
 className={`btn btn-ghost ${u.canEditPastStreaks ? 'is-active' : ''}`}
 title="Grant or revoke the right to edit past streak days"
 disabled={busy}
 onClick={() => void act({ action: 'pastStreaks', email: u.email, allow: !u.canEditPastStreaks })}
 >
 {u.canEditPastStreaks ? 'Granted' : 'Grant'}
 </button>
 </span>
 <span className="set-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
 <button className="btn btn-ghost" title="Make a one-time login code (no password)" disabled={busy} onClick={() => void makeLoginCode(u.email)}>
 <KeyRound size={13} /> Code
 </button>
 <button className="btn btn-ghost" title="Set a new password for this user" disabled={busy} onClick={() => void setTempPassword(u.email)}>
<Lock size={13} /> Password
 </button>
 {codes['login:' + u.email] && <code className="reset-code">{codes['login:' + u.email]}</code>}
 {codes['temp:' + u.email] && <code className="reset-code">{codes['temp:' + u.email]}</code>}
 </span>
 <span>
 <button
 className="icon-btn danger"
 title="Archive this account"
 disabled={busy}
 onClick={() => {
 if (window.confirm(`Archive ${u.email}?\n\nThe account stops working but stays in the archive. You can restore it for 3 days. After 3 days you can delete it for good.`)) {
 void act({ action: 'archiveUser', email: u.email });
 }
 }}
 >
 <Archive size={14} />
 </button>
 </span>
 </div>
 ))}
 {!rows.length && <p className="muted">No users yet.</p>}
 </div>
 </section>

 {archived.length > 0 && (
 <section className="card set-card">
 <div className="set-head">
 <span className="set-icon">
 <Archive size={18} />
 </span>
 <div>
 <h3>Archive ({archived.length})</h3>
 <p className="muted">Archived accounts can be restored for 3 days. After that, delete them for good. They leave Cloudflare storage for good.</p>
 </div>
 </div>

 <div className="admin-table">
 <div className="admin-row admin-head">
 <span>Email</span>
 <span>Archived</span>
 <span>Restore until</span>
 <span>Delete for good</span>
 </div>
 {archived.map((a) => {
 const hoursLeft = Math.max(0, Math.ceil((a.purgeAt - Date.now()) / 3600000));
 const canDelete = Date.now() >= a.purgeAt;
 return (
 <div className="admin-row" key={a.email}>
 <span className="admin-email">{a.email}</span>
 <span>{new Date(a.deletedAt).toLocaleDateString()}</span>
 <span>{canDelete ? 'Passed — can delete now' : `${hoursLeft} hour${hoursLeft === 1 ? '' : 's'} left`}</span>
 <span className="set-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
 <button className="btn btn-ghost" disabled={busy} onClick={() => void act({ action: 'restoreUser', email: a.email })}>
 <RefreshCw size={13} /> Restore
 </button>
 <button
 className="icon-btn danger"
 title={canDelete ? 'Delete this account for good' : 'Not yet. Wait for the 3 days to pass.'}
 disabled={busy || !canDelete}
 onClick={() => {
 if (window.confirm(`Delete ${a.email} and all their data FOREVER? This cannot be undone, not even from Cloudflare.`)) {
 void act({ action: 'deleteUser', email: a.email });
 }
 }}
 >
 <Trash2 size={14} />
 </button>
 </span>
 </div>
 );
 })}
 </div>
 </section>
 )}
 </div>
 );
}