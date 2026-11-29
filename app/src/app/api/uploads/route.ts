import { handler, requireUser, HttpError, rateLimit } from '@/lib/http'
import { MAX_UPLOAD, saveUpload } from '@/lib/uploads'
import { db, uploads } from '@/db'
import { eq, count } from 'drizzle-orm'

const MAX_PER_USER = 300

export const POST = handler(async (req) => {
  const me = await requireUser(req)
  rateLimit('upload:' + me.id, 30, 3600_000)
  if (Number(req.headers.get('content-length') ?? 0) > MAX_UPLOAD + 100_000) throw new HttpError(413, 'La imagen pesa más de 3 MB')
  const [{ n }] = await db.select({ n: count() }).from(uploads).where(eq(uploads.userId, me.id))
  if (me.role !== 'admin' && n >= MAX_PER_USER) throw new HttpError(409, 'Llegaste al máximo de imágenes. Borrá alguna del tablero.')
  let form: FormData
  try { form = await req.formData() } catch { throw new HttpError(400, 'Se espera un formulario con el campo "file"') }
  const file = form.get('file')
  if (!(file instanceof File)) throw new HttpError(400, 'Falta la imagen (campo "file")')
  const saved = await saveUpload(me.id, Buffer.from(await file.arrayBuffer()))
  return Response.json({ id: saved.id, url: saved.url }, { status: 201 })
})
