import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { loadLeaderboard, type LeaderboardRow } from '../lib/cloud';

export function LeaderboardPage() {
 const [rows, setRows] = useState<LeaderboardRow[]>([]);
 const [loaded, setLoaded] = useState(false);

 useEffect(() => {
 let alive = true;
 loadLeaderboard()
 .then((list) => {
 if (alive) setRows(list);
 })
 .finally(() => {
 if (alive) setLoaded(true);
 });
 return () => {
 alive = false;
 };
 }, []);

 return (
 <div className="page">
 <div className="page-head">
 <p className="eyebrow">Leaderboard</p>
 <h1>Top 10 smashers</h1>
 <p className="sub">The users with the most goals smashed.</p>
 </div>

 {!loaded ? (
 <p className="empty-note">Loading…</p>
 ) : rows.length === 0 ? (
 <p className="empty-note">No data yet. Play and smash goals to appear here.</p>
 ) : (
 <div className="card">
 <div className="hist-rows">
 {rows.map((r) => (
 <div key={r.rank} className="hist-row">
 <span className={`hist-icon ${r.rank <= 3 ? 'is-ok' : ''}`}>
 <Trophy size={14} />
 </span>
 <span className="hist-main">
 <span className="hist-title">{r.rank}. {r.name}</span>
 <span className="hist-meta">smashed {r.smashed} goal{r.smashed === 1 ? '' : 's'}</span>
 </span>
 <span className="hist-tag">{r.plan}</span>
 </div>
 ))}
 </div>
 </div>
 )}
 </div>
 );
}
