import { desc, eq } from 'drizzle-orm'
import { db, supportTickets, users } from '@/db'
import { handler, requireAdmin } from '@/lib/http'

export const GET = handler(async (req) => {
  await requireAdmin(req)
  const tickets = await db.select({ id: supportTickets.id, message: supportTickets.message, resolved: supportTickets.resolved, createdAt: supportTickets.createdAt, name: users.name, email: users.email })
    .from(supportTickets).innerJoin(users, eq(users.id, supportTickets.userId)).orderBy(desc(supportTickets.createdAt)).limit(100)
  return Response.json({ tickets })
})
