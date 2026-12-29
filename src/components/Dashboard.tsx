import { useState } from 'react';
import { CalendarCheck, Check, Download, Flame, MessageCircle, Plus, Sparkles, Target, TrendingUp } from 'lucide-react';
import { useStore } from '../store';
import { buildReport, dayStreak, goalProgress, todayItems, weekCheckinCount, weeklyItems, type RangeKey } from '../lib/calc';
import { addDays, dayKey, fmtLongDate, greeting } from '../lib/date';
import { downloadReportPdf } from '../lib/pdf';
import { answerStreaks } from '../lib/history';
import { CADENCE_LABEL, CATEGORY_COLORS, TIME_SLOT_LABEL, goalTimeOfDay } from '../lib/util';
import type { Category, Goal } from '../types';
import { GoalModal } from './GoalModal';
import { ProTools } from './ProTools';

const TEMPLATES: { title: string; category: Category; cadence: Goal['cadence'] }[] = [
  { title: 'Pray and read my Bible', category: 'Faith', cadence: 'daily' },
  { title: 'Exercise for 30 minutes', category: 'Health', cadence: 'daily' },
  { title: 'Read 10 pages', category: 'Learning', cadence: 'daily' },
  { title: 'Review business numbers', category: 'Business', cadence: 'weekly' },
];

const RANGES: { id: RangeKey; label: string }[] = [
  { id: '30m', label: 'Last 30 minutes' },
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '14d', label: 'Last 14 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '1y', label: 'Last 1 year' },
  { id: '10y', label: 'Last 10 years' },
  { id: 'all', label: 'Unlimited / All time' },
  { id: 'custom', label: 'Custom date range' },
];

export function Dashboard({ onOpenChat }: { onOpenChat: () => void }) {
  const { state, addGoal, toggleCheckin, runBriefing, notify } = useStore();
  const [showAdd, setShowAdd] = useState(false);
  const [range, setRange] = useState<RangeKey>('14d');
  const [customStart, setCustomStart] = useState(() => dayKey(addDays(new Date(), -6)));
  const [customEnd, setCustomEnd] = useState(() => dayKey(new Date()));

  const now = new Date();
  const { goals, checkins, settings } = state;
  const active = goals.filter((g) => !g.archived);
  const today = todayItems(goals, checkins, now);
  const doneToday = today.filter((t) => t.done).length;
  const pct = today.length ? Math.round((doneToday / today.length) * 100) : 0;
  const streak = dayStreak(checkins, now);
  const weekCount = weekCheckinCount(checkins, now);
  const weekly = weeklyItems(goals, checkins, now);
  const report = buildReport(goals, checkins, now, range, customStart, customEnd);
  const maxAct = Math.max(1, ...report.buckets.map((a) => a.count));
  const progressList = active
    .map((g) => ({ goal: g, p: goalProgress(g, checkins, now) }))
    .sort((a, b) => b.p.percent - a.p.percent);
  const name = settings.name.trim();

  const handleToggle = (goalId: string) => {
    const item = today.find((t) => t.goal.id === goalId);
    const res = toggleCheckin(goalId);
    if (res === 'added') {
      if (item && !item.done && doneToday + 1 === today.length) {
        notify('All goals for today are done. Great work!');
      }
    }
  };

  // Free for every user: save the dashboard report as a PDF file.
  const handleExportPdf = () => {
    const rangeLabel = range === 'custom'
      ? `${customStart || '…'} to ${customEnd || '…'}`
      : RANGES.find((r) => r.id === range)?.label || range;
    downloadReportPdf({
      name,
      generatedAt: now,
      rangeLabel,
      total: report.total,
      activeDays: report.activeDays,
      topGoal: report.topGoal ? report.topGoal.title : 'None yet',
      topGoalCount: report.topGoal ? report.topGoal.count : 0,
      currentStreak: streak,
      bestStreak: answerStreaks(checkins, now).best,
      weekCount,
      activeCount: active.length,
      doneToday,
      totalToday: today.length,
      buckets: report.buckets.map((b) => ({ key: b.key, label: b.label, count: b.count, isNow: b.isNow })),
      goals: progressList.map(({ goal, p }) => ({ title: goal.title, percent: p.percent })),
      today: today.map((t) => ({ title: t.goal.title, done: t.done })),
    });
    notify('PDF report saved to your downloads.');
  };

  const R = 26;
  const C = 2 * Math.PI * R;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">{fmtLongDate(now)}</p>
          <h1>
            {greeting(now)}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="sub">Here is your progress today. Small steps every day add up.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-soft" onClick={handleExportPdf} title="Download this report as a PDF file. Free for all users.">
            <Download size={16} /> Export PDF
          </button>
          <button className="btn btn-ghost" onClick={() => setShowAdd(true)}>
            <Plus size={16} /> New goal
          </button>
          <button className="btn btn-primary" onClick={() => void runBriefing(false)}>
            <Sparkles size={16} /> Start my day
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="card stat">
          <svg className="ring" width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
            <circle cx="36" cy="36" r={R} className="ring-bg" />
            <circle cx="36" cy="36" r={R} className="ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} />
            <text x="36" y="41" textAnchor="middle" className="ring-text">
              {pct}%
            </text>
          </svg>
          <div>
            <span className="stat-label">Today&apos;s progress</span>
            <strong className="stat-value">
              {doneToday} of {today.length} done
            </strong>
            <span className="stat-sub">{today.length ? 'Keep going. You are close.' : 'Add a goal to start.'}</span>
          </div>
        </div>

        <div className="card stat">
          <span className="stat-icon is-orange">
            <Flame size={20} />
          </span>
          <div>
            <span className="stat-label">Current streak</span>
            <strong className="stat-value">
              {streak} day{streak === 1 ? '' : 's'}
            </strong>
            <span className="stat-sub">{streak > 0 ? 'Do not break the chain.' : 'Check off a goal today.'}</span>
          </div>
        </div>

        <div className="card stat">
          <span className="stat-icon is-indigo">
            <Target size={20} />
          </span>
          <div>
            <span className="stat-label">Active goals</span>
            <strong className="stat-value">{active.length}</strong>
            <span className="stat-sub">
              {active.filter((g) => g.cadence === 'daily').length} daily · {weekly.length} weekly
            </span>
          </div>
        </div>

        <div className="card stat">
          <span className="stat-icon is-green">
            <CalendarCheck size={20} />
          </span>
          <div>
            <span className="stat-label">This week</span>
            <strong className="stat-value">
              {weekCount} check-in{weekCount === 1 ? '' : 's'}
            </strong>
            <span className="stat-sub">Resets on Monday.</span>
          </div>
        </div>
      </div>

      {active.length === 0 ? (
        <div className="card hero-empty">
          <div className="hero-mark">
            <Sparkles size={24} />
          </div>
          <h2>Let&apos;s set your first goal</h2>
          <p>Pick a goal below, or write your own. Your AI agent will remind you, track your progress, and plan your day with you.</p>
          <div className="chips center">
            {TEMPLATES.map((t) => (
              <button
                key={t.title}
                className="chip"
                onClick={() => {
                  if (addGoal(t)) notify(`Goal added: ${t.title}`);
                }}
              >
                <Plus size={14} /> {t.title}
              </button>
            ))}
          </div>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={() => setShowAdd(true)}>
              <Plus size={16} /> Create my own goal
            </button>
            <button className="btn btn-soft" onClick={onOpenChat}>
              <MessageCircle size={16} /> Ask the agent
            </button>
          </div>
        </div>
      ) : (
        <div className="dash-grid">
          <div className="dash-col">
            <section className="card">
              <div className="card-head">
                <div>
                  <h3>Today&apos;s focus</h3>
                  <p className="muted">
                    {doneToday} of {today.length} done
                  </p>
                </div>
                <button className="icon-btn soft" onClick={() => setShowAdd(true)} aria-label="Add goal">
                  <Plus size={18} />
                </button>
              </div>

              {today.length === 0 ? (
                <p className="empty-note">Nothing planned for today. Add a daily goal, or ask your agent to plan your day.</p>
              ) : (
                <div className="tasks">
                  {today.map((t) => (
                    <button key={t.goal.id} className={`task ${t.done ? 'is-done' : ''}`} onClick={() => handleToggle(t.goal.id)}>
                      <span className="task-check">{t.done && <Check size={14} />}</span>
                      <span className="task-body">
                        <span className="task-title">{t.goal.title}</span>
                        <span className="task-meta">
                          <span className="cat-dot" style={{ background: CATEGORY_COLORS[t.goal.category] }} />
                          {TIME_SLOT_LABEL[goalTimeOfDay(t.goal)]} · {t.goal.category} · {CADENCE_LABEL[t.goal.cadence]}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <h3>Today&apos;s forecast &amp; reports</h3>
                  <p className="muted">Check-ins over the time you pick</p>
                </div>
                <span className="card-badge">
                  <TrendingUp size={14} /> {weekCount} this week
                </span>
              </div>

              <div className="report-controls">
                <label className="report-field">
                  <span>Time range</span>
                  <select value={range} onChange={(e) => setRange(e.target.value as RangeKey)} aria-label="Report time range">
                    {RANGES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
                {range === 'custom' && (
                  <>
                    <label className="report-field">
                      <span>Start date</span>
                      <input type="date" value={customStart} max={customEnd || undefined} onChange={(e) => setCustomStart(e.target.value)} />
                    </label>
                    <label className="report-field">
                      <span>End date</span>
                      <input type="date" value={customEnd} min={customStart || undefined} onChange={(e) => setCustomEnd(e.target.value)} />
                    </label>
                  </>
                )}
              </div>

              <div className="report-stats">
                <div>
                  <span>Check-ins</span>
                  <strong>{report.total}</strong>
                </div>
                <div>
                  <span>Active days</span>
                  <strong>{report.activeDays}</strong>
                </div>
                <div className="report-top">
                  <span>Top goal</span>
                  <strong>{report.topGoal ? report.topGoal.title : 'None yet'}</strong>
                </div>
              </div>

              {report.buckets.length === 0 ? (
                <p className="empty-note">Pick a start date on or before the end date.</p>
              ) : (
                <div className="chart">
                  {report.buckets.map((a) => (
                    <div key={a.key} className="chart-col" title={`${a.key}: ${a.count} check-in${a.count === 1 ? '' : 's'}`}>
                      <div className="chart-track">
                        <div
                          className={`chart-bar ${a.isNow ? 'is-today' : ''} ${a.count ? '' : 'is-zero'}`}
                          style={{ height: `${a.count ? Math.max(10, (a.count / maxAct) * 100) : 4}%` }}
                        />
                      </div>
                      <span className={`chart-label ${a.isNow ? 'is-today' : ''}`}>{a.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="dash-col">
            <section className="card">
              <div className="card-head">
                <div>
                  <h3>This week</h3>
                  <p className="muted">Weekly goals</p>
                </div>
              </div>
              {weekly.length === 0 ? (
                <p className="empty-note">No weekly goals yet.</p>
              ) : (
                <div className="tasks">
                  {weekly.map((w) => (
                    <button key={w.goal.id} className={`task ${w.done ? 'is-done' : ''}`} onClick={() => toggleCheckin(w.goal.id)}>
                      <span className="task-check">{w.done && <Check size={14} />}</span>
                      <span className="task-body">
                        <span className="task-title">{w.goal.title}</span>
                        <span className="task-meta">
                          <span className="cat-dot" style={{ background: CATEGORY_COLORS[w.goal.category] }} />
                          {w.goal.category} · Every week
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <h3>Progress by goal</h3>
                  <p className="muted">All active goals</p>
                </div>
              </div>
              {progressList.length === 0 ? (
                <p className="empty-note">Add a goal to see its progress.</p>
              ) : (
                <div className="prog-list">
                  {progressList.map(({ goal, p }) => (
                    <div key={goal.id} className="prog">
                      <div className="prog-top">
                        <span className="prog-title">
                          <span className="cat-dot" style={{ background: CATEGORY_COLORS[goal.category] }} />
                          {goal.title}
                        </span>
                        <strong>{p.percent}%</strong>
                      </div>
                      <div className="bar">
                        <div className="bar-fill" style={{ width: `${p.percent}%`, background: CATEGORY_COLORS[goal.category] }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      <ProTools onOpenChat={onOpenChat} />

      {showAdd && <GoalModal onClose={() => setShowAdd(false)} onSave={(input) => { if (addGoal(input)) { setShowAdd(false); notify(`Goal added: ${input.title}`); } }} />}
    </div>
  );
}
