import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';

/** One stop on the guided tour. */
interface Step {
 title: string;
 body: string;
}

const STEPS: Step[] = [
 { title: 'Welcome to AI Reminder', body: 'This short tour shows the main parts of the app. You can stop any time with "Skip tour".' },
 { title: 'Dashboard', body: 'Your day starts here. See today, your streak, and quick actions like "Coach me now".' },
 { title: 'Goals', body: 'Add a goal with a repeat: daily, weekly, or one time. Mark a goal done with one tap.' },
 { title: 'Chat with Reminder', body: 'Talk to your AI assistant. Ask for a plan, or use the mic to speak.' },
 { title: 'Rewards', body: 'Keep a daily streak. Reach 30 days and claim a ₦500 reward on WhatsApp.' },
 { title: 'Live mode', body: 'Press the Live button to talk with your hands free. The microphone stays on while Live mode is open.' },
 { title: 'Settings', body: 'Set your voice, family sharing, and backup. Click your name or picture to open it.' },
];

/**
 * A pop-up guided tour for new sign-ups. It shows once per account.
 * The "seen" flag is saved in the cloud with the account settings.
 */
export function OnboardingTour({
 onDone,
 onGo,
}: {
 /** Mark the tour as seen (saved in the cloud). */
 onDone: () => void;
 /** Jump to a tab of the app when the tour reaches that step. */
 onGo: (tab: 'dashboard' | 'goals' | 'chat' | 'rewards' | 'settings') => void;
}) {
 const [step, setStep] = useState(0);
 const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

 const gotoTab = (tab: 'dashboard' | 'goals' | 'chat' | 'rewards' | 'settings') => {
 onGo(tab);
 };

 useEffect(() => {
 // Put the pop-up near the part of the screen it talks about.
 const s = STEPS[step];
 let target: Element | null = null;
 if (s.title.startsWith('Dashboard')) target = document.querySelector('.tab-dashboard, [data-tab="dashboard"]');
 if (s.title === 'Goals') target = document.querySelector('[data-tab="goals"]');
 if (s.title.startsWith('Chat')) target = document.querySelector('[data-tab="chat"]');
 if (s.title === 'Rewards') target = document.querySelector('[data-tab="rewards"]');
 if (s.title === 'Settings') target = document.querySelector('.side-user, [data-tab="settings"]');
 if (s.title.startsWith('Live')) target = document.querySelector('.fab-live, .menu-live');
 if (target) {
 const r = target.getBoundingClientRect();
 const left = Math.min(Math.max(12, r.left), Math.max(12, window.innerWidth - 360));
 const top = Math.min(Math.max(12, r.bottom + 10), Math.max(12, window.innerHeight - 260));
 setPos({ left, top });
 return;
 }
 setPos({ left: Math.max(12, (window.innerWidth - 340) / 2), top: Math.max(12, (window.innerHeight - 240) / 2) });
 }, [step]);

 const last = step === STEPS.length - 1;
 const next = () => {
 const s = STEPS[step];
 if (s.title === 'Goals') gotoTab('goals');
 if (s.title.startsWith('Chat')) gotoTab('chat');
 if (s.title === 'Rewards') gotoTab('rewards');
 if (s.title === 'Settings') gotoTab('settings');
 if (last) {
 onDone();
 return;
 }
 setStep((n) => n + 1);
 };

 return (
 <div className="tour-back" role="dialog" aria-label="App tour">
 <div
 className="tour-card"
 style={pos ? { left: pos.left, top: pos.top } : undefined}
 >
 <div className="tour-head">
 <span className="tour-icon">
 <Sparkles size={15} />
 </span>
 <strong>
 {step + 1} of {STEPS.length} · {STEPS[step].title}
 </strong>
 </div>
 <p>{STEPS[step].body}</p>
 <div className="tour-actions">
 <button className="btn btn-ghost" onClick={onDone}>
 Skip tour
 </button>
 <div className="tour-nav">
 {step > 0 && (
 <button className="icon-btn" onClick={() => setStep((n) => n - 1)} aria-label="Back">
 <ArrowLeft size={16} />
 </button>
 )}
 <button className="btn btn-primary" onClick={next}>
 {last ? 'Start using the app' : 'Next'} <ArrowRight size={15} />
 </button>
 </div>
 </div>
 <div className="tour-dots">
 {STEPS.map((_, i) => (
 <span key={i} className={`tour-dot ${i === step ? 'is-on' : ''}`} />
 ))}
 </div>
 </div>
 </div>
 );
}
