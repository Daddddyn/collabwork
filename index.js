// collabwork-files: Cloudflare Worker for photo/PDF uploads, serving, and cleanup.
// Bindings: R2 bucket "BUCKET". Variables: SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_ORIGIN. Secret: SUPABASE_SERVICE_KEY.
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' }
const MAX = { 'image/webp': 2e6, 'image/jpeg': 2e6, 'application/pdf': 5e6 }
const json = (o, s, h) => new Response(JSON.stringify(o), { status: s, headers: { ...h, 'Content-Type': 'application/json' } })

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET,PUT,OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization,Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    const url = new URL(req.url)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    if (req.method === 'PUT' && url.pathname === '/upload') {
      const type = (req.headers.get('Content-Type') || '').split(';')[0]
      if (!EXT[type]) return json({ error: 'Only photos and PDFs are allowed.' }, 415, cors)
      const len = Number(req.headers.get('Content-Length')) || 0
      if (!len || len > MAX[type]) return json({ error: 'That file is too large.' }, 413, cors)
      const auth = req.headers.get('Authorization') || ''
      const who = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey: env.SUPABASE_ANON_KEY } })
      if (!who.ok) return json({ error: 'Please sign in again.' }, 401, cors)
      const { id } = await who.json()
      const prof = await fetch(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${id}&select=banned`, { headers: { Authorization: auth, apikey: env.SUPABASE_ANON_KEY } })
      const row = prof.ok ? (await prof.json())[0] : null
      if (!row || row.banned) return json({ error: 'This account cannot upload.' }, 403, cors)
      const key = `u/${id}/${crypto.randomUUID()}.${EXT[type]}`
      await env.BUCKET.put(key, req.body, { httpMetadata: { contentType: type } })
      return json({ key }, 200, cors)
    }

    if (req.method === 'GET' && url.pathname.startsWith('/f/')) {
      const key = decodeURIComponent(url.pathname.slice(3))
      if (!/^u\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg|pdf)$/.test(key)) return new Response('Not found', { status: 404, headers: cors })
      const obj = await env.BUCKET.get(key)
      if (!obj) return new Response('This file has expired.', { status: 404, headers: cors })
      const h = new Headers(cors)
      obj.writeHttpMetadata(h)
      h.set('ETag', obj.httpEtag)
      h.set('Cache-Control', 'public, max-age=31536000, immutable')
      h.set('X-Content-Type-Options', 'nosniff')
      return new Response(obj.body, { headers: h })
    }
    return new Response('Not found', { status: 404, headers: cors })
  },

  // Runs on a schedule: deletes files of expired or removed posts.
  async scheduled(_event, env) {
    const H = { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}` }
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/deleted_files?select=key&limit=500`, { headers: H })
    if (!r.ok) return
    const keys = (await r.json()).map(x => x.key)
    if (!keys.length) return
    await env.BUCKET.delete(keys)
    await fetch(`${env.SUPABASE_URL}/rest/v1/deleted_files?key=in.(${keys.map(k => `"${k}"`).join(',')})`, { method: 'DELETE', headers: H })
  },
}
