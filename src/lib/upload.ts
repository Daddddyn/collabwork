import { supabase } from './supabase'

const BASE = ((import.meta.env.VITE_UPLOAD_URL as string) || '').replace(/\/$/, '')
export const fileUrl = (key: string) => `${BASE}/f/${key}`
export type Stored = { key: string; thumb?: string; type: 'image' | 'pdf'; name: string }

const encode = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((res, rej) =>
  c.toBlob(b => {
    if (b && b.type === 'image/webp') return res(b)
    c.toBlob(j => (j ? res(j) : rej(new Error('Could not process the photo.'))), 'image/jpeg', q)
  }, 'image/webp', q))

async function shrink(bmp: ImageBitmap, max: number, q: number) {
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return encode(c, q)
}

async function put(blob: Blob, token: string) {
  const r = await fetch(`${BASE}/upload`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': blob.type }, body: blob })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || 'Upload failed. Try again.')
  return j.key as string
}

export async function uploadAll(files: File[], progress: (m: string) => void): Promise<Stored[]> {
  if (!files.length) return []
  if (!BASE) throw new Error('Uploads are not set up yet.')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Please sign in again.')
  const out: Stored[] = []
  for (let i = 0; i < files.length; i++) {
    const f = files[i]
    progress(`Uploading ${i + 1} of ${files.length}…`)
    if (f.type === 'application/pdf') {
      if (f.size > 5e6) throw new Error(`${f.name} is over 5 MB.`)
      out.push({ key: await put(f, token), type: 'pdf', name: f.name.slice(0, 80) })
    } else if (f.type.startsWith('image/')) {
      const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(f)).catch(() => { throw new Error(`${f.name} can't be read as a photo.`) })
      const big = await shrink(bmp, 1800, 0.82)
      const small = await shrink(bmp, 400, 0.7)
      out.push({ key: await put(big, token), thumb: await put(small, token), type: 'image', name: f.name.slice(0, 80) })
    } else throw new Error(`${f.name} isn't a photo or PDF.`)
  }
  return out
}
