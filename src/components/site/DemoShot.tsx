import type { CSSProperties } from 'react';
import { Check, Flame, Target, Trophy } from 'lucide-react';
import { AILogo } from '../Logo';

/**
 * A live demo card shown on the public site instead of a static screenshot.
 * It is built with HTML and CSS, so it stays sharp on every screen and never shows the old logo.
 */
const DONE = [
 { title: 'Read 20 pages', note: 'Daily goal · 7:00 AM' },
 { title: 'Workout 30 minutes', note: 'Daily goal · 6:00 PM' },
 { title: 'Drink 2 litres of water', note: 'Daily goal · all day' },
];

const REMAINING = [
 { title: 'Milestone 4: Finish the book outline', note: 'Read 30 books · 68% done' },
 { title: 'Milestone 5: Publish chapter one', note: 'Read 30 books · next up' },
];

export function DemoShot({ variant = 'dash' }: { variant?: 'dash' | 'goals' }) {
 return (
 <div className={`demo-shot ${variant === 'goals' ? 'is-goals' : ''}`} aria-label="AI Reminder demo">
 <div className="demo-head">
 <AILogo size={26} />
 <div>
 <strong>AI Reminder</strong>
 <span>Your goal agent</span>
 </div>
 <span className="demo-streak">
 <Flame size={14} />
 7 day streak
 </span>
 </div>

 <div className="demo-row">
 <div className="demo-ring" style={{ '--p': '72%' } as CSSProperties}>
 <span>72%</span>
 </div>
 <div className="demo-tally">
 <p>
 <Target size={15} /> 4 of 6 goals done today
 </p>
 <p>
 <Trophy size={15} /> 3 new badges this week
 </p>
 <p className="demo-soft">Next reminder: Evening review, 8:30 PM</p>
 </div>
 </div>

 {variant === 'dash' ? (
 <>
 <p className="demo-label">Done today</p>
 {DONE.map((g) => (
 <div className="demo-item is-done" key={g.title}>
 <span className="demo-check">
 <Check size={13} />
 </span>
 <div>
 <strong>{g.title}</strong>
 <span>{g.note}</span>
 </div>
 </div>
 ))}
 <p className="demo-label">Still to do</p>
 {REMAINING.slice(0, 1).map((g) => (
 <div className="demo-item" key={g.title}>
 <span className="demo-dot" />
 <div>
 <strong>{g.title}</strong>
 <span>{g.note}</span>
 </div>
 </div>
 ))}
 </>
 ) : (
 <>
 <p className="demo-label">Goal: Read 30 books this year</p>
 {['Milestone 1: Pick the 10 main books', 'Milestone 2: Read the first four books', 'Milestone 3: Take notes for each book'].map((m) => (
 <div className="demo-item is-done" key={m}>
 <span className="demo-check">
 <Check size={13} />
 </span>
 <div>
 <strong>{m}</strong>
 <span>Done</span>
 </div>
 </div>
 ))}
 {REMAINING.map((g) => (
 <div className="demo-item" key={g.title}>
 <span className="demo-dot" />
 <div>
 <strong>{g.title}</strong>
 <span>{g.note}</span>
 </div>
 </div>
 ))}
 <div className="demo-bar">
 <span style={{ width: '68%' }} />
 </div>
 <p className="demo-soft center">68% of the goal complete</p>
 </>
 )}
 </div>
 );
}