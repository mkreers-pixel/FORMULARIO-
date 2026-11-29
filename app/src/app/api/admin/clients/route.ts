import { sql, eq } from 'drizzle-orm'
import { db, users } from '@/db'
import { handler, requireAdmin } from '@/lib/http'

export const GET = handler(async (req) => {
  await requireAdmin(req)
  const rows = await db.select({
    id: users.id, name: users.name, email: users.email, phone: users.phone, newsletterOptIn: users.newsletterOptIn, createdAt: users.createdAt,
    orders: sql<number>`(select count(*)::int from orders o where o.user_id = "users"."id")`,
    spent: sql<number>`(select coalesce(sum(o.total),0)::int from orders o where o.user_id = "users"."id" and o.status <> 'Cancelado')`,
    boards: sql<number>`(select count(*)::int from boards b where b.user_id = "users"."id")`,
  }).from(users).where(eq(users.role, 'client')).orderBy(users.createdAt)
  return Response.json({ clients: rows })
})
