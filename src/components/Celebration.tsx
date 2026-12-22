import { useEffect, useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import { useStore } from '../store';

const COLORS = ['#4f46e5', '#7c3aed', '#10b981', '#f59e0b', '#ec4899', '#0ea5e9', '#f43f5e'];

/** A short happy chime made with the browser audio, so no sound file is needed. */
function playChime(): void {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
    window.setTimeout(() => void ctx.close().catch(() => undefined), 1500);
  } catch {
    // Sound is a nice extra. Skip it when the browser blocks audio.
  }
}

function makePieces(seed: number) {
  return Array.from({ length: 34 }, (_, i) => {
    const r = (n: number) => {
      const x = Math.sin(seed * 9301 + i * 49297 + n * 233) * 43758.5453;
      return x - Math.floor(x);
    };
    return {
      id: i,
      left: Math.round(r(1) * 100),
      delay: Math.round(r(2) * 900),
      duration: 2200 + Math.round(r(3) * 1800),
      color: COLORS[i % COLORS.length],
      size: 6 + Math.round(r(4) * 7),
      round: r(5) > 0.5,
    };
  });
}

export function Celebration() {
  const { celebration, dismissCelebration } = useStore();
  const id = celebration ? celebration.id : '';
  const seed = useMemo(() => id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 1), [id]);
  const pieces = useMemo(() => makePieces(seed), [seed]);

  useEffect(() => {
    if (id) playChime();
  }, [id]);

  if (!celebration) return null;

  return (
    <div className="celebrate-back" role="dialog" aria-label="Celebration" onClick={dismissCelebration}>
      <div className="confetti" aria-hidden="true">
        {pieces.map((p) => (
          <span
            key={p.id}
            style={{
              left: `${p.left}%`,
              width: p.size,
              height: p.size * (p.round ? 1 : 1.8),
              background: p.color,
              borderRadius: p.round ? '50%' : '2px',
              animationDelay: `${p.delay}ms`,
              animationDuration: `${p.duration}ms`,
            }}
          />
        ))}
      </div>
      <div className="celebrate-card" onClick={(e) => e.stopPropagation()}>
        <span className="celebrate-icon">
          <Sparkles size={24} />
        </span>
        <p className="eyebrow">A win for you</p>
        <h2>{celebration.title}</h2>
        <p className="celebrate-msg">{celebration.message}</p>
        <blockquote>{celebration.verse}</blockquote>
        <button className="btn btn-primary btn-block" onClick={dismissCelebration}>
          Keep going
        </button>
      </div>
    </div>
  );
}
