import { Check, Coins, Flame, Gift, Lock, Star, Trophy } from 'lucide-react';
import { useStore } from '../store';
import { PERKS, RANKS, THEME_RANKS, rewardStats, weeklyProgress } from '../lib/rewards';
import { THEME_PRESETS } from '../lib/themes';

/** The 30-day streak cash reward: claim it on WhatsApp with a screenshot of the account. */
const STREAK_CASH_DAYS = 30;
const WHATSAPP_NUMBER = '2349039464500';

export function RewardsPage() {
  const { state, claimWeeklyBonus, claimPerk } = useStore();
  const now = new Date();
  const { goals, checkins, rewards } = state;
  const stats = rewardStats(checkins, rewards, now);
  const weekly = weeklyProgress(goals, checkins, rewards, now);
  const rankThemes = THEME_PRESETS.filter((p) => THEME_RANKS[p.id] !== undefined);

  return (
    <div className="page rewards-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Rewards</p>
          <h1>Keep going. Get rewarded.</h1>
          <p className="sub">Every goal you finish earns points, coins and new ranks.</p>
        </div>
      </div>

      <div className="reward-hero card">
        <div className="reward-hero-top">
          <div>
            <span className="muted small">Your rank</span>
            <h2>{stats.rank.name}</h2>
            <p className="muted small">{stats.rank.blurb}</p>
          </div>
          <span className="rank-medal">
            <Trophy size={22} />
          </span>
        </div>
        <div className="reward-balance">
          <div>
            <span>Points</span>
            <strong>{stats.points}</strong>
          </div>
          <div>
            <span>Coins</span>
            <strong>{stats.coins}</strong>
          </div>
          <div>
            <span>Today&apos;s streak</span>
            <strong>{stats.currentStreak} day{stats.currentStreak === 1 ? '' : 's'}</strong>
          </div>
          <div>
            <span>Best streak</span>
            <strong>{stats.bestStreak} day{stats.bestStreak === 1 ? '' : 's'}</strong>
          </div>
        </div>
        <div className="prog">
          <div className="prog-top">
            <span className="small muted">
              {stats.nextRank
                ? `Next rank: ${stats.nextRank.name} at ${stats.nextRank.minPoints} points`
                : 'You reached the top rank. Well done!'}
            </span>
            <strong className="small">{stats.nextRank ? `${stats.rankPercent}%` : '100%'}</strong>
          </div>
          <div className="bar">
            <div className="bar-fill" style={{ width: `${stats.rankPercent}%`, background: 'linear-gradient(90deg, #818cf8, #4f46e5)' }} />
          </div>
        </div>
        <div className="rank-track">
          {RANKS.map((r, i) => (
            <div key={r.id} className={`rank-step ${i <= stats.rankIndex ? 'is-on' : ''}`}>
              <span className="rank-dot">{i <= stats.rankIndex ? <Check size={12} /> : i + 1}</span>
              <span>{r.name}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rewards-grid">
 <section className={`card ${stats.currentStreak >= STREAK_CASH_DAYS ? 'streak-cash is-ready' : ''}`}>
 <div className="card-head">
 <div>
 <h3>30-day streak: ₦500 cash reward</h3>
 <p className="muted">Keep a daily streak for 30 days and claim ₦500 (or your local currency value)</p>
 </div>
 <span className="card-badge">
 <Coins size={14} /> ₦500
 </span>
 </div>
 <div className="prog">
 <div className="prog-top">
 <span className="small muted">
 {stats.currentStreak >= STREAK_CASH_DAYS
 ? 'Streak reached 30 days. Claim your reward on WhatsApp!'
 : `${stats.currentStreak} of ${STREAK_CASH_DAYS} days. Check in every day to keep the streak alive.`}
 </span>
 <strong className="small">{Math.min(100, Math.round((stats.currentStreak / STREAK_CASH_DAYS) * 100))}%</strong>
 </div>
 <div className="bar">
 <div
 className="bar-fill"
 style={{
 width: `${Math.min(100, (stats.currentStreak / STREAK_CASH_DAYS) * 100)}%`,
 background: 'linear-gradient(90deg, #f59e0b, #f97316)',
 }}
 />
 </div>
 </div>
 {stats.currentStreak >= STREAK_CASH_DAYS ? (
 <a
 className="btn btn-primary btn-block"
 href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
 `Hi! I reached a ${STREAK_CASH_DAYS}-day streak on AI Reminder and I would like to claim the ₦500 reward. My account email is ${state.settings.name ? state.settings.name.trim() : ''} — I am attaching a screenshot of my account as proof. Thank you!`
 )}`}
 target="_blank"
 rel="noopener noreferrer"
 >
 <Gift size={16} /> Claim ₦500 on WhatsApp
 </a>
 ) : (
 <p className="reward-note">Reach {STREAK_CASH_DAYS} days in a row to unlock the ₦500 WhatsApp claim.</p>
 )}
 </section>

 <section className="card">
          <div className="card-head">
            <div>
              <h3>Streak badges</h3>
              <p className="muted">Earn a badge for long daily streaks</p>
            </div>
            <span className="card-badge">
              <Flame size={14} /> {stats.bestStreak} best
            </span>
          </div>
          <div className="badge-grid">
            {stats.badges.map(({ badge, earned }) => (
              <div key={badge.id} className={`badge-card ${earned ? 'is-earned' : 'is-locked'}`} >
                <span className="badge-icon">{earned ? <Star size={18} /> : <Lock size={16} />}</span>
                <strong>{badge.days} days</strong>
                <span className="muted small">{badge.name}</span>
                <span className="badge-state">{earned ? 'Earned' : 'Locked'}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Weekly bonus</h3>
              <p className="muted">Finish 90% or more of this week</p>
            </div>
            <span className="card-badge">
              <Gift size={14} /> +{weekly.bonus} points
            </span>
          </div>
          <div className="prog-top">
            <span className="small muted">
              {weekly.expected ? `${weekly.done} of ${weekly.expected} goals done this week` : 'Add a daily goal to start.'}
            </span>
            <strong className="small">{weekly.percent}%</strong>
          </div>
          <div className="bar">
            <div
              className="bar-fill"
              style={{
                width: `${Math.min(100, weekly.percent)}%`,
                background: weekly.percent >= 90 ? 'linear-gradient(90deg, #34d399, #10b981)' : undefined,
              }}
            />
          </div>
          {weekly.claimed ? (
            <p className="reward-note is-ok">
              <Check size={14} /> Bonus claimed this week.
            </p>
          ) : weekly.eligible ? (
            <button className="btn btn-primary btn-block" onClick={claimWeeklyBonus}>
              <Gift size={16} /> Claim {weekly.bonus} bonus points
            </button>
          ) : (
            <p className="reward-note">Reach 90% to unlock the bonus. You can do it.</p>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Unlockable themes</h3>
              <p className="muted">New looks as you climb the ranks</p>
            </div>
          </div>
          <div className="theme-unlock-list">
            {rankThemes.map((p) => {
              const need = THEME_RANKS[p.id];
              const open = stats.rankIndex >= need;
              return (
                <div key={p.id} className={`theme-unlock ${open ? 'is-open' : ''}`}>
                  <span className="theme-swatch" style={{ background: p.swatch }} />
                  <div className="theme-unlock-text">
                    <strong>{p.name}</strong>
                    <p className="muted small">{open ? 'Unlocked. Pick it in Settings.' : `Unlocks at the ${RANKS[need]?.name} rank`}</p>
                  </div>
                  {open ? <Check size={16} /> : <Lock size={15} />}
                </div>
              );
            })}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Real rewards</h3>
              <p className="muted">Spend coins on real gifts and perks</p>
            </div>
            <span className="card-badge">
              <Coins size={14} /> {stats.coins} coins
            </span>
          </div>
          <div className="perk-list">
            {PERKS.map((p) => {
              const can = stats.coins >= p.cost;
              return (
                <div key={p.id} className="perk-row">
                  <div>
                    <strong>{p.title}</strong>
                    <p className="muted small">{p.detail}</p>
                  </div>
                  <button className={`btn ${can ? 'btn-primary' : 'btn-ghost'}`} disabled={!can} onClick={() => claimPerk(p.id)}>
                    <Coins size={14} /> {p.cost}
                  </button>
                </div>
              );
            })}
          </div>
          {rewards.claims.length > 0 && (
            <>
              <h4 className="claims-title">Your rewards</h4>
              <div className="claim-list">
                {rewards.claims.map((c) => (
                  <div key={c.id} className="claim-row">
                    <div>
                      <strong>{c.title}</strong>
                      <p className="muted small">Show this code to the admin or our partner.</p>
                    </div>
                    <code>{c.code}</code>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
