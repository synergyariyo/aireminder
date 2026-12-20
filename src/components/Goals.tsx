import { useState } from 'react';
import { Archive, ArchiveRestore, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { useStore, type GoalInput } from '../store';
import { goalProgress, milestoneProgress } from '../lib/calc';
import { CADENCE_LABEL, CADENCE_SPAN, CATEGORY_COLORS } from '../lib/util';
import type { Cadence, Goal } from '../types';
import { GoalModal } from './GoalModal';

type Filter = 'all' | Cadence | 'archived';

const FILTERS: { id: Filter; label: string }[] = [
 { id: 'all', label: 'All' },
 { id: 'daily', label: 'Daily' },
 { id: 'weekly', label: 'Weekly' },
 { id: 'monthly', label: 'Monthly' },
 { id: 'yearly', label: 'Yearly' },
 { id: 'every10years', label: '10-year' },
 { id: 'custom', label: 'Custom' },
 { id: 'once', label: 'One-time' },
 { id: 'archived', label: 'Archived' },
];

export function Goals() {
 const { state, addGoal, updateGoal, archiveGoal, removeGoal, toggleCheckin, toggleMilestone, notify } = useStore();
 const [filter, setFilter] = useState<Filter>('all');
 const [modal, setModal] = useState<{ open: boolean; goal?: Goal }>({ open: false });
 const [openMilestones, setOpenMilestones] = useState<Record<string, boolean>>({});

  const now = new Date();
  const { goals, checkins } = state;

   const counts: Record<Filter, number> = {
 all: goals.filter((g) => !g.archived).length,
 daily: goals.filter((g) => !g.archived && g.cadence === 'daily').length,
 weekly: goals.filter((g) => !g.archived && g.cadence === 'weekly').length,
 monthly: goals.filter((g) => !g.archived && g.cadence === 'monthly').length,
 yearly: goals.filter((g) => !g.archived && g.cadence === 'yearly').length,
 every10years: goals.filter((g) => !g.archived && g.cadence === 'every10years').length,
 custom: goals.filter((g) => !g.archived && g.cadence === 'custom').length,
 once: goals.filter((g) => !g.archived && g.cadence === 'once').length,
 archived: goals.filter((g) => g.archived).length,
 };

  const shown = goals.filter((g) => {
    if (filter === 'archived') return !!g.archived;
    if (g.archived) return false;
    return filter === 'all' || g.cadence === filter;
  });

  const handleSave = (input: GoalInput, id?: string) => {
     if (id) {
 updateGoal(id, {
 title: input.title,
 notes: input.notes,
 category: input.category,
 cadence: input.cadence,
 targetDate: input.targetDate,
 targetTime: input.targetTime,
 intervalDays: input.intervalDays,
 });
 notify('Goal updated.');
    } else {
      addGoal(input);
      notify(`Goal added: ${input.title}`);
    }
    setModal({ open: false });
  };

  const check = (g: Goal) => {
    const res = toggleCheckin(g.id);
    notify(res === 'added' ? `Done: ${g.title}` : `Marked as not done: ${g.title}`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Your plan</p>
          <h1>Goals</h1>
          <p className="sub">Define what matters. Check it off. Watch the progress grow.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-primary" onClick={() => setModal({ open: true })}>
            <Plus size={16} /> New goal
          </button>
        </div>
      </div>

      <div className="chips filter-chips">
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip ${filter === f.id ? 'active' : ''}`} onClick={() => setFilter(f.id)}>
            {f.label}
            <span className="chip-count">{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="card empty-card">
          <p>
            {filter === 'archived'
              ? 'No archived goals.'
              : filter === 'all'
                ? 'No goals yet. Create your first goal and start building the habit.'
                : `No ${filter === 'once' ? 'one-time' : filter} goals yet.`}
          </p>
          {filter !== 'archived' && (
            <button className="btn btn-primary" onClick={() => setModal({ open: true })}>
              <Plus size={16} /> New goal
            </button>
          )}
        </div>
      ) : (
        <div className="goal-grid">
          {shown.map((g) => {
            const p = goalProgress(g, checkins, now);
            const color = CATEGORY_COLORS[g.category];
            return (
              <article key={g.id} className="card goal-card">
                <div className="goal-top">
                  <span className="cat-pill" style={{ color, background: `${color}14` }}>
                    <span className="cat-dot" style={{ background: color }} />
                    {g.category}
                  </span>
                  <div className="goal-tools">
                    {!g.archived && (
                      <>
                        <button className="icon-btn" title="Edit goal" onClick={() => setModal({ open: true, goal: g })}>
                          <Pencil size={15} />
                        </button>
                        <button
                          className="icon-btn"
                          title="Archive goal"
                          onClick={() => {
                            archiveGoal(g.id, true);
                            notify('Goal archived.');
                          }}
                        >
                          <Archive size={15} />
                        </button>
                      </>
                    )}
                    {g.archived && (
                      <>
                        <button
                          className="icon-btn"
                          title="Restore goal"
                          onClick={() => {
                            archiveGoal(g.id, false);
                            notify('Goal restored.');
                          }}
                        >
                          <ArchiveRestore size={15} />
                        </button>
                        <button
                          className="icon-btn danger"
                          title="Delete forever"
                          onClick={() => {
                            if (window.confirm(`Delete "${g.title}" and its history forever?`)) {
                              removeGoal(g.id);
                              notify('Goal deleted.');
                            }
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <h3 className="goal-title">{g.title}</h3>
                {g.notes && <p className="goal-notes">{g.notes}</p>}

                <div className="goal-progress">
                  <div className="prog-top">
                    <span className="muted small">{CADENCE_LABEL[g.cadence]}</span>
                    <strong className="small">{p.percent}%</strong>
                  </div>
                  <div className="bar">
                    <div className="bar-fill" style={{ width: `${p.percent}%`, background: color }} />
                  </div>
                   <span className="muted small">
 {g.cadence === 'daily' && `${p.streak} day streak · `}
 {g.targetDate && `Due ${g.targetDate}${g.targetTime ? ' ' + g.targetTime : ''} · `}
 {p.total} check-in{p.total === 1 ? '' : 's'} total
 </span>
                </div>

                 {(g.milestones?.length || 0) > 0 && (
 <div className="goal-milestones">
 <button
 type="button"
 className="milestones-head"
 onClick={() => setOpenMilestones((o) => ({ ...o, [g.id]: !o[g.id] }))}
 >
 <span className="muted small">Milestones · {milestoneProgress(g).done} of {milestoneProgress(g).total} done</span>
 <div className="bar slim">
 <div className="bar-fill" style={{ width: `${milestoneProgress(g).percent}%`, background: color }} />
 </div>
 <span className="muted small">{openMilestones[g.id] ? 'Hide' : 'Show'}</span>
 </button>
 {openMilestones[g.id] && (
 <ul className="milestone-list">
 {g.milestones!.map((m) => (
 <li key={m.id}>
 <button type="button" className={`milestone ${m.done ? 'is-done' : ''}`} onClick={() => toggleMilestone(g.id, m.id)}>
 <span className="milestone-box">{m.done ? <Check size={12} /> : null}</span>
 {m.title}
 </button>
 </li>
 ))}
 </ul>
 )}
 </div>
 )}

 {!g.archived && (
 <button className={`btn btn-block ${p.doneToday ? 'btn-done' : 'btn-soft'}`} onClick={() => check(g)}>
 <Check size={16} />
 {p.doneToday ? 'Done' : `Mark done ${CADENCE_SPAN[g.cadence] || 'now'}`}
 </button>
 )}
 </article>
            );
          })}
        </div>
      )}

      {modal.open && <GoalModal goal={modal.goal} onClose={() => setModal({ open: false })} onSave={handleSave} />}
    </div>
  );
}
