const KEY = 'cw-authlog'
export const readLog = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
export const log = (m: string) => {
  try { const a = readLog(); a.push(new Date().toISOString().slice(11, 19) + ' ' + m); localStorage.setItem(KEY, JSON.stringify(a.slice(-60))) } catch { /* storage blocked */ }
}
