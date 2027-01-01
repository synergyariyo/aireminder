import { useEffect, useState } from 'react';

export function isNewYearWindow(): boolean {
 const now = new Date();
 const start = new Date('2027-01-01T00:00:00');
 const end = new Date('2027-01-04T00:00:00');
 return now >= start && now < end;
}

const COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#22d3ee'];

export function NewYearBurst() {
 const [show, setShow] = useState(isNewYearWindow());
 useEffect(() => {
 if (!show) return;
 const t = setTimeout(() => setShow(false), 8000);
 return () => clearTimeout(t);
 }, [show]);
 if (!show) return null;
 const pieces = Array.from({ length: 60 }, (_, i) => i);
 return (
 <div className="ny-burst" aria-hidden="true">
 {pieces.map((i) => (
 <span
 key={i}
 className="ny-piece"
 style={{
 left: `${(i * 13) % 100}%`,
 background: COLORS[i % COLORS.length],
 animationDelay: `${(i % 20) * 0.1}s`,
 animationDuration: `${2 + (i % 5) * 0.4}s`,
 }}
 />
 ))}
 <div className="ny-banner">🎉 Happy New Year 2027! 🎉</div>
 <button
 className="ny-pause"
 onClick={() => setShow(false)}
 aria-label="Pause New Year animation"
 >
 Pause
 </button>
 </div>
 );
}
