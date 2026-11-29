import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, users } from '@/db'
import { handler, body, HttpError, rateLimit, clientIp } from '@/lib/http'
import { hashPassword, sessionCookie, publicUser } from '@/lib/auth'
import { sendTemplate, notifyAdmin } from '@/lib/mail'
import { env } from '@/lib/env'

const schema = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.email().max(120).transform((s) => s.toLowerCase()),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(100),
  acceptTerms: z.literal(true, { error: 'Tenés que aceptar los términos' }),
  newsletter: z.boolean().default(false),
})

export const POST = handler(async (req) => {
  rateLimit('register:' + clientIp(req), 10, 3600_000)
  const d = await body(req, schema)
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, d.email))
  if (exists) throw new HttpError(409, 'Ese email ya tiene cuenta')
  const [u] = await db.insert(users).values({ name: d.name, email: d.email, passwordHash: await hashPassword(d.password), newsletterOptIn: d.newsletter }).returning()
  await sendTemplate('welcome', u.email, { nombre: u.name }, env.appUrl, 'Armar mi pedido')
  await notifyAdmin('register', `Nueva clienta registrada: ${u.name}`, `${u.name} (${u.email}) se registró en la app.`)
  return new Response(JSON.stringify({ user: publicUser(u) }), { status: 201, headers: { 'Content-Type': 'application/json', 'Set-Cookie': await sessionCookie(u) } })
})
