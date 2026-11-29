import { z } from 'zod'
import { db, supportTickets } from '@/db'
import { handler, body, requireUser, rateLimit } from '@/lib/http'
import { sendTemplate, notifyAdmin } from '@/lib/mail'

export const POST = handler(async (req) => {
  const me = await requireUser(req)
  rateLimit('support:' + me.id, 5, 3600_000)
  const { message } = await body(req, z.object({ message: z.string().trim().min(1).max(1000) }))
  await db.insert(supportTickets).values({ userId: me.id, message })
  await sendTemplate('support', me.email, { nombre: me.name })
  await notifyAdmin('support', `Nueva consulta de ${me.name}`, message)
  return Response.json({ ok: true }, { status: 201 })
})
