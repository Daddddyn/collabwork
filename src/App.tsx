import { useEffect, useState } from 'react'
import { Routes, Route, NavLink, useLocation, Navigate } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import { supabase } from './lib/supabase'
import { useAuth } from './auth'
import Home from './pages/Home'
import ClassPage from './pages/Class'
import PostPage from './pages/Post'
import Inbox from './pages/Inbox'
import Account from './pages/Account'
import Admin from './pages/Admin'
import Debug from './pages/Debug'

export default function App() {
  const { session, profile } = useAuth()
  const { pathname } = useLocation()
  const [unread, setUnread] = useState(0)
  const [update, setUpdate] = useState<null | (() => void)>(null)

  useEffect(() => { const u = registerSW({ onNeedRefresh() { setUpdate(() => () => u(true)) } }) }, [])
  const uid = session?.user.id
  useEffect(() => {
    if (!uid) { setUnread(0); return }
    const count = () => supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false).then(({ count }) => setUnread(count ?? 0))
    count()
    const ch = supabase.channel('inbox-' + uid).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, count).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [uid, pathname])

  return (
    <>
      <header className="bar">
        <NavLink to="/" className="brand" aria-label="collabwork home">collabwork</NavLink>
        <nav>
          <NavLink to="/" end>Classes</NavLink>
          {session && <NavLink to="/inbox">Inbox{unread > 0 && <span className="nbadge">{unread > 9 ? '9+' : unread}</span>}</NavLink>}
          {profile && profile.role !== 'member' && <NavLink to="/admin">{profile.role === 'admin' ? 'Admin' : 'Moderate'}</NavLink>}
          <NavLink to="/account">{profile ? profile.alias : 'Sign in'}</NavLink>
        </nav>
      </header>
      <main key={pathname} className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/c/:id" element={<ClassPage />} />
          <Route path="/p/:id" element={<PostPage />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/account" element={<Account />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/debug" element={<Debug />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {update && <div className="toast" role="status">A new version is ready. <button className="link" onClick={update}>Update now</button></div>}
    </>
  )
}
