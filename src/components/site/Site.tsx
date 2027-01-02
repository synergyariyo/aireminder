import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, ChevronLeft, Menu, Moon, Play, Sparkles, Star, Sun, Target } from 'lucide-react';
import { useStore } from '../../store';
import { AILogo } from '../Logo';
import { NewYearBurst } from '../NewYear';
import { Posts } from './Posts';
import {
 getRecoveryQuestion,
 loginWithCode,
 requestPasswordReset,
 resetPassword,
 resetWithQuestion,
 saveCloudSettings,
 submitSupport,
 loadPublicReviews,
 CloudError,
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

const SITE_LINKS: { route: SiteRoute; label: string }[] = [
 { route: 'home', label: 'Home' },
 { route: 'about', label: 'About Us' },
 { route: 'pricing', label: 'Pricing' },
 { route: 'trial', label: 'Free Trial' },
 { route: 'faq', label: 'FAQ' },
 { route: 'news', label: 'News' },
 { route: 'support', label: 'Support' },
];

export function SiteShell({ route, go, children }: { route: SiteRoute; go: (r: SiteRoute) => void; children: React.ReactNode }) {
 const [menuOpen, setMenuOpen] = useState(false);
 const nav = (r: SiteRoute) => { setMenuOpen(false); go(r); };
 return (
 <div className="site">
 <header className="site-top">
 <button className="site-brand" onClick={() => nav('home')}>
 <AILogo size={32} />
 <strong>AI Reminder</strong>
 </button>
 <nav className="site-nav">
 {SITE_LINKS.map((l) => (
 <button key={l.route} className={route === l.route ? 'active' : ''} onClick={() => nav(l.route)}>{l.label}</button>
 ))}
 </nav>
 <div className="site-actions">
 <ThemeQuickToggle />
 <button className="btn btn-ghost" onClick={() => nav('login')}>Sign in</button>
 <button className="btn btn-primary" onClick={() => nav('signup')}>Sign up free</button>
 <button
 className="icon-btn site-menu-btn"
 aria-label={menuOpen ? 'Close menu' : 'Open menu'}
 aria-expanded={menuOpen}
 onClick={() => setMenuOpen(!menuOpen)}
 >
 <Menu size={19} />
 </button>
 </div>
 {menuOpen && (
 <nav className="site-menu" aria-label="Site menu">
 {SITE_LINKS.map((l) => (
 <button key={l.route} className={route === l.route ? 'active' : ''} onClick={() => nav(l.route)}>{l.label}</button>
 ))}
 <button onClick={() => nav('login')}>Sign in</button>
 <button className="site-menu-cta" onClick={() => nav('signup')}>Sign up free</button>
 </nav>
 )}
 </header>
 <main className="site-main">{children}</main>
 <footer className="site-foot">
 <div className="site-foot-cols">
 <div className="site-foot-col">
 <strong>AI Reminder</strong>
 <button className="btn-link" onClick={() => nav('about')}>About Us</button>
 <button className="btn-link" onClick={() => nav('pricing')}>Pricing</button>
 <button className="btn-link" onClick={() => nav('faq')}>FAQ</button>
 <button className="btn-link" onClick={() => nav('news')}>News</button>
 <button className="btn-link" onClick={() => nav('support')}>Support</button>
 </div>
 <div className="site-foot-col">
 <strong>Account</strong>
 <button className="btn-link" onClick={() => nav('login')}>Sign in</button>
 <button className="btn-link" onClick={() => nav('signup')}>Create an account</button>
 <button className="btn-link" onClick={() => nav('trial')}>Free trial</button>
 </div>
 <div className="site-foot-col">
 <strong>Agency</strong>
 <a className="btn-link" href="https://synergydigital.com.ng/" target="_blank" rel="noreferrer">Synergy Digital Agency</a>
 </div>
 </div>
 <p>© {new Date().getFullYear()} AI Reminder · Goals that survive your week.</p>
 <p className="site-foot-credit">A product of <a href="https://synergydigital.com.ng/" target="_blank" rel="noreferrer">Synergy Digital Agency</a></p>
 </footer>
 </div>
 );
}

/* ---------------- Home ---------------- */

const HERO_WORDS = ['goals', 'reminders', 'daily actions', 'milestones', 'wins'];
const HERO_VIDEO_ID = 'RCKdwZT5YiY';

function Home({ go }: { go: (r: SiteRoute) => void }) {
 const [wordIndex, setWordIndex] = useState(0);
 const [videoPlaying, setVideoPlaying] = useState(false);
 const [reviews, setReviews] = useState<{ id: string; name: string; rating: number; message: string; at: number }[]>([]);
 useEffect(() => {
 const id = setInterval(() => setWordIndex((i) => (i + 1) % HERO_WORDS.length), 2400);
 return () => clearInterval(id);
 }, []);
 useEffect(() => {
 let alive = true;
 void loadPublicReviews().then((items) => {
 if (alive) setReviews(items);
 });
 return () => {
 alive = false;
 };
 }, []);
 return (
 <>
 {/* Hero */}
 <section className="site-hero hero-gradient">
 <p className="eyebrow">AI Reminder · Beta 1.0 · For anyone aged 10 to 70+</p>
 <h1>Stop forgetting your goals. Start achieving them now.</h1>
 <p className="sub">
 AI Reminder turns your short and long term goals into daily simple actions — planned, tracked, and celebrated — so you never forget what matters.
 </p>
 <p className="hero-cycle">
 Turning your <span key={wordIndex} className="hero-cycle-word">{HERO_WORDS[wordIndex]}</span> into finished results.
 </p>
 <div className="hero-actions">
 <button className="btn btn-primary btn-lg" onClick={() => go('signup')}>
 Start your first goal <ArrowRight size={17} />
 </button>
 </div>
         <div className="hero-shot">
          <div className="hero-video">
            {videoPlaying ? (
              <iframe
                src={`https://www.youtube.com/embed/${HERO_VIDEO_ID}?autoplay=1&mute=0&loop=1&playlist=${HERO_VIDEO_ID}&rel=0&playsinline=1`}
                title="AI Reminder demo: stop forgetting your goals, start achieving them now"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            ) : (
              <button
                type="button"
                className="hero-play"
                onClick={() => setVideoPlaying(true)}
                aria-label="Play the AI Reminder demo video with sound"
              >
                <img
                  src={`https://i.ytimg.com/vi/${HERO_VIDEO_ID}/hqdefault.jpg`}
                  alt="AI Reminder demo video preview"
                  loading="lazy"
                />
                <span className="hero-play-btn">
                  <Play size={30} fill="currentColor" />
                </span>
                <span className="hero-play-note">Play the demo with sound</span>
              </button>
            )}
          </div>
        </div>
 </section>

 {/* Reviews */}
 <section className="site-hero small site-reviews">
 <p className="eyebrow">Reviews</p>
 <h2>What people say</h2>
 {reviews.length ? (
 <div className="review-grid">
 {reviews.map((r) => (
 <article className="review-card" key={r.id}>
 <div className="review-stars" aria-label={`${r.rating} out of 5 stars`}>
 {[1, 2, 3, 4, 5].map((n) => (
 <Star key={n} size={16} fill={n <= r.rating ? 'currentColor' : 'none'} className={n <= r.rating ? 'on' : ''} />
 ))}
 </div>
 <p>{r.message}</p>
 <span className="review-name">{r.name || 'AI Reminder user'}</span>
 </article>
 ))}
 </div>
 ) : (
 <p className="sub">No reviews yet. <button type="button" className="btn-link" onClick={() => go('support')}>Be the first to write one.</button></p>
 )}
 </section>

 {/* Audience */}
 <section className="site-hero small">
 <h2>You have set goals before</h2>
 <p className="sub">
 Business, faith, health — but life gets loud and the plan fades.
 </p>
 </section>

 {/* Goal */}
 <section className="site-band">
 <Target size={22} />
 <h2>You want to reach the big ones</h2>
 <p>
 Close clients. Grow your business. Walk closer with God. Stay healthy. Match educational goals. And many more.
 </p>
 </section>

 {/* Challenge */}
 <section className="site-hero small">
 <h2>Why plans stall</h2>
 <p className="sub">
 No plan for today. No accountability. Momentum dies by day three.
 </p>
 </section>

 {/* Solution */}
 <section className="site-band alt">
 <h2>Reminder is your AI agent that</h2>
 <ul className="site-results">
 <li><Check size={15} /> Breaks long goals into milestones</li>
 <li><Check size={15} /> Plans your day in 2–4 concrete actions</li>
 <li><Check size={15} /> Tracks streaks and celebrates wins</li>
 <li><Check size={15} /> Guides with faith-rooted wisdom</li>
 </ul>
 </section>

 {/* Result */}
 <section className="site-hero small">
 <h2>Small steps, daily. Big goals, reached.</h2>
 <p className="sub">Your 10-year plan becomes a done list.</p>
 </section>

 {/* CTA */}
 <section className="site-hero small hero-gradient">
 <h2>Start today.</h2>
 <p className="sub">No card. No risk. Your first goal takes two minutes.</p>
 <div className="hero-actions">
 <button className="btn btn-primary btn-lg" onClick={() => go('signup')}>
 Start your first goal <ArrowRight size={17} />
 </button>
 </div>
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
 <li><Check size={15} /> Goals and daily check-ins</li>
 <li><Check size={15} /> Up to 10 active goals and 4 milestones per goal</li>
 <li><Check size={15} /> Break any goal into milestones with AI</li>
 <li><Check size={15} /> Morning briefings</li>
 <li><Check size={15} /> Cloud sync on all devices</li>
 <li><Check size={15} /> Export progress reports as PDF</li>
 </ul>
 <button className="btn btn-ghost btn-block" onClick={() => go('signup')}>Start free</button>
 </div>
 <div className="price-card hot">
 <h3>Pro</h3>
 <p className="price">₦3,500<span>/month</span></p>
 <ul>
 <li><Check size={15} /> <strong>Everything in Free</strong></li>
 <li><Check size={15} /> <strong>Unlimited goals and milestones</strong></li>
 <li><Check size={15} /> <strong>Deeper AI plans</strong> — the Reminder Pro model</li>
 <li><Check size={15} /> <strong>AI coaching</strong> — one win, one risk, one next step</li>
 <li><Check size={15} /> <strong>Advanced analytics</strong> — trends, streaks and monthly reports</li>
 <li><Check size={15} /> <strong>Family and team sharing</strong> — invite others to see your goals</li>
 <li><Check size={15} /> <strong>Priority backup and faster sync</strong> — for your scriptures and notes</li>
 </ul>
 <button className="btn btn-primary btn-block" onClick={() => go('signup')}>Start Pro trial</button>
 </div>
 </div>
 <p className="fine">Export progress reports as PDF is free for every user. Prices are set by the admin. Your account plan can be upgraded at any time.</p>
 </section>
 );
}

/* ---------------- FAQ ---------------- */

function Faq({ go }: { go: (r: SiteRoute) => void }) {
 const items: { q: string; a: string }[] = [
 { q: 'Who is AI Reminder for?', a: 'Anyone between 10 and 70 years old who has goals and needs a consistent reminder system. Students, workers, parents, retirees — if you want to stop forgetting, it is for you.' },
   { q: 'How much does it cost?', a: 'There is a free plan. The Free plan allows up to 10 active goals, 4 milestones per goal and 15 documents. Pro costs ₦3,500 per month. Pro adds unlimited goals and milestones, deeper AI plans from Reminder Pro, AI coaching, advanced analytics, family and team sharing, and priority backup and faster sync for scriptures and notes. Exporting progress reports as PDF is free for all users. New accounts get a 14-day free trial with no card.' },
 { q: 'Which devices does it work on?', a: 'Any phone, tablet or laptop with a browser. Sign in with your account and your goals, reminders and chat follow you everywhere.' },
 { q: 'Where is my data stored?', a: 'In the Cloudflare cloud, not on your device. Nothing is kept in the browser, so a lost or new phone does not lose your data.' },
 { q: 'I forgot my password. What do I do?', a: 'There are seven ways back in: your password, a reset code by email, a recovery question you set yourself, eight backup codes, an admin login code, an admin-set temp password, or a fresh account. On the sign-in page tap “Use a one-time code instead”, or ask the admin for help.' },
 { q: 'Can the app talk to me?', a: 'Yes. Live mode is a voice agent that follows up while you work. It pauses when you speak and keeps asking until the goal is done.' },
 { q: 'Does it work without internet?', a: 'Your reminders, goals, chat and Live mode keep working offline. New AI replies and sync resume when the connection returns.' },
 { q: 'Can I cancel anytime?', a: 'Yes. There is no contract. Your free plan stays free forever.' },
 ];
 return (
 <section className="site-text">
 <p className="eyebrow">FAQ</p>
 <h1>Frequently asked questions</h1>
 <div className="faq-list">
 {items.map((it) => (
 <details className="faq-item" key={it.q}>
 <summary>{it.q}</summary>
 <p>{it.a}</p>
 </details>
 ))}
 </div>
 <button className="btn btn-primary" onClick={() => go('signup')}>Start free <ArrowRight size={16} /></button>
 </section>
 );
}

/* ---------------- News ---------------- */

function News({ go }: { go: (r: SiteRoute) => void }) {
 const items: { date: string; title: string; text: string; isNew?: boolean }[] = [
 { date: 'January 2027', title: 'Edit past days, with an admin grant', isNew: true, text: 'Admins can grant the right to edit past streak days. When you have the right, the History page shows past days where you can mark goals as done or reopen them.' },
 { date: 'January 2027', title: 'Leaderboard menu', isNew: true, text: 'A new Leaderboard menu shows the top 10 users by goals smashed, with free and Pro badges.' },
 { date: 'January 2027', title: 'Team chat', isNew: true, text: 'A new Team chat tab lists messages between signed-in users. Online status shows who is here now, and new messages trigger an in-app note and a browser push.' },
 { date: 'January 2027', title: 'Encourage others: posts', isNew: true, text: 'The home page has a feed of goal updates and images. Sign in to post, and others can cheer on your goals.' },
 { date: 'December 2026', title: '30-day streak: ₦500 cash reward', isNew: true, text: 'Reach 30 days in a row and claim ₦500 on WhatsApp. One tap opens WhatsApp with a message ready, and you attach a screenshot of your account as proof.' },
 { date: 'December 2026', title: 'Promo codes upgrade you to Premium', isNew: true, text: 'Have a promo code? Open Settings on your free account, type the code, and your account upgrades to Premium at once. Each code works once.' },
 { date: 'December 2026', title: 'Live mode now looks like Chat', isNew: true, text: 'Live mode uses the same clean layout as the Chat page. Tap the logo to stop the voice, and speak to be answered.' },
 { date: 'December 2026', title: 'Guided tour for new members', isNew: true, text: 'New sign-ups get a short pop-up tour of the main screens. It shows once and can be skipped any time.' },
 { date: 'December 2026', title: 'Family sharing permissions', isNew: true, text: 'Family admins set what each member may do on shared goals: view, add goals, or mark done. Members you do not want can be removed.' },
 { date: 'December 2026', title: 'Seven ways back into your account', text: 'Backup codes, a recovery question, admin login codes and admin-set temp passwords join password and email reset. Locked out on one device? Get back in from any device.' },
 { date: 'December 2026', title: 'Faster AI replies', text: 'Replies now stream word by word. The first words arrive in about a second, so chat and Live mode feel instant.' },
 { date: 'December 2026', title: 'Live mode listens to you', text: 'When you speak, the AI pauses and listens. You no longer wait for it to finish a sentence you do not need.' },
 { date: 'November 2026', title: 'Milestone views for every goal', text: 'See what is done and what remains for each goal. Long dreams are broken into steps you can tick off.' },
 { date: 'November 2026', title: 'Cloud sync on every device', text: 'All data is saved in Cloudflare. Sign in on a new phone and everything is already there.' },
 ];
 return (
 <section className="site-text">
 <p className="eyebrow">News</p>
 <h1>What is new</h1>
 <div className="news-list">
 {items.map((n) => (
 <article className={`news-item ${n.isNew ? 'is-new' : ''}`} key={n.title}>
 <span className="news-date">
 {n.date}
 {n.isNew && <span className="news-badge">New</span>}
 </span>
 <h3>{n.title}</h3>
 <p>{n.text}</p>
 </article>
 ))}
 </div>
 <button className="btn btn-primary" onClick={() => go('signup')}>Try it free <ArrowRight size={16} /></button>
 </section>
 );
}

/* ---------------- Support ---------------- */

function Support() {
 const [kind, setKind] = useState<'feedback' | 'review' | 'problem'>('feedback');
 const [name, setName] = useState('');
 const [email, setEmail] = useState('');
 const [rating, setRating] = useState(0);
 const [message, setMessage] = useState('');
 const [busy, setBusy] = useState(false);
 const [done, setDone] = useState(false);
 const [error, setError] = useState('');
 // A field people cannot see. It only exists to catch bots.
 const [trap, setTrap] = useState('');

 const send = async (e: FormEvent) => {
 e.preventDefault();
 if (busy) return;
 setBusy(true);
 setError('');
 try {
 await submitSupport({ kind, message, name, email, rating, company: trap });
 setDone(true);
 setMessage('');
 setRating(0);
 } catch (err) {
 setError(err instanceof CloudError ? err.message : 'The message could not be sent. Try again.');
 } finally {
 setBusy(false);
 }
 };

 return (
 <section className="site-text center">
 <p className="eyebrow">Support</p>
 <h1>Tell us how it is going</h1>
 <p className="sub">
 Send feedback, a review, or tell us about a problem. The admin reads every message. You do not need an account.
 </p>
 <form className="support-form" onSubmit={send}>
 <div className="sr-only" aria-hidden="true">
 <label>
 Company
 <input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
 </label>
 </div>
 <div className="support-row">
 <label>
 What is this about?
 <select value={kind} onChange={(e) => setKind(e.target.value as 'feedback' | 'review' | 'problem')}>
 <option value="feedback">Feedback</option>
 <option value="review">Review</option>
 <option value="problem">A problem</option>
 </select>
 </label>
 <label>
 Your name (optional)
 <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="For example: Ada" />
 </label>
 </div>
 <label>
 Email (optional, if you want a reply)
 <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} placeholder="you@example.com" />
 </label>
 <label>
 Rating
 <span className="stars" role="group" aria-label="Rating from 1 to 5 stars">
 {[1, 2, 3, 4, 5].map((n) => (
 <button key={n} type="button" className={n <= rating ? 'on' : ''} onClick={() => setRating(n === rating ? 0 : n)} aria-label={`${n} star${n === 1 ? '' : 's'}`}>
 <Star size={22} fill="currentColor" />
 </button>
 ))}
 </span>
 </label>
 <label>
 Your message
 <textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} required placeholder="What do you like? What should we change?" />
 </label>
 {message.trim().length > 0 && message.trim().length < 15 && (
 <p className="hint-line">Write a little more. Ten words is enough.</p>
 )}
 {error && <p className="error-text">{error}</p>}
 {done && <p className="support-ok">Thank you. Your message is with the admin.</p>}
 <button type="submit" className="btn btn-primary btn-lg" disabled={busy || message.trim().length < 15}>
 {busy ? 'Sending…' : 'Send message'}
 </button>
 </form>
 <p className="sub">Need help right now? Open the FAQ, or sign in and ask the AI agent in chat.</p>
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
 <li><Check size={15} /> Milestone view for long goals</li>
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
 <>
 <NewYearBurst />
 <SiteShell route={route} go={go}>
 {route === 'home' && (<><Home go={go} /><Posts /></>)}
 {route === 'about' && <About go={go} />}
 {route === 'pricing' && <Pricing go={go} />}
 {route === 'trial' && <Trial go={go} />}
 {route === 'faq' && <Faq go={go} />}
 {route === 'news' && <News go={go} />}
 {route === 'support' && <Support />}
 </SiteShell>
 </>
 );
}

