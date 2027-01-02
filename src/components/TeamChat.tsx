import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { loadTeamChat, sendTeamMessage, pingOnline, type TeamChatData } from '../lib/cloud';
import { useStore } from '../store';
import { showNotification, notificationSupported } from '../lib/notify';

export function TeamChat() {
 const { notify, user } = useStore();
 const [data, setData] = useState<TeamChatData>({ messages: [], online: [] });
 const [input, setInput] = useState('');
 const [search, setSearch] = useState('');
 const seenRef = useRef<Set<string>>(new Set());

 useEffect(() => {
 let alive = true;
 const load = () => {
 loadTeamChat()
 .then((d) => {
 if (alive) setData(d);
 });
 };
 load();
 void pingOnline();
 const timer = setInterval(() => {
 void load();
 void pingOnline();
 }, 20000);
 return () => {
 alive = false;
 clearInterval(timer);
 };
 }, []);

 useEffect(() => {
 const seen = seenRef.current;
 for (const m of data.messages) {
 if (seen.has(m.id)) continue;
 seen.add(m.id);
 if (user && m.from === user.email) continue;
 notify(`New chat message from ${m.from}`);
 if (notificationSupported()) {
 showNotification('New chat message', `${m.from}: ${m.text}`, 'ai-reminder');
 }
 }
 }, [data, notify, user]);

 const send = async () => {
 const text = input.trim();
 if (!text) return;
 if (!await sendTeamMessage(text)) {
 notify('Could not send. Check your connection.');
 return;
 }
 setInput('');
 loadTeamChat()
 .then((d) => setData(d));
 };

 return (
 <div className="page">
 <div className="page-head">
 <p className="eyebrow">Team chat</p>
 <h1>Chat with other users</h1>
 <p className="sub">Messages are stored in Cloudflare. Online status shows who is here now.</p>
 </div>

 <div className="card">
 <div className="card-head">
 <div>
 <h3>Online</h3>
 <p className="muted">People online now:</p>
 </div>
 </div>
 <input className="field-input" placeholder="Search a user by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
 <p className="muted">{(() => {
 const q = search.trim().toLowerCase();
 const list = q ? data.online.filter((u) => u.toLowerCase().includes(q)) : data.online;
 return list.length === 0 ? 'Nobody online right now.' : list.join(', ');
 })()}</p>
 </div>

 <div className="card">
 <div className="card-head">
 <div>
 <h3>Messages</h3>
 <p className="muted">Newest first.</p>
 </div>
 </div>
 <div className="hist-days">
 {data.messages.map((m) => (
 <div key={m.id} className="hist-row">
 <span className="hist-main">
 <span className="hist-title">{m.from}{m.from === user?.email ? ' (you)' : ''}</span>
 <span className="hist-meta">{new Date(m.at).toLocaleString()}</span>
 </span>
 <span className="hist-meta">{m.text}</span>
 </div>
 ))}
 </div>
 </div>

 <div className="card">
 <form
 className="post-form"
 onSubmit={(e) => {
 e.preventDefault();
 void send();
 }}
 >
 <label className="field">
 <span>Message</span>
 <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} maxLength={500} placeholder="Say hello to the team" />
</label>
 <button className="btn btn-primary" disabled={!input.trim()} type="submit">
 <Send size={15} /> Send
 </button>
 </form>
 </div>
 </div>
 );
}
