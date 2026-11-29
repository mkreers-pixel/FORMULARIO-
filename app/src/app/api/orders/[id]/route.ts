import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, orders, orderEvents } from '@/db'
import { handler, body, requireUser, HttpError } from '@/lib/http'
import { hydrate, selectOrders, orderWhere, orderCode, money, isStatus, STATUSES } from '@/lib/orders'
import { getSettings, sendTemplate } from '@/lib/mail'
import { env } from '@/lib/env'

async function load(idOrCode: string) {
  const [row] = await selectOrders().where(orderWhere(idOrCode))
  return row
}

export const GET = handler(async (req, ctx) => {
  const me = await requireUser(req)
  const row = await load((await ctx.params).id)
  // Una clienta solo ve sus pedidos; para las demás el pedido "no existe"
  if (!row || (me.role !== 'admin' && row.userId !== me.id)) throw new HttpError(404, 'Pedido no encontrado')
  return Response.json({ order: (await hydrate([row]))[0] })
})

const patch = z.object({
  status: z.enum(STATUSES), paid: z.number().int().min(0).max(100_000_000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), note: z.string().max(500),
}).partial()

export const PATCH = handler(async (req, ctx) => {
  const me = await requireUser(req)
  const d = await body(req, patch)
  const row = await load((await ctx.params).id)
  if (!row || (me.role !== 'admin' && row.userId !== me.id)) throw new HttpError(404, 'Pedido no encontrado')

  if (me.role !== 'admin') {
    // La clienta solo puede cancelar un pedido que todavía está "Nuevo"
    if (Object.keys(d).some((k) => k !== 'status') || d.status !== 'Cancelado') throw new HttpError(403, 'Solo podés cancelar tu pedido')
    if (row.status !== 'Nuevo') throw new HttpError(409, 'Este pedido ya está en curso. Escribinos por WhatsApp para cancelarlo.')
  }

  const set: Partial<typeof orders.$inferInsert> = { updatedAt: new Date() }
  let status = row.status
  let paid = row.paid
  if (d.dueDate !== undefined) set.dueDate = d.dueDate
  if (d.note !== undefined) set.note = d.note
  if (d.paid !== undefined) paid = Math.min(d.paid, row.total)
  if (d.status !== undefined) status = d.status
  if (status === 'Pago completo recibido') paid = row.total
  else if (d.paid !== undefined && paid >= row.total && (status === 'Nuevo' || status === 'Seña recibida')) status = 'Pago completo recibido'
  if (!isStatus(status)) throw new HttpError(400, 'Estado inválido')
  set.status = status
  set.paid = paid

  await db.transaction(async (tx) => {
    await tx.update(orders).set(set).where(eq(orders.id, row.id))
    if (status !== row.status) await tx.insert(orderEvents).values({ orderId: row.id, status })
  })

  const s = await getSettings()
  if (me.role === 'admin' && s.notifyClient) {
    const vars = { nombre: row.userName, pedido: orderCode(row.number), estado: status, total: money(row.total), abonado: money(paid), saldo: money(row.total - paid), pago: row.method }
    if (status !== row.status) await sendTemplate('status', row.userEmail, vars, env.appUrl, 'Ver mi pedido')
    else if (paid !== row.paid) await sendTemplate('paid', row.userEmail, vars, env.appUrl, 'Ver mi pedido')
  }
  return Response.json({ order: (await hydrate([await load(row.id)]))[0] })
})
