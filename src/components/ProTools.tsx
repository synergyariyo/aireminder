import { useState } from 'react';
import { Flame, Lock, Minus, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { useStore } from '../store';
import { monthlyReport, streakHeatmap } from '../lib/analytics';
import { answerStreaks } from '../lib/history';
import { PRO_UPGRADE_HINT } from '../lib/plan';

/** Pro tools on the dashboard: AI coaching and advanced analytics. Free users see a lock card. */
export function ProTools() {
  const { state, isPro, askCoach, notify } = useStore();
  const [coach, setCoach] = useState('');
  const [busy, setBusy] = useState(false);

  const now = new Date();
  const months = monthlyReport(state.checkins, now, 6);
  const heat = streakHeatmap(state.checkins, now, 12);
  const streaks = answerStreaks(state.checkins, now);

  if (!isPro) {
    return (
      <section className="card pro-lock">
        <span className="pro-lock-icon">
          <Lock size={18} />
        </span>
        <div className="pro-lock-text">
          <h3>Advanced analytics and AI coaching are part of Reminder Pro</h3>
          <p className="muted">
            Pro adds trends, streak charts and monthly reports, AI coaching, and priority check-ins in Live mode. {PRO_UPGRADE_HINT}
          </p>
        </div>
        <span className="pro-tag">PRO</span>
      </section>
    );
  }

  const runCoach = async () => {
    setBusy(true);
    try {
      const text = await askCoach();
      if (!text) return;
      setCoach(text);
      notify('Your coach answered.');
    } finally {
      setBusy(false);
    }
  };

  const last = months[months.length - 1];
  const prev = months[months.length - 2];
  const diff = last && prev ? last.checkins - prev.checkins : 0;

  return (
    <div className="pro-grid">
      <section className="card">
        <div className="card-head">
          <div>
            <h3>AI coaching</h3>
            <p className="muted">One win, one risk, one clear step for today</p>
          </div>
          <span className="card-badge">
            <Sparkles size={14} /> Pro
          </span>
        </div>
        <p className="muted small coach-intro">
          Ask your coach for a short note on your progress. Live mode check-ins also come sooner on Pro.
        </p>
        <button className="btn btn-primary" onClick={() => void runCoach()} disabled={busy}>
          <Sparkles size={16} /> {busy ? 'Thinking…' : 'Coach me now'}
        </button>
        {coach && <p className="coach-msg">{coach}</p>}
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h3>Advanced analytics</h3>
            <p className="muted">Trends, streak chart and monthly reports</p>
          </div>
          <span className="card-badge">
            <Flame size={14} /> {streaks.current} day streak
          </span>
        </div>

        <div className="an-streaks">
          <div>
            <span className="muted small">Current streak</span>
            <strong>{streaks.current} day{streaks.current === 1 ? '' : 's'}</strong>
          </div>
          <div>
            <span className="muted small">Best streak</span>
            <strong>{streaks.best} day{streaks.best === 1 ? '' : 's'}</strong>
          </div>
        </div>

        <div className="an-sub">Last 12 weeks</div>
        <div className="heatmap" aria-label="Check-in chart for the last 12 weeks">
          {heat.map((d) => (
            <span
              key={d.key}
              className={`heat-cell lv-${d.level} ${d.isToday ? 'is-today' : ''} ${d.isFuture ? 'is-future' : ''}`}
              title={d.isFuture ? '' : `${d.key}: ${d.count} check-in${d.count === 1 ? '' : 's'}`}
            />
          ))}
        </div>

        <div className="an-sub">Monthly report</div>
        <div className="month-table">
          <div className="month-row month-head">
            <span>Month</span>
            <span>Check-ins</span>
            <span>Active days</span>
            <span>Done</span>
          </div>
          {months.map((m) => (
            <div key={m.key} className={`month-row ${m.key === last?.key ? 'is-now' : ''}`}>
              <span>{m.label}</span>
              <span>{m.checkins}</span>
              <span>{m.activeDays} of {m.days}</span>
              <span>{m.percent}%</span>
            </div>
          ))}
        </div>
        {last && prev && (
          <p className="an-trend">
            {diff > 0 ? <TrendingUp size={14} /> : diff < 0 ? <TrendingDown size={14} /> : <Minus size={14} />}
            {diff === 0
              ? 'Same number of check-ins as last month.'
              : diff > 0
                ? `${diff} more check-in${diff === 1 ? '' : 's'} than last month. Keep going.`
                : `${-diff} fewer check-in${diff === -1 ? '' : 's'} than last month. One small step today helps.`}
          </p>
        )}
      </section>
    </div>
  );
}
