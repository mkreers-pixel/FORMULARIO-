import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, users, passwordResets } from '@/db'
import { handler, body, rateLimit, clientIp } from '@/lib/http'
import { newToken, sha256 } from '@/lib/auth'
import { sendTemplate } from '@/lib/mail'
import { env } from '@/lib/env'

const schema = z.object({ email: z.email().transform((s) => s.toLowerCase()) })

// Siempre responde igual, exista o no la cuenta (no revela qué emails están registrados)
export const POST = handler(async (req) => {
  const { email } = await body(req, schema)
  rateLimit(`forgot:${clientIp(req)}`, 5, 3600_000)
  const [u] = await db.select().from(users).where(eq(users.email, email))
  if (u) {
    await db.delete(passwordResets).where(eq(passwordResets.userId, u.id))
    const token = newToken()
    await db.insert(passwordResets).values({ userId: u.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) })
    await sendTemplate('reset', u.email, { nombre: u.name }, `${env.appUrl}/reset?token=${token}`, 'Crear nueva contraseña')
  }
  return Response.json({ ok: true })
})
