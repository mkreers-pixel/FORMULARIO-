import { z } from 'zod'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { db, users, passwordResets } from '@/db'
import { handler, body, HttpError } from '@/lib/http'
import { hashPassword, sha256 } from '@/lib/auth'
import { sendTemplate } from '@/lib/mail'

const schema = z.object({ token: z.string().min(20), password: z.string().min(8, 'Mínimo 8 caracteres').max(100) })

export const POST = handler(async (req) => {
  const d = await body(req, schema)
  const [r] = await db.select().from(passwordResets).where(and(eq(passwordResets.tokenHash, sha256(d.token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
  if (!r) throw new HttpError(400, 'El link venció o ya fue usado. Pedí uno nuevo.')
  const [u] = await db.update(users).set({ passwordHash: await hashPassword(d.password) }).where(eq(users.id, r.userId)).returning()
  await db.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, r.id))
  await sendTemplate('passwordChanged', u.email, { nombre: u.name })
  return Response.json({ ok: true })
})
