import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db, priceItems } from '@/db'
import { handler, body, requireUser, HttpError } from '@/lib/http'
import { loadUpload, uploadId, imageUrlSchema } from '@/lib/uploads'
import { analyzeDesign } from '@/lib/gemini'
import { reserve } from '@/lib/aiQuota'
import { priceOrder } from '@/lib/orders'

/** "Subí tu diseño": la IA detecta qué lleva y se calcula el precio estimado con la lista de precios de la admin. */
export const POST = handler(async (req) => {
  const me = await requireUser(req)
  const { imageUrl } = await body(req, z.object({ imageUrl: imageUrlSchema }))
  const id = uploadId(imageUrl)
  const up = id ? await loadUpload(id) : null
  if (!up || (me.role !== 'admin' && up.userId !== me.id)) throw new HttpError(400, 'Subí primero la foto de tu diseño')
  const extras = await db.select({ key: priceItems.key, name: priceItems.name }).from(priceItems).where(and(eq(priceItems.active, true), eq(priceItems.isBase, false)))
  const slot = await reserve(me.id, me.role, 'analyze')
  try {
    const analysis = await analyzeDesign({ mime: up.contentType, data: up.data }, extras)
    const estimate = await priceOrder(analysis.extras)
    return Response.json({ analysis, estimate: { lines: estimate.lines, total: estimate.total }, remaining: slot.remaining })
  } catch (e) { await slot.release(); throw e }
})
