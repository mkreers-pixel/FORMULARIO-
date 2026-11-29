import { db, emailTemplates } from '@/db'
import { handler, requireAdmin } from '@/lib/http'
import { DEFAULT_TEMPLATES, TEMPLATE_VARS } from '@/lib/mail'

export const GET = handler(async (req) => {
  await requireAdmin(req)
  const rows = await db.select().from(emailTemplates)
  const templates = Object.entries(DEFAULT_TEMPLATES).map(([key, d]) => {
    const r = rows.find((x) => x.key === key)
    return { key, name: d.name, subject: r?.subject ?? d.subject, body: r?.body ?? d.body, defaultSubject: d.subject, defaultBody: d.body, edited: !!r }
  })
  return Response.json({ templates, variables: TEMPLATE_VARS })
})
