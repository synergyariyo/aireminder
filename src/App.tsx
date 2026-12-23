import { useState, type FormEvent } from 'react';
import { Mic, Sparkles, Square, X } from 'lucide-react';
import { useStore } from './store';
import type { SiteRoute, Tab } from './types';
import { NAV_ITEMS, Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { Goals } from './components/Goals';
import { HistoryPage } from './components/History';
import { RewardsPage } from './components/Rewards';
import { Celebration } from './components/Celebration';
import { Chat } from './components/Chat';
import { Documents } from './components/Documents';
import { SettingsPage } from './components/Settings';
import { LiveOverlay } from './components/LiveOverlay';
import { RichText } from './components/RichText';
import { AuthPage, Site } from './components/site/Site';
import { AdminPage } from './components/site/Admin';
import { AILogo } from './components/Logo';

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
            <img src="/icon.png" alt="" className="brand-img" />
            <strong>AI Reminder</strong>
          </div>
          {state.settings.name.trim() && <span className="topbar-hi">Hi, {state.settings.name.trim()}</span>}
        </header>

        <main className="content">
          {tab === 'dashboard' && <Dashboard onOpenChat={() => setTab('chat')} />}
          {tab === 'goals' && <Goals />}
          {tab === 'history' && <HistoryPage />}
          {tab === 'rewards' && <RewardsPage />}
          {tab === 'chat' && <Chat />}
          {tab === 'docs' && <Documents />}
          {tab === 'settings' && <SettingsPage onBack={() => setTab('dashboard')} />}
          {tab === 'admin' && user.role === 'admin' && <AdminPage onBack={() => setTab('dashboard')} />}
        </main>
      </div>

      <button
        className={`fab-live ${live ? 'is-on' : ''}`}
        onClick={() => setLive(!live)}
        title={live ? 'Pause live mode' : 'Start live mode'}
      >
        {live ? <Square size={14} fill="currentColor" /> : <Mic size={17} />}
        <span>{live ? 'Live · On' : 'Live'}</span>
      </button>

       <nav className="bottom-nav">
 {NAV_ITEMS.filter((item) => !item.adminOnly || user.role === 'admin').map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>
              <Icon size={20} />
              <span>{item.short}</span>
            </button>
          );
        })}
      </nav>

      {live && <LiveOverlay />}

      <Celebration />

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
