import { useEffect, useRef, useState } from 'react';
import { Bell, Cloud, Copy, Download, KeyRound, RotateCcw, Upload, User, Volume2 } from 'lucide-react';
import { useStore } from '../store';
import { isOnline, testConnection } from '../lib/ai';
import { loadCloudSettings, newSyncCode, saveCloudSettings } from '../lib/cloud';
import { getVoices, speak } from '../lib/speech';
import { notifyPermission, requestNotifyPermission, showNotification, type NotifyPermission } from '../lib/notify';
import { dayKey } from '../lib/date';

const TIMEZONES: { value: string; label: string }[] = [
 { value: 'Africa/Lagos', label: 'Africa/Lagos (Nigeria, WAT)' },
 { value: 'Africa/Accra', label: 'Africa/Accra (Ghana, GMT)' },
 { value: 'Africa/Nairobi', label: 'Africa/Nairobi (Kenya, EAT)' },
 { value: 'Africa/Johannesburg', label: 'Africa/Johannesburg (South Africa, SAST)' },
 { value: 'Africa/Cairo', label: 'Africa/Cairo (Egypt, EET)' },
 { value: 'Africa/Casablanca', label: 'Africa/Casablanca (Morocco, WEST)' },
 { value: 'Africa/Khartoum', label: 'Africa/Khartoum (Sudan, CAT)' },
 { value: 'Africa/Addis_Ababa', label: 'Africa/Addis Ababa (Ethiopia, EAT)' },
 { value: 'Europe/London', label: 'Europe/London (UK, GMT/BST)' },
 { value: 'America/New_York', label: 'America/New_York (US East)' },
];

export function SettingsPage() {
  const { state, updateSettings, importData, resetAll, notify } = useStore();
  const s = state.settings;
  const cloud = s.cloud && !!s.syncCode;

  const [name, setName] = useState(s.name);
  const [baseUrl, setBaseUrl] = useState(s.apiBaseUrl);
  const [apiKey, setApiKey] = useState(s.apiKey);
  const [model, setModel] = useState(s.model);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyCloud, setBusyCloud] = useState(false);
  const [loadCode, setLoadCode] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(getVoices());
  const [perm, setPerm] = useState<NotifyPermission>(notifyPermission());
  const importRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const load = () => setVoices(getVoices());
    load();
    const synth = window.speechSynthesis;
    synth?.addEventListener?.('voiceschanged', load);
    return () => synth?.removeEventListener?.('voiceschanged', load);
  }, []);

  const saveProfile = () => {
    updateSettings({ name: name.trim() });
    notify('Profile saved.');
  };

  /**
   * Save the typed connection in Cloudflare. The API key goes to Cloudflare only.
   * If Cloudflare is not set up (for example in a plain local preview), keep it in this browser.
   */
  const saveConnection = async (): Promise<{ cloud: boolean; code: string; note?: string } | null> => {
    const base = baseUrl.trim();
    if (!base) {
      notify('Add an API base URL first.');
      return null;
    }
    const draft = { ...s, name: s.name.trim(), apiBaseUrl: base, apiKey: apiKey.trim(), model: model.trim() };
    const code = s.syncCode || newSyncCode();
    try {
      const saved = await saveCloudSettings(code, draft);
      updateSettings({
        ...saved,
        apiKey: '',
        cloud: true,
        syncCode: code,
        hasKey: saved.hasKey,
        onboarded: s.onboarded,
      });
      setApiKey('');
      return { cloud: true, code };
    } catch (e) {
      const note = e instanceof Error ? e.message : 'Cloudflare is not available.';
      updateSettings({
        ...s,
        name: draft.name,
        apiBaseUrl: draft.apiBaseUrl,
        apiKey: draft.apiKey,
        model: draft.model,
        cloud: false,
      });
      return { cloud: false, code: '', note };
    }
  };

  const saveAi = async () => {
    setSaving(true);
    const r = await saveConnection();
    setSaving(false);
    if (!r) return;
    setTestResult(null);
    if (r.cloud) notify('Connection saved in Cloudflare.');
    else notify(`Saved in this browser only. ${r.note || ''}`.trim());
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    const r = await saveConnection();
    if (!r) {
      setTesting(false);
      return;
    }
    const res = await testConnection({
      apiBaseUrl: baseUrl.trim(),
      apiKey: r.cloud ? '' : apiKey.trim(),
      model: model.trim(),
      cloud: r.cloud,
      syncCode: r.code,
    });
    if (!r.cloud && r.note) res.message += ` (Cloudflare: ${r.note})`;
    setTestResult(res);
    setTesting(false);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(s.syncCode);
      notify('Sync code copied.');
    } catch {
      notify('Select the code and copy it by hand.');
    }
  };

  const loadFromCloud = async () => {
    const code = loadCode.trim();
    if (code.length < 16) {
      notify('Paste the full sync code.');
      return;
    }
    setBusyCloud(true);
    try {
      const loaded = await loadCloudSettings(code);
      updateSettings({ ...loaded, apiKey: '', cloud: true, syncCode: code, onboarded: true });
      setName(loaded.name);
      setBaseUrl(loaded.apiBaseUrl);
      setModel(loaded.model);
      setApiKey('');
      setLoadCode('');
      setTestResult(null);
      notify('Connection loaded from Cloudflare.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load from Cloudflare.');
    }
    setBusyCloud(false);
  };

  const enableNotify = async () => {
    const p = await requestNotifyPermission();
    setPerm(p);
    if (p === 'granted') {
      notify('Notifications are on.');
      showNotification('AI Reminder', 'Notifications are on. I will send your briefing at your set time.');
    } else if (p === 'denied') {
      notify('Notifications are blocked. Allow them in your browser settings.');
    }
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-reminder-backup-${dayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Backup file downloaded.');
  };

  const onImportFile = async (file: File) => {
    const text = await file.text();
    notify(importData(text) ? 'Data imported.' : 'That file is not a valid AI Reminder backup.');
  };

  const doReset = () => {
    if (!window.confirm('Delete all goals, check-ins, documents, chats and settings from this browser?')) return;
    resetAll();
    setName('');
    setBaseUrl('https://brewkeg.dev/v1');
    setApiKey('');
    setModel('brewkeg-nano');
    setLoadCode('');
    setTestResult(null);
    notify('All data on this device was reset.');
  };

  const online = isOnline(s);

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Preferences</p>
          <h1>Settings</h1>
          <p className="sub">Connect your AI, choose your voice, and set your reminder time.</p>
        </div>
      </div>

      <section className="card set-card">
        <div className="set-head">
          <span className="set-icon">
            <User size={18} />
          </span>
          <div>
            <h3>Profile</h3>
            <p className="muted">The agent uses this name to greet you.</p>
          </div>
        </div>
        <div className="set-row">
          <label className="field grow">
            <span>Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your first name" maxLength={40} />
          </label>
          <button className="btn btn-primary" onClick={saveProfile}>
            Save
          </button>
        </div>
      </section>

      <section className="card set-card">
        <div className="set-head">
          <span className="set-icon">
            <KeyRound size={18} />
          </span>
          <div>
            <h3>AI connection</h3>
            <p className="muted">Use any endpoint that follows the OpenAI chat format: brewkeg, OpenAI, Groq, OpenRouter, Together, Ollama, LM Studio and others.</p>
          </div>
          <span className={`status-pill ${online ? 'is-online' : ''}`}>
            <span className="dot" />
            {online ? 'Online' : 'Offline helper'}
          </span>
        </div>

        <div className="set-grid">
          <label className="field">
            <span>API base URL</span>
            <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://brewkeg.dev/v1" spellCheck={false} />
          </label>
          <label className="field">
            <span>Model</span>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="brewkeg-nano" spellCheck={false} list="model-options" />
            {/brewkeg/i.test(baseUrl) && (
              <em className="fine">
                Cheap brewkeg models: <b>brewkeg-free</b> (free, slower), <b>brewkeg-nano</b> (cheapest paid, 0.85×), <b>auto</b> (cheap for simple tasks).
                 brewkeg-pro costs more, brewkeg-ultra costs the most. Tap a chip to pick one.
 </em>
 )}
 {/brewkeg/i.test(baseUrl) && (
 <span className="model-chips">
 {['brewkeg-free', 'brewkeg-nano', 'auto', 'brewkeg-pro', 'brewkeg-ultra'].map((m) => (
 <button key={m} type="button" className={`chip ${model === m ? 'is-active' : ''}`} onClick={() => setModel(m)}>
 {m}
 </button>
 ))}
 </span>
 )}
 </label>
          <datalist id="model-options">
            <option value="brewkeg-free" />
            <option value="brewkeg-nano" />
            <option value="auto" />
            <option value="brewkeg-pro" />
            <option value="brewkeg-ultra" />
            <option value="gpt-6.1-sol" />
          </datalist>
          <label className="field span-2">
            <span>API key</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={cloud && s.hasKey ? 'Saved in Cloudflare. Type a new key to replace it.' : 'Paste your API key'}
              autoComplete="off"
              spellCheck={false}
            />
            <em className="fine">
              {cloud
                ? 'Stored in Cloudflare, not in this browser. Leave the key empty to keep the saved one.'
                : 'Not in Cloudflare yet. Save the connection to store it in Cloudflare. Until then the key stays in this browser.'}
            </em>
          </label>
        </div>

        {testResult && <p className={`test-result ${testResult.ok ? 'ok' : 'bad'}`}>{testResult.message}</p>}

        <div className="set-actions">
          <button className="btn btn-primary" onClick={() => void saveAi()} disabled={saving}>
            {saving ? 'Saving…' : 'Save connection'}
          </button>
          <button className="btn btn-ghost" onClick={() => void runTest()} disabled={testing || saving}>
            {testing ? 'Testing…' : 'Test connection'}
          </button>
        </div>

        {cloud ? (
          <div className="cloud-box">
            <div className="cloud-head">
              <Cloud size={15} />
              <span>Saved in Cloudflare. This sync code is the key to it. Keep it private.</span>
            </div>
            <div className="set-row">
              <label className="field grow">
                <span>Cloudflare sync code</span>
                <input
                  value={s.syncCode}
                  readOnly
                  onFocus={(e) => e.currentTarget.select()}
                  spellCheck={false}
                  className="code-input"
                />
              </label>
              <button className="btn btn-ghost" onClick={() => void copyCode()}>
                <Copy size={15} /> Copy code
              </button>
            </div>
          </div>
        ) : (
          <p className="fine">When the save works, Cloudflare stores the connection. The browser then keeps only the sync code, not the key.</p>
        )}

        <div className="set-row">
          <label className="field grow">
            <span>Already saved on another device? Paste its sync code</span>
            <input
              value={loadCode}
              onChange={(e) => setLoadCode(e.target.value)}
              placeholder="Sync code, for example ABCDEF-GHJKLM-NPQRST"
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <button className="btn btn-ghost" onClick={() => void loadFromCloud()} disabled={busyCloud || loadCode.trim().length < 16}>
            {busyCloud ? 'Loading…' : 'Load connection'}
          </button>
        </div>
      </section>

      <section className="card set-card">
        <div className="set-head">
          <span className="set-icon">
            <Volume2 size={18} />
          </span>
           <div>
 <h3>Voice</h3>
 <p className="muted">The agent stays quiet outside Live mode. It only speaks when you turn Live mode on.</p>
 </div>
          <button
            className={`switch ${s.speakReplies ? 'on' : ''}`}
            role="switch"
            aria-checked={s.speakReplies}
            aria-label="Speak replies"
            onClick={() => updateSettings({ speakReplies: !s.speakReplies })}
          >
            <span />
          </button>
        </div>

        <div className="set-row">
          <label className="field grow">
            <span>Voice</span>
            <select value={s.voiceURI} onChange={(e) => updateSettings({ voiceURI: e.target.value })}>
              <option value="">Automatic (default English voice)</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn btn-ghost"
            onClick={() => speak('Hello! I am Reminder. I will keep you on track with your goals.', { voiceURI: s.voiceURI })}
          >
            Test voice
          </button>
        </div>
      </section>

      <section className="card set-card">
        <div className="set-head">
          <span className="set-icon">
            <Bell size={18} />
          </span>
          <div>
            <h3>Daily reminder</h3>
            <p className="muted">The agent sends your morning briefing at this time and asks what you want to do today.</p>
          </div>
        </div>

         <div className="set-row">
 <label className="field grow">
 <span>Briefing time</span>
 <input type="time" value={s.briefingTime} onChange={(e) => updateSettings({ briefingTime: e.target.value || '07:00' })} />
 </label>
 <label className="field grow">
 <span>Your time zone</span>
 <select value={s.timezone} onChange={(e) => updateSettings({ timezone: e.target.value })}>
 <option value="">Automatic (this device)</option>
 {TIMEZONES.map((tz) => (
 <option key={tz.value} value={tz.value}>
 {tz.label}
 </option>
 ))}
 </select>
 </label>
          <button className="btn btn-ghost" onClick={() => void enableNotify()} disabled={perm === 'granted' || perm === 'unsupported'}>
            {perm === 'granted' ? 'Notifications are on' : perm === 'unsupported' ? 'Not supported here' : 'Enable notifications'}
          </button>
        </div>
        <p className="fine">
          Reminders work while AI Reminder is open in a tab or installed as an app. For alerts on your phone when the app is closed, the next
          step is a push notification service.
        </p>
      </section>

      <section className="card set-card">
        <div className="set-head">
          <span className="set-icon">
            <Download size={18} />
          </span>
          <div>
            <h3>Your data</h3>
            <p className="muted">Goals, chats and documents are saved in this browser. The AI connection can be saved in Cloudflare. Make a backup before you clear your browser data.</p>
          </div>
        </div>
        <div className="set-actions">
          <button className="btn btn-ghost" onClick={exportData}>
            <Download size={16} /> Export backup
          </button>
          <button className="btn btn-ghost" onClick={() => importRef.current?.click()}>
            <Upload size={16} /> Import backup
          </button>
          <button className="btn btn-danger-ghost" onClick={doReset}>
            <RotateCcw size={16} /> Reset all data
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImportFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </section>
    </div>
  );
}
