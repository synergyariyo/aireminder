import { useId } from 'react';

/**
 * Animated AI Reminder brand logo: an inline SVG with CSS animation.
 * No network file, no extra library: it works offline and in light and dark mode.
 * The animation is a gentle loop (orbit ring turns, sparkle breathes).
 * If the device asks for less motion, the SVG shows as a static logo.
 */
export function AILogo({ size = 32, className = '' }: { size?: number; className?: string }) {
  const raw = useId();
  const uid = raw.replace(/[^a-zA-Z0-9]/g, '');
  const grad = `ail-g-${uid}`;
  const shine = `ail-s-${uid}`;
  return (
    <svg
      className={`ai-logo ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f46e5" />
          <stop offset="0.55" stopColor="#6d5ce7" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
        <radialGradient id={shine} cx="0.3" cy="0.25" r="0.75">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="17" fill={`url(#${grad})`} />
      <circle cx="32" cy="32" r="27" fill={`url(#${shine})`} className="ai-logo-glow" />
      <g className="ai-logo-orbit">
        <circle
          cx="32"
          cy="32"
          r="21.5"
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.42"
          strokeWidth="1.8"
          strokeDasharray="30 18"
          strokeLinecap="round"
        />
        <circle cx="53.5" cy="32" r="2.6" fill="#ffffff" />
        <circle cx="10.5" cy="32" r="1.6" fill="#ffffff" fillOpacity="0.7" />
      </g>
      <g className="ai-logo-spark">
        <path
          d="M32 13 C33.5 24.6 39.4 30.5 51 32 C39.4 33.5 33.5 39.4 32 51 C30.5 39.4 24.6 33.5 13 32 C24.6 30.5 30.5 24.6 32 13 Z"
          fill="#ffffff"
        />
      </g>
    </svg>
  );
}
