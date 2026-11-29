import { eq, ne } from 'drizzle-orm'
import { db, orders, priceItems, boardCards, boards, users } from '@/db'
import { handler, requireAdmin } from '@/lib/http'

const tally = (xs: string[]) => { const o: Record<string, number> = {}; for (const x of xs) o[x] = (o[x] ?? 0) + 1; return o }

/** Datos del dashboard: qué se pide más, cuánto se factura y qué les gusta a las clientas. */
export const GET = handler(async (req) => {
  await requireAdmin(req)
  const [all, items, colorCards, boardRows, clients] = await Promise.all([
    db.select().from(orders),
    db.select().from(priceItems),
    db.select({ text: boardCards.text }).from(boardCards).where(eq(boardCards.type, 'color')),
    db.select({ id: boards.id }).from(boards),
    db.select({ id: users.id }).from(users).where(ne(users.role, 'admin')),
  ])
  const live = all.filter((o) => o.status !== 'Cancelado')
  const name = (k: string) => items.find((i) => i.key === k)?.name ?? k
  const revenue = live.reduce((s, o) => s + o.total, 0)
  const collected = live.reduce((s, o) => s + o.paid, 0)

  const months: { month: string; orders: number; revenue: number }[] = []
  const now = new Date()
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const inMonth = live.filter((o) => `${o.createdAt.getFullYear()}-${String(o.createdAt.getMonth() + 1).padStart(2, '0')}` === key)
    months.push({ month: key, orders: inMonth.length, revenue: inMonth.reduce((s, o) => s + o.total, 0) })
  }
  return Response.json({
    totals: { orders: all.length, activeOrders: live.length, clients: clients.length, revenue, collected, pending: revenue - collected, avgTicket: live.length ? Math.round(revenue / live.length) : 0 },
    byShape: tally(live.map((o) => o.shape)),
    byExtra: tally(live.flatMap((o) => o.extras.map(name))),
    byStyle: tally(live.map((o) => (o.extras.length ? o.extras.map(name).sort().join(' + ') : 'Liso'))),
    byMethod: tally(live.map((o) => o.method)),
    byStatus: tally(all.map((o) => o.status)),
    byMonth: months,
    inspo: { boards: boardRows.length, topColors: Object.entries(tally(colorCards.map((c) => (c.text ?? '').toLowerCase()).filter(Boolean))).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([color, n]) => ({ color, n })) },
  })
})
