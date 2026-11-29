import { z } from 'zod'
import { desc, eq, and, type SQL } from 'drizzle-orm'
import { db, orders, orderLines, orderEvents } from '@/db'
import { handler, body, requireUser } from '@/lib/http'
import { SHAPES, METHODS } from '@/lib/content'
import { imageUrlSchema, assertImageAllowed } from '@/lib/uploads'
import { hydrate, priceOrder, selectOrders, orderLink, orderCode, money, STATUSES } from '@/lib/orders'
import { sendTemplate, notifyAdmin } from '@/lib/mail'
import { env } from '@/lib/env'

const schema = z.object({
  shape: z.enum(SHAPES),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  extras: z.array(z.string().max(40)).max(30).default([]),
  sizes: z.array(z.number().int().min(0).max(9)).length(10),
  method: z.enum(METHODS),
  note: z.string().max(500).default(''),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  productId: z.uuid().nullable().optional(),
  referenceImageUrl: imageUrlSchema.nullable().optional(), // foto del diseño que quiere
})

export const POST = handler(async (req) => {
  const me = await requireUser(req)
  const d = await body(req, schema)
  const priced = await priceOrder(d.extras, d.productId)
  if (d.referenceImageUrl) await assertImageAllowed(d.referenceImageUrl, me.id)
  const order = await db.transaction(async (tx) => {
    const [o] = await tx.insert(orders).values({ userId: me.id, shape: d.shape, color: d.color, extras: [...new Set(d.extras)], sizes: d.sizes, method: d.method, note: d.note, dueDate: d.dueDate ?? null, total: priced.total, productName: priced.productName, referenceImageUrl: d.referenceImageUrl ?? null }).returning()
    await tx.insert(orderLines).values(priced.lines.map((l) => ({ ...l, orderId: o.id })))
    await tx.insert(orderEvents).values({ orderId: o.id, status: 'Nuevo' })
    return o
  })
  const code = orderCode(order.number)
  await sendTemplate('order', me.email, { nombre: me.name, pedido: code, total: money(order.total), pago: order.method }, env.appUrl, 'Ver mi pedido')
  await notifyAdmin('order', `Nuevo pedido ${code} de ${me.name}`, `${me.name} pidió ${order.shape} por ${money(order.total)} · pago: ${order.method} · entrega: ${order.dueDate ?? 'a coordinar'}.`, orderLink(order.number))
  const [full] = await hydrate(await selectOrders().where(eq(orders.id, order.id)))
  return Response.json({ order: full }, { status: 201 })
})

export const GET = handler(async (req) => {
  const me = await requireUser(req)
  const status = new URL(req.url).searchParams.get('status')
  const conds: SQL[] = []
  if (me.role !== 'admin') conds.push(eq(orders.userId, me.id))
  if (status && (STATUSES as readonly string[]).includes(status)) conds.push(eq(orders.status, status as (typeof STATUSES)[number]))
  const rows = await selectOrders().where(conds.length ? and(...conds) : undefined).orderBy(desc(orders.number))
  return Response.json({ orders: await hydrate(rows) })
})
