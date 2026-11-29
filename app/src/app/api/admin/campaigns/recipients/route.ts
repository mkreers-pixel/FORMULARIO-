import { eq, and, sql } from 'drizzle-orm'
import { db, users } from '@/db'
import { handler, requireAdmin } from '@/lib/http'

/** Clientas a las que se puede escribir. ?segment=all | with_orders | no_orders */
export const GET = handler(async (req) => {
  await requireAdmin(req)
  const segment = new URL(req.url).searchParams.get('segment') ?? 'all'
  const rows = await db.select({ id: users.id, name: users.name, email: users.email, optIn: users.newsletterOptIn, orders: sql<number>`(select count(*)::int from orders o where o.user_id = "users"."id")` })
    .from(users).where(and(eq(users.role, 'client'))).orderBy(users.name)
  const ok = rows.filter((r) => r.optIn && (segment === 'with_orders' ? r.orders > 0 : segment === 'no_orders' ? r.orders === 0 : true))
  return Response.json({ recipients: ok.map(({ id, name, email, orders }) => ({ id, name, email, orders })), optedOut: rows.filter((r) => !r.optIn).length })
})
