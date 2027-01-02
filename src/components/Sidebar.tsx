import { FileText, History as HistoryIcon, LayoutDashboard, MessageCircle, Mic, Settings as SettingsIcon, ShieldCheck, Sparkles, Square, Target, Trophy, type LucideIcon } from 'lucide-react';
import type { Tab } from '../types';
import { AILogo } from './Logo';

export const NAV_ITEMS: { id: Tab; label: string; short: string; icon: LucideIcon; adminOnly?: boolean }[] = [
 { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
 { id: 'goals', label: 'Goals', short: 'Goals', icon: Target },
 { id: 'chat', label: 'Chat', short: 'Chat', icon: MessageCircle },
 { id: 'teamchat', label: 'Team chat', short: 'Chat', icon: MessageCircle },
 { id: 'history', label: 'History', short: 'History', icon: HistoryIcon },
 { id: 'rewards', label: 'Rewards', short: 'Rewards', icon: Trophy },
 { id: 'leaderboard', label: 'Leaderboard', short: 'Leaderboard', icon: Trophy },
 { id: 'docs', label: 'Documents', short: 'Docs', icon: FileText },
 { id: 'settings', label: 'Settings', short: 'Settings', icon: SettingsIcon },
 { id: 'admin', label: 'Admin', short: 'Admin', icon: ShieldCheck, adminOnly: true },
];

interface Props {
 tab: Tab;
 onTab: (t: Tab) => void;
 live: boolean;
 onToggleLive: () => void;
   name: string;
  avatar?: string;
  isAdmin?: boolean;
}

export function Sidebar({ tab, onTab, live, onToggleLive, name, avatar, isAdmin }: Props) {
  const initial = (name.trim()[0] || 'R').toUpperCase();
  return (
    <aside className="sidebar">
      <div className="brand">
        <AILogo size={36} className="brand-img" />
        <div>
          <strong>AI Reminder</strong>
          <span>Your goal agent</span>
        </div>
      </div>

      <nav className="side-nav">
         {NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map((item) => {
 const Icon = item.icon;
 return (
 <button key={item.id} data-tab={item.id} className={tab === item.id ? 'active' : ''} onClick={() => onTab(item.id)}>
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="side-bottom">
        <button className={`live-toggle ${live ? 'is-on' : ''}`} onClick={onToggleLive}>
          <span className="live-toggle-icon">{live ? <Square size={16} /> : <Mic size={16} />}</span>
          <span className="live-toggle-text">
            <strong>{live ? 'Live mode is on' : 'Live mode'}</strong>
            <small>{live ? 'Tap to pause' : 'Talk with your agent'}</small>
          </span>
          <span className="live-dot" />
        </button>

        <button className="side-user" onClick={() => onTab('settings')} title="Open Settings" aria-label="Open Settings">
 {avatar ? (
 <img src={avatar} alt="" className="avatar-letter avatar-photo" />
 ) : (
 <span className="avatar-letter">{initial}</span>
 )}
 <div>
 <strong>{name.trim() || 'Friend'}</strong>
 <span>Personal workspace</span>
 </div>
 <Sparkles size={14} className="side-user-spark" />
 </button>
      </div>
    </aside>
  );
}
