import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, emailTemplates } from '@/db'
import { handler, body, requireAdmin, HttpError } from '@/lib/http'
import { DEFAULT_TEMPLATES } from '@/lib/mail'

const schema = z.object({ subject: z.string().trim().min(1).max(150), body: z.string().trim().min(1).max(2000) })
const known = (key: string) => { if (!(key in DEFAULT_TEMPLATES)) throw new HttpError(404, 'Plantilla no encontrada'); return key }

export const PUT = handler(async (req, ctx) => {
  await requireAdmin(req)
  const key = known((await ctx.params).key)
  const d = await body(req, schema)
  await db.insert(emailTemplates).values({ key, ...d }).onConflictDoUpdate({ target: emailTemplates.key, set: { ...d, updatedAt: new Date() } })
  return Response.json({ ok: true })
})
// Restaurar el texto original
export const DELETE = handler(async (req, ctx) => {
  await requireAdmin(req)
  await db.delete(emailTemplates).where(eq(emailTemplates.key, known((await ctx.params).key)))
  return Response.json({ ok: true })
})
