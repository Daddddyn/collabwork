import { Routes, Route, NavLink, useLocation, Navigate } from 'react-router-dom'
import { useAuth } from './auth'
import Home from './pages/Home'
import Account from './pages/Account'
import Admin from './pages/Admin'

export default function App() {
  const { profile } = useAuth()
  const { pathname } = useLocation()
  return (
    <>
      <header className="bar">
        <NavLink to="/" className="brand" aria-label="collabwork home">collabwork</NavLink>
        <nav>
          <NavLink to="/" end>Classes</NavLink>
          {profile && profile.role !== 'member' && <NavLink to="/admin">{profile.role === 'admin' ? 'Admin' : 'Moderate'}</NavLink>}
          <NavLink to="/account">{profile ? profile.alias : 'Sign in'}</NavLink>
        </nav>
      </header>
      <main key={pathname} className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/account" element={<Account />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}
