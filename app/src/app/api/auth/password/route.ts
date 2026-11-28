import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, users } from '@/db'
import { handler, body, requireUser, HttpError, rateLimit } from '@/lib/http'
import { checkPassword, hashPassword } from '@/lib/auth'
import { sendTemplate } from '@/lib/mail'

const schema = z.object({ current: z.string().min(1), password: z.string().min(8, 'Mínimo 8 caracteres').max(100) })

export const POST = handler(async (req) => {
  const me = await requireUser(req)
  rateLimit('chpass:' + me.id, 10, 3600_000)
  const d = await body(req, schema)
  if (!(await checkPassword(d.current, me.passwordHash))) throw new HttpError(400, 'La contraseña actual no coincide')
  await db.update(users).set({ passwordHash: await hashPassword(d.password) }).where(eq(users.id, me.id))
  await sendTemplate('passwordChanged', me.email, { nombre: me.name })
  return Response.json({ ok: true })
})
