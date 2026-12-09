const KEY = 'cw-authlog'
export const readLog = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
export const log = (m: string) => {
  try { const a = readLog(); a.push(new Date().toISOString().slice(11, 19) + ' ' + m); localStorage.setItem(KEY, JSON.stringify(a.slice(-60))) } catch { /* storage blocked */ }
}
// token lifetime and how far this device's clock is ahead of the server (+) or behind (-)
export const jwtInfo = (t?: string) => {
  try {
    const p = JSON.parse(atob(t!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return `life=${p.exp - p.iat}s clockAhead=${Math.round(Date.now() / 1000 - p.iat)}s`
  } catch { return '' }
}
