import { useState, type FormEvent } from 'react';
import { ArrowRight, Bell, Check, ChevronLeft, Moon, Sparkles, Sun, Target, Zap } from 'lucide-react';
import { useStore } from '../../store';
import {
 getRecoveryQuestion,
 loginWithCode,
 requestPasswordReset,
 resetPassword,
 resetWithQuestion,
 saveCloudSettings,
} from '../../lib/cloud';

import type { SiteRoute } from '../../types';

/* ---------------- Shared shell ---------------- */

/** Quick light/dark switch for visitors. Signed-in users pick the theme in Settings. */
function ThemeQuickToggle() {
 const { state, user, updateSettings } = useStore();
 const dark =
 state.settings.theme === 'dark' ||
 (state.settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
 const next = dark ? 'light' : 'dark';
 return (
 <button
 className="icon-btn"
 title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
 onClick={() => {
 updateSettings({ theme: next });
 if (user) void saveCloudSettings({ theme: next }).catch(() => undefined);
 }}
 >
 {dark ? <Sun size={16} /> : <Moon size={16} />}
 </button>
 );
}

export function SiteShell({ route, go, children }: { route: SiteRoute; go: (r: SiteRoute) => void; children: React.ReactNode }) {
 return (
 <div className="site">
 <header className="site-top">
 <button className="site-brand" onClick={() => go('home')}>
 <img src="/icon.png" alt="" />
 <strong>AI Reminder</strong>
 </button>
 <nav className="site-nav">
 <button className={route === 'home' ? 'active' : ''} onClick={() => go('home')}>Home</button>
 <button className={route === 'about' ? 'active' : ''} onClick={() => go('about')}>About Us</button>
 <button className={route === 'pricing' ? 'active' : ''} onClick={() => go('pricing')}>Pricing</button>
 <button className={route === 'trial' ? 'active' : ''} onClick={() => go('trial')}>Free Trial</button>
 </nav>
 <div className="site-actions">
 <ThemeQuickToggle />
 <button className="btn btn-ghost" onClick={() => go('login')}>Sign in</button>
 <button className="btn btn-primary" onClick={() => go('signup')}>Sign up free</button>
 </div>
 </header>
 <main className="site-main">{children}</main>
 <footer className="site-foot">
 <p>© {new Date().getFullYear()} AI Reminder · Goals that survive your week.</p>
 <button className="btn-link" onClick={() => go('login')}>Sign in</button>
 <button className="btn-link" onClick={() => go('trial')}>Free trial</button>
 </footer>
 </div>
 );
}

/* ---------------- Home (AGORA) ---------------- */

function Home({ go }: { go: (r: SiteRoute) => void }) {
 return (
 <>
 {/* A — Audience */}
 <section className="site-hero">
 <p className="eyebrow">For busy people with big goals</p>
 <h1>
 You have a five-year dream.
 <br />
 <span>Do you have a plan for today?</span>
 </h1>
 <p className="sub">
 If you keep forgetting your goals, losing focus, or starting strong and stopping in week two — this is built for you.
 Students, founders, parents, professionals: anyone whose goals need daily push, not monthly guilt.
 </p>
 <div className="hero-actions">
 <button className="btn btn-primary btn-lg" onClick={() => go('signup')}>
 Start your free trial <ArrowRight size={17} />
 </button>
 <button className="btn btn-ghost btn-lg" onClick={() => go('pricing')}>See pricing</button>
 </div>
 <div className="hero-shot">
 <img src="/screenshots/dashboard.png" alt="AI Reminder dashboard" loading="lazy" />
 </div>
 </section>

 {/* G — Goal */}
 <section className="site-band">
 <Target size={22} />
 <h2>Our goal: your goal, broken down until it is easy</h2>
 <p>
 Tell the AI your big goal — “read 30 books in 5 years”, “launch my store”, “get fit”. It breaks it into milestones,
 then daily goals, then reminders that show up at the right time. Every goal you create can have its own time frame.
 </p>
 </section>

 {/* O — Offer */}
 <section className="site-grid3">
 <div className="site-card">
 <Zap size={20} />
 <h3>Reminder 1.0</h3>
 <p>Fast, light daily reminders and check-ins. Free for every account.</p>
 </div>
 <div className="site-card">
 <Sparkles size={20} />
 <h3>Reminder Pro</h3>
 <p>Deeper thinking, richer plans, milestone breakdowns for long goals.</p>
 </div>
 <div className="site-card">
 <Bell size={20} />
 <h3>Live mode</h3>
 <p>A voice agent that follows up while you work. It keeps asking until the goal is done.</p>
 </div>
 </section>

 {/* R — Results */}
 <section className="site-band alt">
 <h2>What you get</h2>
 <ul className="site-results">
 <li><Check size={15} /> Every goal editable, with its own deadline and time</li>
 <li><Check size={15} /> Milestone views per goal: what is done, what remains</li>
 <li><Check size={15} /> Morning briefings and live check-ins on your phone</li>
 <li><Check size={15} /> Your data saved in Cloudflare — same account on every device</li>
 </ul>
 <div className="hero-shot">
 <img src="/screenshots/goals.png" alt="Goals with milestones" loading="lazy" />
 </div>
 </section>

 {/* A — Action */}
 <section className="site-hero small">
 <h2>Start today. Free for 14 days.</h2>
 <p className="sub">No card. No risk. Your first daily goal takes two minutes.</p>
 <button className="btn btn-primary btn-lg" onClick={() => go('signup')}>
 Create my free account <ArrowRight size={17} />
 </button>
 </section>
 </>
 );
}

/* ---------------- About ---------------- */

function About({ go }: { go: (r: SiteRoute) => void }) {
 return (
 <section className="site-text">
 <p className="eyebrow">About Us</p>
 <h1>We build the push you cannot buy</h1>
 <p>
 AI Reminder started with one question: why do smart people with clear goals still stall? The answer is rarely knowledge.
 It is follow-through. Nobody reminds them at the right moment, in the right words, every single day.
 </p>
 <p>
 So we built an agent that does exactly that. It reads your goals, tracks what is done and what remains, breaks long
 dreams into daily steps, and shows up — in a briefing in the morning, a check-in in the afternoon, a voice when you
 turn on Live mode.
 </p>
 <p>
 We are a small team. We answer our own support email. We ship improvements weekly. If a feature makes your week
 easier, it stays. If it does not, it goes.
 </p>
 <button className="btn btn-primary" onClick={() => go('signup')}>Join us <ArrowRight size={16} /></button>
 </section>
 );
}

/* ---------------- Pricing ---------------- */

function Pricing({ go }: { go: (r: SiteRoute) => void }) {
 return (
 <section className="site-text center">
 <p className="eyebrow">Pricing</p>
 <h1>Simple plans. No surprises.</h1>
 <div className="price-grid">
 <div className="price-card">
 <h3>Free</h3>
 <p className="price">₦0<span>/month</span></p>
 <ul>
 <li><Check size={15} /> Reminder 1.0 model</li>
 <li><Check size={15} /> Unlimited goals and check-ins</li>
 <li><Check size={15} /> Morning briefings</li>
 <li><Check size={15} /> Cloud sync on all devices</li>
 </ul>
 <button className="btn btn-ghost btn-block" onClick={() => go('signup')}>Start free</button>
 </div>
 <div className="price-card hot">
 <h3>Pro</h3>
 <p className="price">₦3,500<span>/month</span></p>
 <ul>
 <li><Check size={15} /> Everything in Free</li>
 <li><Check size={15} /> Reminder Pro model</li>
 <li><Check size={15} /> Milestone breakdowns for long goals</li>
 <li><Check size={15} /> Priority check-ins in Live mode</li>
 <li><Check size={15} /> Bring your own API key</li>
 </ul>
 <button className="btn btn-primary btn-block" onClick={() => go('signup')}>Start Pro trial</button>
 </div>
 </div>
 <p className="fine">Prices are set by the admin. Your account plan can be upgraded at any time.</p>
 </section>
 );
}

/* ---------------- Free trial ---------------- */

function Trial({ go }: { go: (r: SiteRoute) => void }) {
 return (
 <section className="site-text center">
 <p className="eyebrow">Free Trial</p>
 <h1>14 days. Full access. No card.</h1>
 <p className="sub">Create an account and try Reminder 1.0 free. Upgrade to Pro when you are ready.</p>
 <ul className="site-results">
 <li><Check size={15} /> Your first goal set up in minutes</li>
 <li><Check size={15} /> Daily reminders that actually arrive</li>
 <li><Check size={15} /> Milestone view for long goals (Pro)</li>
 </ul>
 <button className="btn btn-primary btn-lg" onClick={() => go('signup')}>
 Claim my free trial <ArrowRight size={17} />
 </button>
 <button className="btn-link" onClick={() => go('login')}>Already have an account? Sign in</button>
 </section>
 );
}

/* ---------------- Login / Signup ---------------- */

export function AuthPage({ mode, go }: { mode: 'login' | 'signup'; go: (r: SiteRoute) => void }) {
 const { signIn, signUp } = useStore();
 const [email, setEmail] = useState('');
 const [password, setPassword] = useState('');
 const [name, setName] = useState('');
 const [busy, setBusy] = useState(false);
 const [err, setErr] = useState('');
 const [forgot, setForgot] = useState(false);
 const [resetStep, setResetStep] = useState<'ask' | 'code' | 'question'>('ask');
 const [code, setCode] = useState('');
 const [newPw, setNewPw] = useState('');
 const [info, setInfo] = useState('');
 const [useCode, setUseCode] = useState(false);
 const [question, setQuestion] = useState('');
 const [answer, setAnswer] = useState('');

 const submit = async (e: FormEvent) => {
 if (mode === 'login' && useCode) {
 await signInWithCode(e);
 return;
 }
 e.preventDefault();
 setErr('');
 setBusy(true);
 try {
 if (mode === 'login') await signIn(email.trim(), password);
 else await signUp(email.trim(), password, name.trim());
 } catch (e2) {
 setErr(e2 instanceof Error ? e2.message : 'Something went wrong. Try again.');
 }
 setBusy(false);
 };

 const signInWithCode = async (e: FormEvent) => {
 e.preventDefault();
 setErr('');
 setBusy(true);
 try {
 await loginWithCode(email.trim(), code.trim().toUpperCase());
 // The server signed this device in. Reload so the app loads the account.
 window.location.reload();
 return;
 } catch (e2) {
 setErr(e2 instanceof Error ? e2.message : 'The code did not work. Try again.');
 }
 setBusy(false);
 };

 const askReset = async (e: FormEvent) => {
 e.preventDefault();
 setErr('');
 setInfo('');
 setBusy(true);
 try {
 await requestPasswordReset(email.trim());
 // If a recovery question is saved, offer that way first: it works with no admin and no email.
 try {
 const q = await getRecoveryQuestion(email.trim());
 if (q) {
 setQuestion(q);
 setResetStep('question');
 setBusy(false);
 return;
 }
 } catch {
 /* no question saved: fall through to the code way */
 }
 setResetStep('code');
 setInfo('Check your email for a 6-character reset code. If no email comes, ask the admin for a code.');
 } catch (e2) {
 setErr(e2 instanceof Error ? e2.message : 'Could not send the request. Try again.');
 }
 setBusy(false);
 };

 const doQuestionReset = async (e: FormEvent) => {
 e.preventDefault();
 setErr('');
 if (newPw.length < 8) {
 setErr('The new password must be at least 8 characters.');
 return;
 }
 setBusy(true);
 try {
 await resetWithQuestion(email.trim(), answer.trim(), newPw);
 // The server signed this device in. Reload so the app loads the account.
 window.location.reload();
 return;
 } catch (e2) {
 setErr(e2 instanceof Error ? e2.message : 'The answer is not correct. Try again.');
 }
 setBusy(false);
 };

 const doReset = async (e: FormEvent) => {
 e.preventDefault();
 setErr('');
 setInfo('');
 if (newPw.length < 8) {
 setErr('The new password must be at least 8 characters.');
 return;
 }
 setBusy(true);
 try {
 await resetPassword(email.trim(), code.trim().toUpperCase(), newPw);
 // The server signed this device in. Reload so the app loads the account.
 window.location.reload();
 return;
 } catch (e2) {
 setErr(e2 instanceof Error ? e2.message : 'The password could not be reset. Try again.');
 }
 setBusy(false);
 };

 if (mode === 'login' && forgot) {
 return (
 <div className="site site-auth">
 <button type="button" className="btn-link site-back" onClick={() => { setForgot(false); setErr(''); setInfo(''); }}>
 <ChevronLeft size={15} /> Back to sign in
 </button>
 {resetStep === 'question' ? (
 <form className="auth-card" onSubmit={(e) => void doQuestionReset(e)}>
 <div className="welcome-mark">
 <Sparkles size={24} />
 </div>
 <h2>Answer your question</h2>
 <p className="muted">Account: {email.trim().toLowerCase()}</p>
 <label className="field">
 <span>{question || 'Recovery question'}</span>
 <input required value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your answer" autoComplete="off" />
 </label>
 <label className="field">
 <span>New password</span>
 <input type="password" required minLength={8} value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" />
 </label>
 {err && <p className="test-result bad">{err}</p>}
 <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
 {busy ? 'Please wait…' : 'Set new password'}
 </button>
 <p className="fine">Other devices are signed out. Your data stays safe.</p>
 </form>
 ) : resetStep === 'ask' ? (
 <form className="auth-card" onSubmit={(e) => void askReset(e)}>
 <div className="welcome-mark">
 <Sparkles size={24} />
 </div>
 <h2>Forgot password</h2>
 <p className="muted">Type your account email. If you saved a recovery question, answer it. Otherwise we send a one-time reset code, and the admin can make one for you too.</p>
 <label className="field">
 <span>Email</span>
 <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
 </label>
 {err && <p className="test-result bad">{err}</p>}
 <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
 {busy ? 'Please wait…' : 'Ask for a reset code'}
 </button>
 <p className="fine">The code works one time and expires after 15 minutes.</p>
 </form>
 ) : (
 <form className="auth-card" onSubmit={(e) => void doReset(e)}>
 <div className="welcome-mark">
 <Sparkles size={24} />
 </div>
 <h2>Set a new password</h2>
 <p className="muted">Account: {email.trim().toLowerCase()}</p>
 {info && <p className="fine">{info}</p>}
 <label className="field">
 <span>Reset code</span>
 <input required value={code} onChange={(e) => setCode(e.target.value)} placeholder="Type the code" autoComplete="one-time-code" spellCheck={false} />
 </label>
 <label className="field">
 <span>New password</span>
 <input type="password" required minLength={8} value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" />
 </label>
 {err && <p className="test-result bad">{err}</p>}
 <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
 {busy ? 'Please wait…' : 'Set new password'}
 </button>
 <p className="fine">The code works one time and expires after 15 minutes. Other devices are signed out.</p>
 </form>
 )}
 </div>
 );
 }

 return (
 <div className="site site-auth">
 <button className="btn-link site-back" onClick={() => go('home')}>
 <ChevronLeft size={15} /> Back to home
 </button>
 <form className="auth-card" onSubmit={(e) => void submit(e)}>
 <div className="welcome-mark">
 <Sparkles size={24} />
 </div>
 <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
 <p className="muted">
 {mode === 'login' ? 'Sign in to reach your goals, reminders and chat.' : 'Free 14-day trial. Your data saves in Cloudflare at once.'}
 </p>
 {mode === 'signup' && (
 <label className="field">
 <span>Your name</span>
 <input value={name} onChange={(e) => setName(e.target.value)} placeholder="First name" maxLength={40} autoComplete="name" />
 </label>
 )}
 <label className="field">
 <span>Email</span>
 <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
 </label>
 {mode === 'login' && useCode ? (
 <label className="field">
 <span>One-time code</span>
 <input
 required
 value={code}
 onChange={(e) => setCode(e.target.value)}
 placeholder="Backup code or admin login code"
 autoComplete="one-time-code"
 spellCheck={false}
 />
 </label>
 ) : (
 <label className="field">
 <span>Password</span>
 <input
 type="password"
 required
 minLength={mode === 'signup' ? 8 : undefined}
 value={password}
 onChange={(e) => setPassword(e.target.value)}
 placeholder="At least 8 characters"
 autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
 />
 </label>
 )}
 {err && <p className="test-result bad">{err}</p>}
 <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
 {busy ? 'Please wait…' : mode === 'login' ? (useCode ? 'Sign in with code' : 'Sign in') : 'Create free account'}
 </button>
 {mode === 'login' && (
 <div className="set-actions" style={{ justifyContent: 'center', gap: 14 }}>
 <button type="button" className="btn-link" onClick={() => { setUseCode(!useCode); setErr(''); }}>
 {useCode ? 'Use password instead' : 'Use a one-time code instead'}
 </button>
 <button type="button" className="btn-link forgot-link" onClick={() => { setForgot(true); setResetStep('ask'); setErr(''); setInfo(''); }}>
 Forgot password?
 </button>
 </div>
 )}
 <p className="fine">
 {mode === 'login' ? (
 <>
 New here? <button type="button" className="btn-link" onClick={() => go('signup')}>Create an account</button>
 </>
 ) : (
 <>
 Already registered? <button type="button" className="btn-link" onClick={() => go('login')}>Sign in</button>
 </>
 )}
 </p>
 </form>
 </div>
 );
}

export function Site({ route, go }: { route: SiteRoute; go: (r: SiteRoute) => void }) {
 return (
 <SiteShell route={route} go={go}>
 {route === 'home' && <Home go={go} />}
 {route === 'about' && <About go={go} />}
 {route === 'pricing' && <Pricing go={go} />}
 {route === 'trial' && <Trial go={go} />}
 </SiteShell>
 );
}

