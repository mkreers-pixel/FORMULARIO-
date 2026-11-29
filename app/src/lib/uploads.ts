import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, uploads } from '@/db'
import { HttpError } from './http'

export const MAX_UPLOAD = 3_000_000
const RE = /^\/api\/uploads\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
export const uploadId = (url: string | null | undefined) => (url ? RE.exec(url)?.[1] ?? null : null)
export const uploadUrl = (id: string) => `/api/uploads/${id}`

/** Link de imagen permitido: una imagen subida a la app o una URL http(s). Nunca javascript: ni data:. */
export const imageUrlSchema = z.string().max(2000).refine((u) => RE.test(u) || /^https?:\/\//i.test(u), 'Debe ser una imagen subida o un link http(s)')

/** Detecta el tipo real por el contenido (no por lo que diga el navegador). No se aceptan SVG. */
export function sniffImage(b: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.length > 12 && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp'
  return null
}

export async function saveUpload(userId: string, data: Buffer, max = MAX_UPLOAD) {
  const type = sniffImage(data)
  if (!type) throw new HttpError(400, 'La imagen debe ser JPG, PNG o WebP')
  if (data.length > max) throw new HttpError(413, 'La imagen pesa más de 3 MB')
  const [u] = await db.insert(uploads).values({ userId, contentType: type, size: data.length, data }).returning({ id: uploads.id })
  return { id: u.id, url: uploadUrl(u.id), contentType: type }
}

export async function loadUpload(id: string) {
  const [u] = await db.select().from(uploads).where(eq(uploads.id, id))
  return u ?? null
}

/** Para guardar una imagen en el tablero de una clienta: tiene que ser suya (subida por ella) o un link externo. */
export async function assertImageAllowed(url: string, userId: string, isAdmin = false) {
  const id = uploadId(url)
  if (!id) return
  const u = await loadUpload(id)
  if (!u || (!isAdmin && u.userId !== userId)) throw new HttpError(400, 'Esa imagen no existe o no es tuya')
}
