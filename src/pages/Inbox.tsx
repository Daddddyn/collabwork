import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'
import { ago } from '../ui'

const text = (n: any) => n.kind === 'reply' ? `${n.comment?.profiles?.alias ?? 'Someone'} replied on` : n.kind === 'stamped' ? 'A moderator stamped your post' : 'New post in a class you watch:'

export default function Inbox() {
  const { session, loading } = useAuth(); const [list, setList] = useState<any[] | null>(null)
  const load = useCallback(() => supabase.from('notifications')
    .select('id,kind,read,created_at,post:posts(id,title),comment:comments(profiles(alias))')
    .order('created_at', { ascending: false }).limit(50).then(({ data }) => setList(data ?? [])), [])
  useEffect(() => { if (session) load() }, [session, load])
  const readAll = async () => { await supabase.from('notifications').update({ read: true }).eq('read', false); load() }
  const open = (id: number) => { supabase.from('notifications').update({ read: true }).eq('id', id).then(() => {}) }

  if (loading) return <p className="dim">Loading…</p>
  if (!session) return <section className="panel narrow"><h1>Notifications</h1><p>Sign in to get replies and new-post alerts here.</p><Link className="primary" to="/account">Sign in</Link></section>
  return (
    <>
      <div className="row wrap between"><h1 className="sub">Notifications</h1>{list?.some(n => !n.read) && <button className="ghost" onClick={readAll}>Mark all read</button>}</div>
      {list?.length === 0 && <p className="empty">Nothing yet. Watch a class from the Classes page to hear when a new post appears.</p>}
      <ul className="posts">{list?.map(n => (
        <li key={n.id}><Link to={`/p/${n.post?.id}`} className={`prow${n.read ? '' : ' unread'}`} onClick={() => open(n.id)}>
          <span>{text(n)} <strong>{n.post?.title}</strong><br /><span className="dim small">{ago(n.created_at)}</span></span>
        </Link></li>))}</ul>
    </>
  )
}
