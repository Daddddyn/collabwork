import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import { Stamp, day, ago } from '../ui'
import { uploadAll, fileUrl } from '../lib/upload'

export default function ClassPage() {
  const { id } = useParams(); const { session } = useAuth(); const nav = useNavigate()
  const [subject, setSubject] = useState<any>(null); const [posts, setPosts] = useState<any[] | null>(null)
  const [trustedOnly, setTrustedOnly] = useState(false); const [open, setOpen] = useState(false)
  const [f, setF] = useState({ title: '', body: '', due: '' }); const [err, setErr] = useState('')
  const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState('')

  useEffect(() => {
    supabase.from('subjects').select('name,grade_level').eq('id', id).maybeSingle().then(({ data }) => setSubject(data))
    supabase.from('posts').select('id,title,files,due_date,trusted,created_at,author:profiles!author_id(alias)')
      .eq('subject_id', id).order('created_at', { ascending: false }).then(({ data }) => setPosts(data ?? []))
  }, [id])

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('')
    let uploaded: any[] = []
    try { uploaded = await uploadAll(files, setBusy) } catch (x: any) { setBusy(''); return setErr(x.message) }
    setBusy('Posting…')
    const { data, error } = await supabase.from('posts').insert({
      subject_id: id, author_id: session!.user.id, title: f.title.trim(), body: f.body.trim(), due_date: f.due || null, files: uploaded
    }).select('id').single()
    setBusy('')
    if (error) return setErr(error.message)
    nav(`/p/${data.id}`)
  }

  if (subject === null && posts) return <p className="empty">This class doesn't exist.</p>
  const thumb = (p: any) => { const t = (p.files ?? []).find((x: any) => x.type === 'image'); return t ? fileUrl(t.thumb || t.key) : '' }
  const shown = (posts ?? []).filter(p => !trustedOnly || p.trusted)
  return (
    <>
      <p><Link to="/" className="dim">All classes</Link></p>
      <div className="row wrap between">
        <h1 className="sub">{subject?.name}<span className="dim"> {subject?.grade_level}</span></h1>
        {session ? <button className="primary" onClick={() => setOpen(o => !o)}>{open ? 'Cancel' : 'Share your work'}</button>
          : <Link className="bell" to="/account">Sign in to post</Link>}
      </div>
      {open && (
        <form className="panel stack" onSubmit={submit}>
          <label htmlFor="t">Title</label>
          <input id="t" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} minLength={3} maxLength={120} placeholder="Chapter 4 worksheet" required />
          <label htmlFor="b">Your work and notes</label>
          <textarea id="b" value={f.body} onChange={e => setF({ ...f, body: e.target.value })} maxLength={5000} rows={6} placeholder="Answers, steps, what tripped you up…" />
          <label htmlFor="d">Due date</label>
          <input id="d" type="date" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} />
          <label className="ghost pick">Add photos or PDFs ({files.length}/6)
            <input className="vh" type="file" accept="image/*,application/pdf" multiple onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; setFiles(x => [...x, ...picked].slice(0, 6)) }} />
          </label>
          {files.map((x, i) => <p key={i} className="small row">{x.name}<button type="button" className="link" onClick={() => setFiles(fs => fs.filter((_, j) => j !== i))}>Remove</button></p>)}
          <p className="dim small">The post is deleted 2 days after the due date. With no date it lasts 14 days.</p>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="primary" disabled={!!busy}>{busy || 'Post'}</button>
        </form>
      )}
      <div className="row"><button className="chip" aria-pressed={trustedOnly} onClick={() => setTrustedOnly(t => !t)}>Trusted only</button></div>
      {posts === null && <p className="dim">Loading…</p>}
      {posts && shown.length === 0 && <p className="empty">{trustedOnly ? 'Nothing stamped yet.' : 'No posts yet. Be the first to share.'}</p>}
      <ul className="posts">
        {shown.map(p => (
          <li key={p.id}><Link to={`/p/${p.id}`} className="prow">
            <span><strong>{p.title}</strong><br /><span className="dim small">{p.author?.alias ?? 'someone'} · {ago(p.created_at)}{p.due_date && ` · due ${day(p.due_date)}`}</span></span>
            <span className="row">{thumb(p) && <img className="thumb" src={thumb(p)} alt="" loading="lazy" />}{p.trusted && <Stamp />}</span>
          </Link></li>
        ))}
      </ul>
    </>
  )
}
