import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { AuthProvider } from './auth'
import { log, jwtInfo } from './lib/authlog'
import App from './App'
import './styles.css'

// Finish Google sign-in exactly once. The code is removed from the URL first, so a reload can never reuse it.
async function boot() {
  const u = new URL(window.location.href)
  const code = u.searchParams.get('code')
  const problem = u.searchParams.get('error_description')
  if (code || problem) window.history.replaceState({}, '', u.pathname + u.hash)
  log(`load ${__BUILD__} code=${code ? 'yes' : 'no'}${problem ? ' error=' + problem : ''}`)
  if (problem) sessionStorage.setItem('authError', problem)
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    log('exchange ' + (error ? 'FAILED ' + error.message : 'ok ' + jwtInfo(data.session?.access_token)))
    if (error) sessionStorage.setItem('authError', error.message)
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode><HashRouter><AuthProvider><App /></AuthProvider></HashRouter></StrictMode>
  )
}
boot()
