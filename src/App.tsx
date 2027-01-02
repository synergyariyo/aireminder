import { useEffect, useState, type FormEvent } from 'react';
import { Menu, Mic, Sparkles, Square, X } from 'lucide-react';
import { useStore } from './store';
import type { SiteRoute, Tab } from './types';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { Goals } from './components/Goals';
import { HistoryPage } from './components/History';
import { LeaderboardPage } from './components/Leaderboard';
import { RewardsPage } from './components/Rewards';
import { Celebration } from './components/Celebration';
import { Chat } from './components/Chat';
import { TeamChat } from './components/TeamChat';
import { Documents } from './components/Documents';
import { SettingsPage } from './components/Settings';
import { LiveOverlay } from './components/LiveOverlay';
import { RichText } from './components/RichText';
import { AuthPage, Site } from './components/site/Site';
import { AdminPage } from './components/site/Admin';
import { AILogo } from './components/Logo';
import { OnboardingTour } from './components/OnboardingTour';
import { NewYearBurst } from './components/NewYear';

function Welcome({ onDone }: { onDone: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <div className="modal-back">
      <form
        className="modal welcome"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onDone(name.trim());
        }}
      >
        <div className="welcome-mark">
          <Sparkles size={26} />
        </div>
        <h2>Welcome to AI Reminder</h2>
        <p>Your personal AI agent for goals, daily planning and reminders. It works on your phone and on your laptop.</p>
        <label className="field">
          <span>What should I call you?</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name" maxLength={40} />
        </label>
        <button type="submit" className="btn btn-primary btn-block">
          Get started
        </button>
        <p className="fine">Your account is saved in Cloudflare. Sign in on any phone or laptop and everything follows you.</p>
      </form>
    </div>
  );
}

export default function App() {
 const { state, user, authReady, popup, dismissPopup, toast, setLive, updateSettings, notify } = useStore();
 const [tab, setTab] = useState<Tab>('dashboard');
 const [route, setRoute] = useState<SiteRoute>('home');
 const live = state.live;
 const [menuOpen, setMenuOpen] = useState(false);
 const [liveMinimized, setLiveMinimized] = useState(false);
 useEffect(() => { if (!live) setLiveMinimized(false); }, [live]);

 // Close the phone menu when the screen gets wide again, or when the user presses Escape.
 useEffect(() => {
 if (!menuOpen) return;
 const onKey = (e: KeyboardEvent) => {
 if (e.key === 'Escape') setMenuOpen(false);
 };
 const onWide = () => {
 if (window.innerWidth > 900) setMenuOpen(false);
 };
 window.addEventListener('keydown', onKey);
 window.addEventListener('resize', onWide);
 return () => {
 window.removeEventListener('keydown', onKey);
 window.removeEventListener('resize', onWide);
 };
 }, [menuOpen]);

 if (!authReady) {
 return (
 <div className="app-loading">
 <AILogo size={64} />
 <p>Loading your workspace…</p>
 </div>
 );
 }

 // Not signed in: show the public site and the login/signup pages.
 if (!user) {
 if (route === 'login') return <AuthPage mode="login" go={setRoute} />;
 if (route === 'signup') return <AuthPage mode="signup" go={setRoute} />;
 return <Site route={route === 'app' ? 'home' : route} go={setRoute} />;
 }

 return (
    <div className="app">
      <Sidebar tab={tab} onTab={setTab} live={live} onToggleLive={() => setLive(!live)} name={state.settings.name} avatar={state.settings.avatar} isAdmin={user.role === 'admin'} />

      <div className="main">
        <header className="topbar">
          <div className="brand">
            <AILogo size={30} className="brand-img" />
            <strong>AI Reminder</strong>
          </div>
          {state.settings.name.trim() && <span className="topbar-hi">Hi, {state.settings.name.trim()}</span>}
        <button
        className="menu-btn"
        onClick={() => setMenuOpen((v) => !v)}
        aria-label="Open menu"
        aria-expanded={menuOpen}
        title="Menu"
        >
        <Menu size={22} />
        </button>
        </header>

        {menuOpen && (
        <div className="menu-sheet" role="dialog" aria-label="Menu">
        <div className="menu-back" onClick={() => setMenuOpen(false)} />
        <div className="menu-panel">
        <div className="menu-head">
        <button
        className="menu-id"
        onClick={() => {
        setTab('settings');
        setMenuOpen(false);
        }}
        title="Open Settings"
        aria-label="Open Settings"
        >
        <AILogo size={38} className="menu-avatar" />
        <div>
        <strong>{state.settings.name.trim() || 'Friend'}</strong>
        <span>Personal workspace</span>
        </div>
        </button>
        <button className="icon-btn" onClick={() => setMenuOpen(false)} aria-label="Close menu">
        <X size={17} />
        </button>
        </div>
        <nav className="menu-nav">
        {NAV_ITEMS.filter((item) => !item.adminOnly || user.role === 'admin').map((item) => {
        const Icon = item.icon;
        return (
        <button
        key={item.id}
        className={tab === item.id ? 'active' : ''}
        onClick={() => {
        setTab(item.id);
        setMenuOpen(false);
        }}
        >
        <Icon size={18} />
        <span>{item.label}</span>
        </button>
        );
        })}
        </nav>
        <button className={`menu-live ${live ? 'is-on' : ''}`} onClick={() => { setLive(!live); setMenuOpen(false); }}>
        {live ? <Square size={16} fill="currentColor" /> : <Mic size={17} />}
        <span>{live ? 'Live mode is on — tap to pause' : 'Start live mode'}</span>
        </button>
        </div>
        </div>
        )}

        <main className="content">
 {tab === 'dashboard' && <Dashboard onOpenChat={() => setTab('chat')} />}
 {tab === 'goals' && <Goals />}
 {tab === 'history' && <HistoryPage />}
 {tab === 'leaderboard' && <LeaderboardPage />}
 {tab === 'rewards' && <RewardsPage />}
 {tab === 'chat' && <Chat />}
 {tab === 'teamchat' && <TeamChat />}
 {tab === 'docs' && <Documents />}
 {tab === 'settings' && <SettingsPage onBack={() => setTab('dashboard')} />}
 {tab === 'admin' && user.role === 'admin' && <AdminPage onBack={() => setTab('dashboard')} />}
 </main>
 </div>

 {/* Live mode floats above the page. Never on chat page; only shown when not minimized. */}
 {live && !liveMinimized && tab !== 'chat' && <LiveOverlay onMinimize={() => setLiveMinimized(true)} />}

      <button
        className={`fab-live ${live ? 'is-on' : ''}`}
        onClick={() => { if (live) { setLive(false); setLiveMinimized(false); } else { setLive(true); setLiveMinimized(false); } }}
        title={live ? 'Minimize live mode' : 'Start live mode'}
      >
        {live ? <Square size={14} fill="currentColor" /> : <Mic size={17} />}
        <span>{live ? 'Live · On' : 'Live'}</span>
      </button>

        <Celebration />
 <NewYearBurst />

      {popup && (
        <div className="popup-card" role="dialog" aria-label="Briefing">
          <div className="popup-head">
            <span className="popup-icon">
              <Sparkles size={15} />
            </span>
            <strong>{popup.auto ? 'Your morning briefing' : 'Start-of-day briefing'}</strong>
            <button className="icon-btn" onClick={dismissPopup} aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
          <div className="popup-body">
            <RichText text={popup.text} />
          </div>
          <div className="popup-actions">
            <button className="btn btn-ghost" onClick={dismissPopup}>
              Dismiss
            </button>
            <button
              className="btn btn-primary"
              onClick={() => {
                dismissPopup();
                setTab('chat');
              }}
            >
              Plan my day
            </button>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}

       {state.settings.onboarded && !state.settings.onboardingTour && !live && (
 <OnboardingTour
 onDone={() => updateSettings({ onboardingTour: true })}
 onGo={(t) => setTab(t)}
 />
 )}

 {!state.settings.onboarded && !state.goals.length && (
 <Welcome
          onDone={(name) => {
            updateSettings({ name, onboarded: true });
            notify(`Welcome${name ? ', ' + name : ''}! Add your first goal to begin.`);
          }}
        />
      )}
    </div>
  );
}
