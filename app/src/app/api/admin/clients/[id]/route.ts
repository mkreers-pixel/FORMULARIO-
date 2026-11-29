import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db, users, orders } from '@/db'
import { handler, requireAdmin, HttpError } from '@/lib/http'
import { boardsWithCards } from '@/lib/boards'
import { hydrate, selectOrders } from '@/lib/orders'

/** Perfil de una clienta: sus datos, pedidos y tableros de inspo (para entender qué le gusta). */
export const GET = handler(async (req, ctx) => {
  await requireAdmin(req)
  const { id } = await ctx.params
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, 'Clienta no encontrada')
  const [u] = await db.select().from(users).where(and(eq(users.id, id), eq(users.role, 'client')))
  if (!u) throw new HttpError(404, 'Clienta no encontrada')
  const [os, boards] = await Promise.all([selectOrders().where(eq(orders.userId, id)), boardsWithCards(id)])
  return Response.json({ client: { id: u.id, name: u.name, email: u.email, phone: u.phone, newsletterOptIn: u.newsletterOptIn, createdAt: u.createdAt }, orders: await hydrate(os), boards })
})
