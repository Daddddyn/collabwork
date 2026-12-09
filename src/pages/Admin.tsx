import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'

type Subject = { id: string; name: string; grade_level: string | null }

function SignIn() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState('')
  async function go(e: FormEvent) {
    e.preventDefault(); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
    if (error) setErr('Email or password is wrong.')
  }
  return (
    <section className="panel narrow">
      <h1>Admin sign in</h1>
      <form onSubmit={go}>
        <label htmlFor="em">Email</label>
        <input id="em" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required />
        <label htmlFor="pw">Password</label>
        <input id="pw" type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} required />
        {err && <p className="error" role="alert">{err}</p>}
        <button className="primary">Sign in</button>
      </form>
    </section>
  )
}

function Subjects() {
  const [list, setList] = useState<Subject[]>([]); const [name, setName] = useState(''); const [grade, setGrade] = useState(''); const [err, setErr] = useState('')
  const load = () => supabase.from('subjects').select('id,name,grade_level').order('grade_level').order('name').then(({ data }) => setList((data as Subject[]) ?? []))
  useEffect(() => { load() }, [])
  async function add(e: FormEvent) {
    e.preventDefault(); setErr('')
    const { error } = await supabase.from('subjects').insert({ name: name.trim(), grade_level: grade.trim() || null })
    if (error) return setErr(error.code === '23505' ? 'That class already exists.' : 'Could not add the class.')
    setName(''); setGrade(''); load()
  }
  async function remove(s: Subject) {
    if (!window.confirm(`Delete ${s.name}? Every post and comment in it is deleted too.`)) return
    await supabase.from('subjects').delete().eq('id', s.id); load()
  }
  return (
    <section className="panel">
      <h1>Classes</h1>
      <form onSubmit={add} className="row wrap">
        <input aria-label="Class name" placeholder="Honors Biology" value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={60} required />
        <input aria-label="Grade level" placeholder="Grade 10" value={grade} onChange={e => setGrade(e.target.value)} maxLength={20} />
        <button className="primary">Add class</button>
      </form>
      {err && <p className="error" role="alert">{err}</p>}
      <ul className="list">
        {list.map(s => <li key={s.id}><span>{s.name} <span className="dim">{s.grade_level}</span></span><button className="ghost" onClick={() => remove(s)}>Delete</button></li>)}
      </ul>
    </section>
  )
}

export default function Admin() {
  const { session, profile, loading } = useAuth()
  if (loading) return <p className="dim">Loading…</p>
  if (!session) return <SignIn />
  if (!profile) return <p className="dim">Loading…</p>
  if (profile.role === 'member') return <section className="panel narrow"><h1>Moderators only</h1><p>This account isn't a moderator. If it should be, ask the admin to promote it.</p></section>
  if (profile.role === 'moderator') return <section className="panel narrow"><h1>Moderator tools</h1><p>Open any post in your classes to lock a thread or remove posts and comments. Only the admin can stamp posts as trusted.</p></section>
  return <Subjects />
}
