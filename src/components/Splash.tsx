import { useEffect, useState } from 'react';
import { AILogo } from './Logo';

/**
 * Phone launch animation. It shows the animated brand logo for a moment when the app opens,
 * then fades away. It shows only on phone-sized screens.
 */
export function SplashScreen() {
  const [show, setShow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches);
  const [leave, setLeave] = useState(false);

  useEffect(() => {
    if (!show) return;
    const t1 = window.setTimeout(() => setLeave(true), 1250);
    const t2 = window.setTimeout(() => setShow(false), 1700);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [show]);

  if (!show) return null;

  return (
    <div className={`splash ${leave ? 'is-leaving' : ''}`} aria-hidden="true">
      <div className="splash-logo">
        <AILogo size={96} />
      </div>
      <strong className="splash-name">AI Reminder</strong>
      <span className="splash-tag">Your goal agent</span>
    </div>
  );
}
