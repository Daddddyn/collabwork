import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import { Stamp, day, ago } from '../ui'
import { fileUrl } from '../lib/upload'

export default function PostPage() {
  const { id } = useParams(); const { session, profile } = useAuth(); const nav = useNavigate()
  const [p, setP] = useState<any>(null); const [gone, setGone] = useState(false)
  const [cs, setCs] = useState<any[]>([]); const [text, setText] = useState(''); const [reply, setReply] = useState<any>(null); const [err, setErr] = useState('')

  const loadPost = useCallback(() => supabase.from('posts')
    .select('id,subject_id,author_id,title,body,due_date,trusted,locked,files,subject:subjects(name),author:profiles!author_id(alias),stamper:profiles!trusted_by(alias)')
    .eq('id', id).maybeSingle().then(({ data }) => (data ? setP(data) : setGone(true))), [id])
  const loadC = useCallback(() => supabase.from('comments')
    .select('id,body,created_at,parent_id,is_moderator,author_id,author:profiles!author_id(alias)')
    .eq('post_id', id).order('created_at').then(({ data }) => setCs(data ?? [])), [id])

  useEffect(() => {
    loadPost(); loadC()
    const ch = supabase.channel('post-' + id).on('postgres_changes',
      { event: '*', schema: 'public', table: 'comments', filter: `post_id=eq.${id}` }, () => loadC()).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [id, loadPost, loadC])

  const uid = session?.user.id
  const mod = !!profile && profile.role !== 'member'
  async function patch(v: object) {
    setErr('')
    const { data, error } = await supabase.from('posts').update(v).eq('id', id).select('id')
    if (error) setErr(error.message); else if (!data?.length) setErr("You don't moderate this class."); else loadPost()
  }
  async function delPost() {
    if (!window.confirm('Delete this post and its comments?')) return
    const { error } = await supabase.from('posts').delete().eq('id', id)
    if (error) setErr(error.message); else nav(`/c/${p.subject_id}`, { replace: true })
  }
  async function send(e: FormEvent) {
    e.preventDefault(); setErr('')
    const { error } = await supabase.from('comments').insert({ post_id: id, author_id: uid, body: text.trim(), parent_id: reply?.id ?? null })
    if (error) return setErr(error.message)
    setText(''); setReply(null); loadC()
  }
  async function delComment(cid: string) { await supabase.from('comments').delete().eq('id', cid); loadC() }

  const Thread = ({ parent, depth }: { parent: string | null; depth: number }) => (
    <>{cs.filter(c => c.parent_id === parent).map(c => (
      <div key={c.id} className="comment" style={{ marginLeft: Math.min(depth, 3) * 18 }}>
        <div className="small"><strong>{c.author?.alias ?? 'someone'}</strong>{c.is_moderator && <span className="badge">Moderator</span>} <span className="dim">{ago(c.created_at)}</span></div>
        <p>{c.body}</p>
        <div className="small">
          {uid && !(p.locked && !mod) && <button className="link" onClick={() => setReply(c)}>Reply</button>}
          {(c.author_id === uid || mod) && <button className="link" onClick={() => delComment(c.id)}>Delete</button>}
        </div>
        <Thread parent={c.id} depth={depth + 1} />
      </div>))}</>
  )

  if (gone) return <p className="empty">This post is gone. Posts are removed 2 days after their due date.</p>
  if (!p) return <p className="dim">Loading…</p>
  return (
    <article>
      <p><Link to={`/c/${p.subject_id}`} className="dim">{p.subject?.name}</Link></p>
      <div className="row wrap between"><h1 className="sub">{p.title}</h1>{p.trusted && <Stamp by={p.stamper?.alias} />}</div>
      <p className="dim small">{p.author?.alias ?? 'someone'}{p.due_date && ` · due ${day(p.due_date)}`}{p.trusted && p.stamper && ` · stamped by ${p.stamper.alias}`}{!p.trusted && ' · not reviewed by a moderator'}</p>
      {p.body && <p className="body">{p.body}</p>}
      {(p.files ?? []).length > 0 && <div className="files">{p.files.map((x: any) => x.type === 'pdf'
        ? <a key={x.key} className="pdf" href={fileUrl(x.key)} target="_blank" rel="noopener noreferrer">{x.name || 'PDF'}</a>
        : <a key={x.key} href={fileUrl(x.key)} target="_blank" rel="noopener noreferrer"><img src={fileUrl(x.key)} alt={x.name || 'Shared work'} loading="lazy" /></a>)}</div>}
      <div className="row wrap">
        {profile?.role === 'admin' && <button className="ghost" onClick={() => patch({ trusted: !p.trusted })}>{p.trusted ? 'Remove stamp' : 'Stamp as trusted'}</button>}
        {mod && <button className="ghost" onClick={() => patch({ locked: !p.locked })}>{p.locked ? 'Unlock thread' : 'Lock thread'}</button>}
        {(p.author_id === uid || mod) && <button className="ghost" onClick={delPost}>Delete post</button>}
      </div>
      <h2 className="gap">Discussion</h2>
      {err && <p className="error" role="alert">{err}</p>}
      {cs.length === 0 && <p className="dim">No comments yet.</p>}
      <Thread parent={null} depth={0} />
      {!uid ? <p><Link className="bell" to="/account">Sign in to comment</Link></p>
        : p.locked && !mod ? <p className="dim">This thread is locked.</p>
        : <form className="stack" onSubmit={send}>
            {reply && <p className="small dim">Replying to {reply.author?.alias} <button type="button" className="link" onClick={() => setReply(null)}>Cancel</button></p>}
            <textarea aria-label="Comment" rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} placeholder="Add a comment" required />
            <button className="primary">Comment</button>
          </form>}
    </article>
  )
}
