import { and, asc, eq, inArray } from 'drizzle-orm'
import { db, orders, orderLines, orderEvents, users, priceItems, products, ORDER_STATUSES, type OrderStatus } from '@/db'
import { HttpError } from './http'
import { env } from './env'

export const money = (n: number) => '$' + n.toLocaleString('es-AR')
export const orderCode = (n: number) => 'LT-' + String(n).padStart(4, '0')
export const orderLink = (n: number) => `${env.appUrl}/pedido/${orderCode(n)}`
export const STATUSES = ORDER_STATUSES

/** Calcula el total en el servidor con los precios de la base: nunca se confía en el precio que manda el cliente. */
export async function priceOrder(extras: string[], productId?: string | null) {
  const items = await db.select().from(priceItems).where(eq(priceItems.active, true))
  const lines: { name: string; price: number }[] = []
  let productName: string | null = null
  if (productId) {
    const [p] = await db.select().from(products).where(and(eq(products.id, productId), eq(products.active, true)))
    if (!p) throw new HttpError(400, 'Ese producto ya no está disponible')
    productName = p.name
    lines.push({ name: 'Producto: ' + p.name, price: p.price })
  } else {
    const base = items.find((i) => i.isBase)
    if (!base) throw new HttpError(500, 'Falta configurar el precio base')
    lines.push({ name: base.name, price: base.price })
  }
  for (const key of new Set(extras)) {
    const it = items.find((i) => i.key === key && !i.isBase)
    if (!it) throw new HttpError(400, `Extra inválido: ${key}`)
    lines.push({ name: it.name, price: it.price })
  }
  return { lines, total: lines.reduce((s, l) => s + l.price, 0), productName }
}

type OrderRow = typeof orders.$inferSelect
export async function hydrate(rows: (OrderRow & { userName?: string; userEmail?: string; userPhone?: string | null })[]) {
  if (!rows.length) return []
  const ids = rows.map((r) => r.id)
  const [lines, events] = await Promise.all([
    db.select().from(orderLines).where(inArray(orderLines.orderId, ids)),
    db.select().from(orderEvents).where(inArray(orderEvents.orderId, ids)).orderBy(asc(orderEvents.createdAt)),
  ])
  return rows.map((o) => ({
    id: o.id, code: orderCode(o.number), number: o.number, userId: o.userId, userName: o.userName, userEmail: o.userEmail, userPhone: o.userPhone ?? null,
    shape: o.shape, color: o.color, extras: o.extras, sizes: o.sizes, method: o.method, note: o.note, dueDate: o.dueDate,
    status: o.status, total: o.total, paid: o.paid, balance: o.total - o.paid, productName: o.productName, referenceImageUrl: o.referenceImageUrl,
    createdAt: o.createdAt, updatedAt: o.updatedAt,
    lines: lines.filter((l) => l.orderId === o.id).map((l) => ({ name: l.name, price: l.price })),
    events: events.filter((e) => e.orderId === o.id).map((e) => ({ status: e.status, at: e.createdAt })),
  }))
}

export const selectOrders = () => db.select({ ...orderCols(), userName: users.name, userEmail: users.email, userPhone: users.phone }).from(orders).innerJoin(users, eq(users.id, orders.userId))
function orderCols() {
  return { id: orders.id, number: orders.number, userId: orders.userId, shape: orders.shape, color: orders.color, extras: orders.extras, sizes: orders.sizes, method: orders.method, note: orders.note, dueDate: orders.dueDate, status: orders.status, total: orders.total, paid: orders.paid, productName: orders.productName, referenceImageUrl: orders.referenceImageUrl, createdAt: orders.createdAt, updatedAt: orders.updatedAt }
}

/** Acepta el UUID o el código "LT-0007". */
export function orderWhere(idOrCode: string) {
  const m = /^LT-(\d+)$/i.exec(idOrCode)
  if (m) return eq(orders.number, Number(m[1]))
  if (/^[0-9a-f-]{36}$/i.test(idOrCode)) return eq(orders.id, idOrCode)
  throw new HttpError(404, 'Pedido no encontrado')
}
export const isStatus = (s: string): s is OrderStatus => (STATUSES as readonly string[]).includes(s)
