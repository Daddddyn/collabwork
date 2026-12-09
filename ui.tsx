export const day = (d: string) => new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
export const ago = (t: string) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(t).getTime()) / 60000))
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`
}
export const Stamp = ({ by }: { by?: string | null }) => (
  <span className="stamp" title={by ? `Stamped by ${by}` : 'Stamped by a moderator'}>Trusted</span>
)
