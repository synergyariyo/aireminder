import { useRef, useState, type DragEvent } from 'react';
import { FileText, Trash2, Upload } from 'lucide-react';
import { useStore } from '../store';
import { fileToDoc, isTextFile, MAX_FILE_BYTES } from '../lib/docs';
import { fmtSize } from '../lib/util';
import { docChars, planLimits, PRO_UPGRADE_HINT } from '../lib/plan';

export function Documents() {
  const { state, isPro, addDoc, removeDoc, notify } = useStore();
  const lim = planLimits(isPro ? 'pro' : 'free');
  const usedChars = docChars(state.docs);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy(true);
    let added = 0;
    let other = 0;
    let skipped = 0;
    for (const file of list) {
      if (file.size > MAX_FILE_BYTES) {
        skipped++;
        continue;
      }
      const doc = await fileToDoc(file);
      addDoc(doc);
      added++;
      if (!isTextFile(file)) other++;
    }
    setBusy(false);
    const parts = [added ? `Added ${added} document${added === 1 ? '' : 's'}.` : 'No documents were added.'];
    if (other) parts.push(`${other} file${other === 1 ? '' : 's'} saved by name only. Text is read from txt, md, csv, json and log files.`);
    if (skipped) parts.push(`${skipped} file${skipped === 1 ? ' was' : 's were'} too large (max 2 MB).`);
    notify(parts.join(' '));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">Knowledge</p>
          <h1>Documents</h1>
          <p className="sub"> Add notes, plans, scriptures and lists. Your agent reads them when it answers you in chat.</p>
          <p className="plan-note">
            {isPro ? 'Reminder Pro' : 'Free plan'}: {state.docs.length} of {lim.docs} documents · {usedChars.toLocaleString()} of {lim.docChars.toLocaleString()} characters.
            {isPro ? ' Priority backup and sync are on for your scriptures and notes.' : ` Pro gives up to ${planLimits('pro').docs} documents and priority backup for scriptures. ${PRO_UPGRADE_HINT}`}
          </p>
        </div>
      </div>

      <div
        className={`card dropzone ${drag ? 'is-drag' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
      >
        <span className="drop-icon">
          <Upload size={22} />
        </span>
        <h3>{busy ? 'Reading files…' : 'Drop files here, or choose them'}</h3>
        <p className="muted">Text is read from .txt, .md, .csv, .json and .log files (up to 2 MB each). Other files are saved by name only.</p>
        <button className="btn btn-primary" onClick={() => inputRef.current?.click()} disabled={busy}>
          <Upload size={16} /> Choose files
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {state.docs.length === 0 ? (
        <div className="card empty-card">
          <p>No documents yet. Your files will show up here.</p>
        </div>
      ) : (
        <div className="doc-list">
          {state.docs.map((d) => (
            <article key={d.id} className="card doc-card">
              <div className="doc-icon">
                <FileText size={20} />
              </div>
              <div className="doc-main">
                <div className="doc-top">
                  <strong>{d.name}</strong>
                  <span className={`doc-kind ${d.kind === 'text' ? 'ok' : ''}`}>{d.kind === 'text' ? 'Text ready' : 'Name only'}</span>
                </div>
                <span className="muted small">
                  {fmtSize(d.size)} · Added {new Date(d.addedAt).toLocaleDateString()}
                </span>
                {d.text && (
                  <pre className="doc-preview">
                    {d.text.slice(0, 280)}
                    {d.text.length > 280 ? '…' : ''}
                  </pre>
                )}
              </div>
              <button className="icon-btn danger" title="Remove document" onClick={() => removeDoc(d.id)}>
                <Trash2 size={16} />
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
