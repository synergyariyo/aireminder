import { useEffect, useState } from 'react';
import { CalendarCheck, CheckCircle2, Flame, Send, Trophy } from 'lucide-react';
import { useStore } from '../store';
import { dayKey } from '../lib/date';
import { loadReminderHistory, type SentReminder } from '../lib/cloud';
import { answerStreaks, buildHistoryDays } from '../lib/history';

const MAX_DAYS = 60;

export function HistoryPage() {
  const { state, user, togglePastCheckin } = useStore();
  const [sent, setSent] = useState<SentReminder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const now = new Date();
  const { goals, checkins } = state;

  useEffect(() => {
    let alive = true;
    loadReminderHistory()
      .then((list) => {
        if (alive) setSent(list);
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const streak = answerStreaks(checkins, now);
  const answeredCount = new Set(checkins.map((c) => `${c.goalId}|${c.date}`)).size;
  const allDays = buildHistoryDays(sent, goals, checkins, now);
  const days = allDays.slice(0, MAX_DAYS);
 const today = dayKey(new Date());
 const canEditPast = !!user?.canEditPastStreaks;
 const pastDays = allDays.filter((d) => d.date < today).map((d) => d.date);

  return (
    <div className="page history-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">History</p>
          <h1>Reminder history</h1>
          <p className="sub">See which reminders were sent and which goals you answered.</p>
        </div>
      </div>

      <div className="stats">
        <div className="card stat">
          <span className="stat-icon is-orange">
            <Flame size={20} />
          </span>
          <div>
            <span className="stat-label">Current streak</span>
            <strong className="stat-value">
              {streak.current} day{streak.current === 1 ? '' : 's'}
            </strong>
            <span className="stat-sub">{streak.current > 0 ? 'Answer one goal today to keep it.' : 'Answer a goal today to start.'}</span>
          </div>
        </div>

        <div className="card stat">
          <span className="stat-icon is-indigo">
            <Trophy size={20} />
          </span>
          <div>
            <span className="stat-label">Best streak</span>
            <strong className="stat-value">
              {streak.best} day{streak.best === 1 ? '' : 's'}
            </strong>
            <span className="stat-sub">Your longest run of days with answers.</span>
          </div>
        </div>

        <div className="card stat">
          <span className="stat-icon is-green">
            <Send size={20} />
          </span>
          <div>
            <span className="stat-label">Reminders sent</span>
            <strong className="stat-value">{sent.length}</strong>
            <span className="stat-sub">Reminders at a set time for your goals.</span>
          </div>
        </div>

        <div className="card stat">
          <span className="stat-icon is-indigo">
            <CalendarCheck size={20} />
          </span>
          <div>
            <span className="stat-label">Goals answered</span>
            <strong className="stat-value">{answeredCount}</strong>
            <span className="stat-sub">Goals you marked as done.</span>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h3>Sent reminders and answers</h3>
            <p className="muted">Newest first. Each reminder shows if you answered it.</p>
          </div>
        </div>

        {!loaded ? (
          <p className="empty-note">Loading your history…</p>
        ) : days.length === 0 ? (
          <p className="empty-note">
            No history yet. Add a time to a goal and Reminder will log each reminder here. Mark a goal as done and it shows here too.
          </p>
        ) : (
          <div className="hist-days">
            {days.map((day) => (
              <div key={day.date} className="hist-day">
                <div className="hist-day-head">
                  <strong>{day.label}</strong>
                  <span className="muted small">{day.date}</span>
                </div>
                <div className="hist-rows">
                  {day.rows.map((row) => (
                    <div key={row.key} className="hist-row">
                      <span className={`hist-icon ${row.reminded && !row.answered ? 'is-miss' : 'is-ok'}`}>
                        {row.reminded ? <Send size={14} /> : <CheckCircle2 size={15} />}
                      </span>
                      <span className="hist-main">
                        <span className="hist-title">{row.title}</span>
                        <span className="hist-meta">
                          {row.reminded
                            ? `Reminder sent${row.time ? ` at ${row.time}` : ''}`
                            : `Goal answered${row.time ? ` at ${row.time}` : ''}`}
                        </span>
                      </span>
                      <span className={`hist-tag ${row.answered ? 'is-ok' : 'is-miss'}`}>
                        {row.answered ? 'Answered' : 'Not answered'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {allDays.length > MAX_DAYS && <p className="empty-note">Showing the last {MAX_DAYS} days.</p>}
 </section>

 {canEditPast && (
 <section className="card">
 <div className="card-head">
 <div>
 <h3>Edit past days</h3>
 <p className="muted">You can mark any goal as done on a past day. This adds to your streak and history.</p>
 </div>
 </div>
 {pastDays.length === 0 ? (
 <p className="empty-note">No past days to edit.</p>
 ) : (
 <div className="hist-days">
 {pastDays.map((date) => (
 <div key={date} className="hist-day">
 <div className="hist-day-head">
 <strong>{date}</strong>
 <span className="muted small">{date}</span>
 </div>
 <div className="hist-rows">
 {state.goals.map((g) => {
 const done = checkins.some((c) => c.goalId === g.id && c.date === date);
 return (
 <div key={g.id} className="hist-row">
 <span className={`hist-icon ${done ? 'is-ok' : ''}`}>
 {done ? <CheckCircle2 size={15} /> : <CalendarCheck size={14} />}
 </span>
 <span className="hist-main">
 <span className="hist-title">{g.title}</span>
 <span className="hist-meta">{g.timeOfDay}</span>
 </span>
 <label className="hist-tag">
 <input
 type="checkbox"
 checked={done}
 onChange={() => { void togglePastCheckin(g.id, date); }}
 />
 </label>
 </div>
 );
 })}
 </div>
 </div>
 ))}
 </div>
 )}
 </section>
 )}

 </div>
 );
}
