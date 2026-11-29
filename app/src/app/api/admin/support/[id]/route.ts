import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, supportTickets } from '@/db'
import { handler, body, requireAdmin, HttpError } from '@/lib/http'

export const PATCH = handler(async (req, ctx) => {
  await requireAdmin(req)
  const { id } = await ctx.params
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, 'Consulta no encontrada')
  const { resolved } = await body(req, z.object({ resolved: z.boolean() }))
  const [t] = await db.update(supportTickets).set({ resolved }).where(eq(supportTickets.id, id)).returning({ id: supportTickets.id, resolved: supportTickets.resolved })
  if (!t) throw new HttpError(404, 'Consulta no encontrada')
  return Response.json({ ticket: t })
})
