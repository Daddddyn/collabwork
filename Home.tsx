import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'

type Subject = { id: string; name: string; grade_level: string | null }

export default function Home() {
  const { session } = useAuth()
  const [subjects, setSubjects] = useState<Subject[] | null>(null)
  const [watched, setWatched] = useState<Set<string>>(new Set())

  useEffect(() => {
    supabase.from('subjects').select('id,name,grade_level').order('grade_level').order('name')
      .then(({ data }) => setSubjects((data as Subject[]) ?? []))
  }, [])
  useEffect(() => {
    if (!session) { setWatched(new Set()); return }
    supabase.from('watches').select('subject_id')
      .then(({ data }) => setWatched(new Set((data ?? []).map(w => w.subject_id as string))))
  }, [session])

  async function toggle(id: string) {
    if (!session) return
    const on = watched.has(id)
    const flip = (add: boolean) => setWatched(w => { const n = new Set(w); add ? n.add(id) : n.delete(id); return n })
    flip(!on)
    const { error } = on
      ? await supabase.from('watches').delete().eq('subject_id', id).eq('user_id', session.user.id)
      : await supabase.from('watches').insert({ subject_id: id, user_id: session.user.id })
    if (error) flip(on)
  }

  return (
    <>
      <section className="hero">
        <h1>Pick your class. See what other people turned in.</h1>
        <p>Share your own work, learn from theirs, and get a notification when the assignment you're waiting on is posted.</p>
      </section>
      {subjects === null && <p className="dim">Loading classes…</p>}
      {subjects?.length === 0 && <p className="empty">No classes yet. An admin adds them from the Admin tab.</p>}
      <div className="grid">
        {subjects?.map(s => (
          <article className="card" key={s.id}>
            <div className="tab">{s.grade_level || 'All grades'}</div>
            <h2><Link to={`/c/${s.id}`}>{s.name}</Link></h2>
            {session
              ? <button className="bell" aria-pressed={watched.has(s.id)} onClick={() => toggle(s.id)}>
                  {watched.has(s.id) ? 'Watching for new posts' : 'Notify me of new posts'}
                </button>
              : <Link className="bell" to="/account">Sign in to get notified</Link>}
          </article>
        ))}
      </div>
    </>
  )
}
