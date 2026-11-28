import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, users } from '@/db'
import { handler, body, HttpError, rateLimit, clientIp } from '@/lib/http'
import { checkPassword, DUMMY_HASH, sessionCookie, publicUser } from '@/lib/auth'

const schema = z.object({ email: z.email().transform((s) => s.toLowerCase()), password: z.string().min(1) })

export const POST = handler(async (req) => {
  const d = await body(req, schema)
  rateLimit(`login:${clientIp(req)}:${d.email}`, 8, 15 * 60_000)
  const [u] = await db.select().from(users).where(eq(users.email, d.email))
  const ok = await checkPassword(d.password, u?.passwordHash ?? DUMMY_HASH)
  if (!u || !ok) throw new HttpError(401, 'Email o contraseña incorrectos')
  return new Response(JSON.stringify({ user: publicUser(u) }), { headers: { 'Content-Type': 'application/json', 'Set-Cookie': await sessionCookie(u) } })
})
