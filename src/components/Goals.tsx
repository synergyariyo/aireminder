import { useEffect, useRef, useState } from 'react';
 import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Check, GripVertical, Lock, Mic, MicOff, Pencil, Plus, Search, Sparkles, Trash2, Users, X } from 'lucide-react';
import { createRecognizer, type Recognizer } from '../lib/speech';
import { useStore, type GoalInput } from '../store';
import { goalProgress, milestoneProgress } from '../lib/calc';
import { loadSharing, type SharedBoard } from '../lib/cloud';
import { FREE_GOAL_LIMIT, FREE_MILESTONE_LIMIT, PRO_UPGRADE_HINT } from '../lib/plan';
import { CADENCE_LABEL, CADENCE_SPAN, CATEGORY_COLORS, TIME_SLOT_LABEL, TIME_SLOT_ORDER, goalTimeOfDay } from '../lib/util';
import type { Cadence, Goal, TimeSlot } from '../types';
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
 const { state, isPro, addGoal, updateGoal, reorderGoals, archiveGoal, removeGoal, mergeGoals, toggleCheckin, toggleMilestone, addMilestone, removeMilestone, renameMilestone, moveMilestone, autoMilestones, notify } = useStore();
 const [boards, setBoards] = useState<SharedBoard[]>([]);
 const [filter, setFilter] = useState<Filter>('all');
 const [modal, setModal] = useState<{ open: boolean; goal?: Goal }>({ open: false });
 const [openMilestones, setOpenMilestones] = useState<Record<string, boolean>>({});
 const [newMilestone, setNewMilestone] = useState<Record<string, string>>({});
 const [busyMilestone, setBusyMilestone] = useState<string | null>(null);
 const [editMilestone, setEditMilestone] = useState<{ goalId: string; id: string; title: string } | null>(null);
 const [query, setQuery] = useState('');
 const [listening, setListening] = useState(false);
 const [dragId, setDragId] = useState<string | null>(null);
 const [overId, setOverId] = useState<string | null>(null);
 const recRef = useRef<Recognizer | null>(null);

 useEffect(() => () => recRef.current?.stop(), []);

 // Goals that family members or teammates share with this account (read only).
 useEffect(() => {
 let alive = true;
 loadSharing()
 .then((d) => {
 if (alive) setBoards(d.joined.filter((b) => b.goals.length > 0));
 })
 .catch(() => undefined);
 return () => {
 alive = false;
 };
 }, [state.checkins.length]);

 const atGoalLimit = !isPro && countsAll(state.goals) >= FREE_GOAL_LIMIT;
 const openNewGoal = () => {
 if (atGoalLimit) {
 notify(`The Free plan allows up to ${FREE_GOAL_LIMIT} active goals. Upgrade to Pro for unlimited goals. ${PRO_UPGRADE_HINT}`);
 return;
 }
 setModal({ open: true });
 };

 const toggleMic = () => {
   if (listening) {
     recRef.current?.stop();
     setListening(false);
     return;
   }
   if (!recRef.current) {
     recRef.current = createRecognizer({
       onFinal: (t) => setQuery((prev) => (prev ? prev + ' ' : '') + t),
       onListeningChange: setListening,
       onError: () => notify('Microphone is blocked. Allow it in your browser settings.'),
     });
   }
   if (!recRef.current.supported) {
     notify('Voice input is not supported in this browser. Use Chrome, Edge or Safari, or type your search.');
     return;
   }
   recRef.current.start();
 };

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

  const q = query.trim().toLowerCase();
  const matchesQuery = (g: Goal) =>
    !q ||
    g.title.toLowerCase().includes(q) ||
    (g.notes || '').toLowerCase().includes(q) ||
    g.category.toLowerCase().includes(q);

  const shown = goals.filter((g) => {
    if (!matchesQuery(g)) return false;
    if (filter === 'archived') return !!g.archived;
    if (g.archived) return false;
    return filter === 'all' || g.cadence === filter;
  });

  // Active goals grouped by part of the day. Empty sections are hidden.
  const sections: { slot: TimeSlot; list: Goal[] }[] = TIME_SLOT_ORDER.map((slot) => ({
    slot,
    list: shown.filter((g) => !g.archived && goalTimeOfDay(g) === slot),
  })).filter((s) => s.list.length > 0);

  const archivedShown = shown.filter((g) => g.archived);

  const slotIds = (slot: TimeSlot) => shown.filter((g) => !g.archived && goalTimeOfDay(g) === slot).map((g) => g.id);

  const move = (g: Goal, dir: -1 | 1) => {
    const ids = slotIds(goalTimeOfDay(g));
    const i = ids.indexOf(g.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorderGoals(ids);
  };

  const dropOn = (target: Goal) => {
    const id = dragId;
    setDragId(null);
    setOverId(null);
    if (!id || id === target.id) return;
    if (goalTimeOfDay(target) !== goalTimeOfDay(shown.find((g) => g.id === id) || target)) return;
    const ids = slotIds(goalTimeOfDay(target));
    const from = ids.indexOf(id);
    if (from < 0) return;
    ids.splice(from, 1);
    const at = ids.indexOf(target.id);
    if (at < 0) return;
    ids.splice(at, 0, id);
    reorderGoals(ids);
  };

  const handleSave = (input: GoalInput, id?: string) => {
     if (id) {
 updateGoal(id, {
 title: input.title,
 notes: input.notes,
 category: input.category,
 cadence: input.cadence,
 timeOfDay: input.timeOfDay,
 targetDate: input.targetDate,
 targetTime: input.targetTime,
 intervalDays: input.intervalDays,
 });
 notify('Goal updated.');
    } else {
      if (!addGoal(input)) return;
      notify(`Goal added: ${input.title}`);
    }
    setModal({ open: false });
  };

  const check = (g: Goal) => {
    const res = toggleCheckin(g.id);
    notify(res === 'added' ? `Done: ${g.title}` : `Marked as not done: ${g.title}`);
  };

  const saveMilestoneEdit = (goalId: string) => {
    if (!editMilestone) return;
    const t = editMilestone.title.trim();
    if (!t) return;
    renameMilestone(goalId, editMilestone.id, t);
    setEditMilestone(null);
  };

  const renderCard = (g: Goal) => {
    const p = goalProgress(g, checkins, now);
    const mp = milestoneProgress(g);
    const color = CATEGORY_COLORS[g.category];
    const ids = g.archived ? [] : slotIds(goalTimeOfDay(g));
    const pos = ids.indexOf(g.id);
    const first = pos <= 0;
    const last = pos < 0 || pos >= ids.length - 1;
    return (
      <article
        key={g.id}
        className={`card goal-card ${dragId === g.id ? 'is-dragging' : ''} ${overId === g.id ? 'is-drag-over' : ''}`}
        draggable={!g.archived}
        onDragStart={(e) => {
          setDragId(g.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', g.id);
        }}
        onDragOver={(e) => {
          if (!dragId || dragId === g.id) return;
          const dragged = shown.find((x) => x.id === dragId);
          if (!dragged || goalTimeOfDay(dragged) !== goalTimeOfDay(g)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (overId !== g.id) setOverId(g.id);
        }}
        onDragLeave={() => setOverId((o) => (o === g.id ? null : o))}
        onDrop={(e) => {
          e.preventDefault();
          dropOn(g);
        }}
        onDragEnd={() => {
          setDragId(null);
          setOverId(null);
        }}
      >
        <div className="goal-top">
          <span className="cat-pill" style={{ color, background: `${color}14` }}>
            <span className="cat-dot" style={{ background: color }} />
            {g.category}
          </span>
          <div className="goal-tools">
            {!g.archived && (
              <>
                <span className="goal-grip" title="Drag to reorder" aria-hidden="true">
                  <GripVertical size={15} />
                </span>
                <button className="icon-btn" title="Move up" aria-label={`Move ${g.title} up`} disabled={first} onClick={() => move(g, -1)}>
                  <ArrowUp size={15} />
                </button>
                <button className="icon-btn" title="Move down" aria-label={`Move ${g.title} down`} disabled={last} onClick={() => move(g, 1)}>
                  <ArrowDown size={15} />
                </button>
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
 <button className="icon-btn" title="Edit goal" onClick={() => setModal({ open: true, goal: g })}>
 <Pencil size={15} />
 </button>
 <button
                  className="icon-btn"
                  title="Restore goal"
                  onClick={() => {
                     archiveGoal(g.id, false);
 notify(`"${g.title}" is active again, with all of its history.`);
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

        {((g.milestones?.length || 0) > 0 || !g.archived) && (
          <div className="goal-milestones">
            {(g.milestones?.length || 0) > 0 ? (
              <button
                type="button"
                className="milestones-head"
                aria-expanded={!!openMilestones[g.id]}
                onClick={() => setOpenMilestones((o) => ({ ...o, [g.id]: !o[g.id] }))}
              >
                <span className="muted small">Milestones · {mp.done} of {mp.total} done</span>
                <div className="bar slim">
                  <div className="bar-fill" style={{ width: `${mp.percent}%`, background: color }} />
                </div>
                <span className="muted small">{openMilestones[g.id] ? 'Hide' : 'Show'}</span>
              </button>
            ) : (
              <button
                type="button"
                className="milestones-head milestones-empty"
                aria-expanded={!!openMilestones[g.id]}
                onClick={() => setOpenMilestones((o) => ({ ...o, [g.id]: !o[g.id] }))}
              >
                <Plus size={13} />
                <span className="muted small">Milestones</span>
                <span className="milestones-open-label">{openMilestones[g.id] ? 'Hide' : 'Add steps'}</span>
              </button>
            )}
            {openMilestones[g.id] && (
              <>
                {(g.milestones?.length || 0) > 0 && (
                  <ul className="milestone-list">
                    {g.milestones!.map((m, i) => {
                      const editing = editMilestone?.goalId === g.id && editMilestone.id === m.id;
                      return (
                        <li key={m.id} className="milestone-row">
                          {editing ? (
                            <>
                              <input
                                className="input milestone-input"
                                autoFocus
                                maxLength={140}
                                value={editMilestone.title}
                                aria-label="Milestone name"
                                onChange={(e) => setEditMilestone({ ...editMilestone, title: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    saveMilestoneEdit(g.id);
                                  }
                                  if (e.key === 'Escape') setEditMilestone(null);
                                }}
                              />
                              <button
                                type="button"
                                className="icon-btn milestone-tool"
                                title="Save name"
                                aria-label="Save milestone name"
                                onClick={() => saveMilestoneEdit(g.id)}
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn milestone-tool"
                                title="Cancel"
                                aria-label="Cancel rename"
                                onClick={() => setEditMilestone(null)}
                              >
                                <X size={14} />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className={`milestone ${m.done ? 'is-done' : ''}`}
                                aria-pressed={m.done}
                                onClick={() => toggleMilestone(g.id, m.id)}
                              >
                                <span className="milestone-box">{m.done ? <Check size={12} /> : null}</span>
                                {m.title}
                              </button>
                              {!g.archived && (
                                <div className="milestone-tools">
                                  <button
                                    type="button"
                                    className="icon-btn milestone-tool"
                                    title="Move up"
                                    aria-label={`Move milestone ${m.title} up`}
                                    disabled={i === 0}
                                    onClick={() => moveMilestone(g.id, m.id, -1)}
                                  >
                                    <ArrowUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn milestone-tool"
                                    title="Move down"
                                    aria-label={`Move milestone ${m.title} down`}
                                    disabled={i === g.milestones!.length - 1}
                                    onClick={() => moveMilestone(g.id, m.id, 1)}
                                  >
                                    <ArrowDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn milestone-tool"
                                    title="Rename milestone"
                                    aria-label={`Rename milestone ${m.title}`}
                                    onClick={() => setEditMilestone({ goalId: g.id, id: m.id, title: m.title })}
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn milestone-tool milestone-del"
                                    title="Remove milestone"
                                    aria-label={`Remove milestone ${m.title}`}
                                    onClick={() => {
                                      if (window.confirm(`Remove the milestone "${m.title}"?`)) removeMilestone(g.id, m.id);
                                    }}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {!g.archived && (
                  <div className="milestone-add">
                    <input
                      className="input"
                      placeholder="Add a milestone…"
                      value={newMilestone[g.id] || ''}
                      onChange={(e) => setNewMilestone((v) => ({ ...v, [g.id]: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const t = (newMilestone[g.id] || '').trim();
                          if (t) {
                            addMilestone(g.id, t);
                            setNewMilestone((v) => ({ ...v, [g.id]: '' }));
                          }
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-soft"
                      onClick={() => {
                        const t = (newMilestone[g.id] || '').trim();
                        if (!t) return;
                        addMilestone(g.id, t);
                        setNewMilestone((v) => ({ ...v, [g.id]: '' }));
                      }}
                    >
                      Add
                    </button>
                  </div>
                )}
                {!g.archived && (
                  <button
                    type="button"
                    className="btn btn-soft milestone-auto"
                    disabled={busyMilestone !== null}
                    onClick={async () => {
                      setBusyMilestone(g.id);
                      try {
                        await autoMilestones(g.id);
                      } finally {
                        setBusyMilestone(null);
                      }
                    }}
                  >
                    <Sparkles size={13} />
                    {busyMilestone === g.id ? 'Breaking it down…' : 'Break into milestones with AI'}
                  </button>
                )}
              </>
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
  };

  return (
    <div className="page goals-page">
      <div className="page-head goals-head">
        <div>
          <p className="eyebrow">Your plan</p>
          <h1>Goals</h1>
          <p className="sub">Define what matters. Check it off. Watch the progress grow.</p>
          {!isPro && (
            <p className="plan-note">
              Free plan: {counts.all} of {FREE_GOAL_LIMIT} active goals, up to {FREE_MILESTONE_LIMIT} milestones per goal. AI milestone breakdown is free. Pro gives unlimited goals and milestones. {PRO_UPGRADE_HINT}
            </p>
          )}
        </div>
        <div className="head-actions">
          <button className={`btn btn-primary ${atGoalLimit ? 'is-locked' : ''}`} onClick={openNewGoal}>
            {atGoalLimit ? <Lock size={16} /> : <Plus size={16} />} New goal
          </button>
        </div>
      </div>

      <div className="goal-search">
        <Search size={17} className="goal-search-icon" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={listening ? 'Listening… say a goal name' : 'Search goals by title, notes or category'}
          aria-label="Search goals"
        />
        {query && (
          <button type="button" className="icon-btn goal-search-clear" onClick={() => setQuery('')} title="Clear search" aria-label="Clear search">
            <X size={16} />
          </button>
        )}
        <button
          type="button"
          className={`icon-btn goal-search-mic ${listening ? 'is-rec' : ''}`}
          onClick={toggleMic}
          title={listening ? 'Stop voice search' : 'Search by voice'}
          aria-label={listening ? 'Stop voice search' : 'Search by voice'}
        >
          {listening ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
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
            {q
              ? `No goals match “${query.trim()}”. Try another word or clear the search.`
              : filter === 'archived'
                ? 'No archived goals.'
                : filter === 'all'
                  ? 'No goals yet. Create your first goal and start building the habit.'
                  : `No ${filter === 'once' ? 'one-time' : filter} goals yet.`}
          </p>
          {q ? (
            <button className="btn btn-soft" onClick={() => setQuery('')}>
              <X size={16} /> Clear search
            </button>
          ) : (
            filter !== 'archived' && (
              <button className="btn btn-primary" onClick={openNewGoal}>
                {atGoalLimit ? <Lock size={16} /> : <Plus size={16} />} New goal
              </button>
            )
          )}
        </div>
      ) : filter === 'archived' ? (
        <div className="goal-grid">{archivedShown.map(renderCard)}</div>
      ) : (
        <>
          {shown.filter((g) => !g.archived).length > 1 && (
            <p className="muted small reorder-hint">Drag a card, or use the up and down arrows, to change the order.</p>
          )}
          {sections.map(({ slot, list }) => (
            <section key={slot} className="time-section">
              <div className="time-section-head">
                <h2>{TIME_SLOT_LABEL[slot]}</h2>
                <span className="time-section-count">{list.length}</span>
              </div>
              <div className="goal-grid">{list.map(renderCard)}</div>
            </section>
          ))}
        </>
      )}

      {boards.length > 0 && (
        <section className="shared-boards">
          <div className="card-head">
            <div>
              <h3><Users size={16} /> Shared with you</h3>
              <p className="muted">Goals that family members or teammates share with you. This view is read only.</p>
            </div>
          </div>
          {boards.map((b) => (
            <div key={b.code} className="card shared-board">
              <div className="shared-board-head">
                <strong>{b.ownerName}</strong>
                <span className="muted small">Code {b.code} · {b.goals.length} goal{b.goals.length === 1 ? '' : 's'}</span>
              </div>
              <div className="prog-list">
                {b.goals.map((g) => {
                  const p = goalProgress(g, b.checkins, now);
                  return (
                    <div key={g.id} className="prog">
                      <div className="prog-top">
                        <span className="prog-title">{g.title}</span>
                        <strong>{p.doneToday ? 'Done' : `${p.percent}%`}</strong>
                      </div>
                      <div className="bar">
                        <div className="bar-fill" style={{ width: `${p.percent}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {modal.open && (
 <GoalModal
 goal={modal.goal}
 onClose={() => setModal({ open: false })}
 onSave={handleSave}
 otherGoals={goals.filter((g) => g.id !== modal.goal?.id)}
 onMerge={(keepId, removeId) => {
 setModal({ open: false });
 const result = mergeGoals(keepId, removeId);
 if (!result) {
 notify('The goals could not be merged. Nothing was changed.');
 return;
 }
 const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
 notify(
 `"${result.goneTitle}" joined "${result.keepTitle}". "${result.keepTitle}" now holds ` +
 `${plural(result.totalCheckins, 'check-in')} and ${plural(result.totalSteps, 'step')}. ` +
 `Moved: ${plural(result.movedCheckins, 'check-in')} and ${plural(result.movedSteps, 'step')}.`
 );
 }}
 />
 )}
    </div>
  );
}

function countsAll(goals: Goal[]): number {
  return goals.filter((g) => !g.archived).length;
}
