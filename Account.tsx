import { FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth'

export default function Account() {
  const { session, profile, loading, refresh } = useAuth()
  const [alias, setAlias] = useState('')
  const [msg, setMsg] = useState('')
  const [authErr] = useState(() => { const e = sessionStorage.getItem('authError'); sessionStorage.removeItem('authError'); return e })
  useEffect(() => { if (profile) setAlias(profile.alias) }, [profile])

  const google = () => supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + import.meta.env.BASE_URL }
  })

  async function save(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('profiles').update({ alias: alias.trim() }).eq('id', session!.user.id)
    setMsg(error ? 'Names must be 2 to 24 characters.' : 'Name saved.')
    if (!error) refresh()
  }

  if (loading) return <p className="dim">Loading…</p>
  if (!session) return (
    <section className="panel narrow">
      <h1>Sign in</h1>
      <p>Browsing is open to everyone. Sign in with Google to post, comment, and get notifications. Other students only see the display name you choose, never your Google name or email.</p>
      {authErr && <p className="error" role="alert">Sign-in failed: {authErr}</p>}
      <button className="primary" onClick={google}>Continue with Google</button>
      <p className="small dim"><Link to="/debug">Trouble signing in?</Link></p>
    </section>
  )
  return (
    <section className="panel narrow">
      <h1>Your account</h1>
      <form onSubmit={save}>
        <label htmlFor="alias">Display name</label>
        <input id="alias" value={alias} onChange={e => setAlias(e.target.value)} minLength={2} maxLength={24} required />
        <div className="row"><button className="primary">Save name</button><span className="dim" role="status">{msg}</span></div>
      </form>
      {profile?.banned && <p className="error">This account is restricted from posting.</p>}
      <button className="ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
      <p className="small dim"><Link to="/debug">Trouble signing in?</Link></p>
    </section>
  )
}
