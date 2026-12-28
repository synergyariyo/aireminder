import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { CATEGORIES, type Cadence, type Category, type Goal, type TimeSlot } from '../types';
import type { GoalInput } from '../store';
import { CADENCE_LABEL, CATEGORY_COLORS, TIME_SLOT_LABEL, TIME_SLOT_ORDER, inferTimeOfDay } from '../lib/util';

interface Props {
 goal?: Goal;
 onClose: () => void;
 onSave: (input: GoalInput, id?: string) => void;
 /** Other goals, so the user can join a duplicate goal into this one. */
 otherGoals?: Goal[];
 onMerge?: (keepId: string, removeId: string) => void;
}

const CADENCES: Cadence[] = ['daily', 'weekly', 'monthly', 'yearly', 'every10years', 'custom', 'once'];

export function GoalModal({ goal, onClose, onSave, otherGoals = [], onMerge }: Props) {
 const [title, setTitle] = useState(goal?.title ?? '');
 const [notes, setNotes] = useState(goal?.notes ?? '');
 const [cadence, setCadence] = useState<Cadence>(goal?.cadence ?? 'daily');
 const [category, setCategory] = useState<Category>(goal?.category ?? 'Personal');
 const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '');
 const [targetTime, setTargetTime] = useState(goal?.targetTime ?? '');
 const [intervalDays, setIntervalDays] = useState(String(goal?.intervalDays ?? 14));
 const [timeOfDay, setTimeOfDay] = useState<TimeSlot | ''>(goal?.timeOfDay ?? '');
 const [slotTouched, setSlotTouched] = useState(!!goal?.timeOfDay);
 const [touched, setTouched] = useState(false);
 const [mergeId, setMergeId] = useState('');

 // Until the user picks one, the part of the day follows the time and words typed.
 const slot: TimeSlot = slotTouched && timeOfDay ? timeOfDay : inferTimeOfDay(title || goal?.title || '', targetTime, cadence);

 const needsTimer = cadence === 'once' || cadence === 'custom';
 const days = Math.max(1, Math.min(3650, Number(intervalDays) || 1));

 const submit = (e: FormEvent) => {
 e.preventDefault();
 setTouched(true);
 if (!title.trim()) return;
 onSave(
 {
 title: title.trim(),
 notes: notes.trim() || undefined,
 category,
 cadence,
 timeOfDay: slot,
 targetDate: targetDate || undefined,
 targetTime: targetTime || undefined,
 intervalDays: cadence === 'custom' ? days : undefined,
 },
 goal?.id
 );
 };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit}>
        <div className="modal-head">
          <h3>{goal ? 'Edit goal' : 'New goal'}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <label className="field">
          <span>Goal</span>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="For example: Pray every morning"
            maxLength={140}
          />
          {touched && !title.trim() && <em className="field-error">Please type a goal.</em>}
        </label>

        <div className="field">
          <span>How often?</span>
          <div className="seg">
            {CADENCES.map((c) => (
              <button type="button" key={c} className={cadence === c ? 'active' : ''} onClick={() => setCadence(c)}>
                {CADENCE_LABEL[c]}
              </button>
            ))}
          </div>
        </div>

         {cadence === 'custom' && (
 <label className="field">
 <span>Repeat every how many days?</span>
 <input
 type="number"
 min={1}
 max={3650}
 value={intervalDays}
 onChange={(e) => setIntervalDays(e.target.value)}
 placeholder="14"
 />
 </label>
 )}

 <div className="field">
 <span>{needsTimer ? 'Fixed date and reminder time' : 'Reminder time (optional)'}</span>
 <div className="seg" style={{ gap: 8 }}>
 {cadence !== 'daily' && (
 <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} aria-label="Target date" />
 )}
 <input type="time" value={targetTime} onChange={(e) => setTargetTime(e.target.value)} aria-label="Reminder time" />
 </div>
 <em className="fine">At this time the app sends you a notification and reads it aloud.</em>
 </div>

 <div className="field">
 <span>Category</span>
          <div className="chips">
            {CATEGORIES.map((c) => (
              <button
                type="button"
                key={c}
                className={`chip cat-chip ${category === c ? 'active' : ''}`}
                onClick={() => setCategory(c)}
                style={category === c ? { borderColor: CATEGORY_COLORS[c], color: CATEGORY_COLORS[c] } : undefined}
              >
                <span className="cat-dot" style={{ background: CATEGORY_COLORS[c] }} />
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Time of day</span>
          <div className="chips">
            {TIME_SLOT_ORDER.map((s) => (
              <button
                type="button"
                key={s}
                className={`chip ${slot === s ? 'active' : ''}`}
                onClick={() => {
                  setTimeOfDay(s);
                  setSlotTouched(true);
                }}
              >
                {TIME_SLOT_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <span>Note (optional)</span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Why this matters, or a small detail" maxLength={500} />
        </label>

         {goal && onMerge && otherGoals.length > 0 && (
 <div className="field">
 <span>Duplicate goal? Join it into this one</span>
 <div className="merge-row">
 <select value={mergeId} onChange={(e) => setMergeId(e.target.value)} aria-label="Goal to merge in">
 <option value="">Pick a goal…</option>
 {otherGoals.map((g) => (
 <option key={g.id} value={g.id}>
 {g.title}
 {g.archived ? ' (archived)' : ''}
 </option>
 ))}
 </select>
 <button
 type="button"
 className="btn btn-soft"
 disabled={!mergeId}
 onClick={() => {
 if (!mergeId) return;
 if (!window.confirm('Merge the other goal into this one? The other goal is removed, and its history joins this goal.')) return;
 onMerge(goal.id, mergeId);
 }}
 >
 Merge
 </button>
 </div>
 <p className="hint-line">The other goal keeps its done marks and milestones here. Then it is removed.</p>
 </div>
 )}

 <div className="modal-actions">
 <button type="button" className="btn btn-ghost" onClick={onClose}>
 Cancel
 </button>
          <button type="submit" className="btn btn-primary">
            {goal ? 'Save changes' : 'Add goal'}
          </button>
        </div>
      </form>
    </div>
  );
}
