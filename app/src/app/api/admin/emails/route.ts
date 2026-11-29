import { desc } from 'drizzle-orm'
import { db, emailLogs } from '@/db'
import { handler, requireAdmin } from '@/lib/http'

/** Registro de los emails que mandó la app (para la pestaña "Enviados"). */
export const GET = handler(async (req) => {
  await requireAdmin(req)
  return Response.json({ emails: await db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(100) })
})
