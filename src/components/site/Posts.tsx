import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { loadPosts, savePost, type PostItem } from '../../lib/cloud';

export function Posts() {
 const [items, setItems] = useState<PostItem[]>([]);
 const [title, setTitle] = useState('');
 const [text, setText] = useState('');
 const [image, setImage] = useState('');
 const [err, setErr] = useState('');
 const [busy, setBusy] = useState(false);
 const fileRef = useRef<HTMLInputElement>(null);

 useEffect(() => {
 let alive = true;
 loadPosts()
 .then((list) => {
 if (alive) setItems(list);
 });
 return () => {
 alive = false;
 };
 }, []);

 const onFile = (e: ChangeEvent<HTMLInputElement>) => {
 const f = e.target.files && e.target.files[0];
 if (!f) return;
 const reader = new FileReader();
 reader.onload = () => setImage(String(reader.result || ''));
 reader.readAsDataURL(f);
 };

 const submit = async (e: FormEvent) => {
 e.preventDefault();
 setErr('');
 setBusy(true);
 const ok = await savePost({ title: title.trim(), text: text.trim(), image: image.trim() });
 setBusy(false);
 if (!ok) {
 setErr('Sign in to post.');
 return;
 }
 setTitle('');
 setText('');
 setImage('');
 loadPosts()
 .then((list) => setItems(list));
 };

 return (
 <section className="site-text center">
 <p className="eyebrow">Encourage others</p>
 <h2>Share a goal or a cheer</h2>
 <p className="sub">Post a goal update or an image to cheer on other users.</p>
 <form className="post-form" onSubmit={submit}>
 <label className="field">
 <span>Title</span>
 <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="My goal for today" maxLength={120} />
 </label>
 <label className="field">
 <span>Text</span>
 <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Done my morning run!" rows={3} maxLength={2000} />
 </label>
 <label className="field">
 <span>Image (optional)</span>
 <input type="file" accept="image/*" onChange={onFile} ref={fileRef} />
 </label>
 {err ? <p className="muted">{err}</p> : null}
 <button className="btn btn-primary" disabled={busy || (!title.trim() && !text.trim())}>
 <Send size={15} /> Post
 </button>
 </form>

 <div className="hist-days">
 {items.map((p) => (
 <div key={p.id} className="hist-row">
 <span className="hist-main">
 <span className="hist-title">{p.title || 'Post'}</span>
 <span className="hist-meta">{p.text}</span>
 </span>
 {p.image ? <img className="post-image" src={p.image} alt="" /> : null}
 </div>
 ))}
 </div>
 </section>
 );
}
