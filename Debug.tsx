import { useState } from 'react'
import { readLog } from '../lib/authlog'
import { useAuth } from '../auth'

export default function Debug() {
  const { session, profile } = useAuth(); const [copied, setCopied] = useState(false)
  const lines = readLog()
  async function reset() {
    Object.keys(localStorage).filter(k => k.startsWith('sb-') || k.startsWith('collabwork-') || k === 'cw-authlog').forEach(k => localStorage.removeItem(k))
    sessionStorage.clear()
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) ?? []
    await Promise.all(regs.map(r => r.unregister()))
    if ('caches' in window) await Promise.all((await caches.keys()).map(k => caches.delete(k)))
    window.location.replace(import.meta.env.BASE_URL)
  }
  return (
    <section className="panel">
      <h1>Sign-in diagnostics</h1>
      <p className="dim small">Version {__BUILD__} · {session ? `signed in${profile ? ` as ${profile.role}` : ''}` : 'signed out'}</p>
      <pre className="log">{lines.join('\n') || 'No events recorded yet.'}</pre>
      <div className="row wrap">
        <button className="ghost" onClick={async () => { await navigator.clipboard?.writeText(lines.join('\n')); setCopied(true) }}>{copied ? 'Copied' : 'Copy log'}</button>
        <button className="ghost" onClick={reset}>Reset this device and reload</button>
      </div>
    </section>
  )
}
