import { desc, eq } from 'drizzle-orm'
import { db, emailLogs, campaigns } from '@/db'
import { handler, requireUser } from '@/lib/http'

/** Los últimos emails que recibió la clienta (para la sección "mis emails"). */
export const GET = handler(async (req) => {
  const me = await requireUser(req)
  const rows = await db.select({ id: emailLogs.id, subject: emailLogs.subject, body: emailLogs.body, link: emailLogs.link, campaignId: emailLogs.campaignId, createdAt: emailLogs.createdAt, imageUrl: campaigns.imageUrl })
    .from(emailLogs).leftJoin(campaigns, eq(campaigns.id, emailLogs.campaignId)).where(eq(emailLogs.toEmail, me.email)).orderBy(desc(emailLogs.createdAt)).limit(20)
  return Response.json({ emails: rows })
})
