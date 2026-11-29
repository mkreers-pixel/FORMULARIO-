import bcrypt from 'bcryptjs'
import crypto from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { eq } from 'drizzle-orm'
import { db, users } from '@/db'
import { env } from './env'

const COOKIE = 'lt_session'
const MAX_AGE = 30 * 24 * 3600
const secure = () => (process.env.NODE_ENV === 'production' ? '; Secure' : '')
const key = () => new TextEncoder().encode(env.authSecret)

export const hashPassword = (p: string) => bcrypt.hash(p, 10)
export const checkPassword = (p: string, hash: string) => bcrypt.compare(p, hash)
// Hash de relleno para que el login tarde igual si el email no existe
export const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10)

export const newToken = () => crypto.randomBytes(32).toString('hex')
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex')

export async function sessionCookie(user: { id: string; role: string }) {
  const token = await new SignJWT({ role: user.role }).setProtectedHeader({ alg: 'HS256' }).setSubject(user.id).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(key())
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure()}`
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure()}`

export async function getSessionUser(req: Request) {
  const raw = req.headers.get('cookie')?.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))
  if (!raw) return null
  try {
    const { payload } = await jwtVerify(raw.slice(COOKIE.length + 1), key())
    const [u] = await db.select().from(users).where(eq(users.id, payload.sub!)).limit(1)
    return u ?? null
  } catch { return null }
}

export type PublicUser = Pick<typeof users.$inferSelect, 'id' | 'name' | 'email' | 'role' | 'newsletterOptIn' | 'appearance' | 'phone'>
export const publicUser = (u: typeof users.$inferSelect): PublicUser => ({ id: u.id, name: u.name, email: u.email, role: u.role, newsletterOptIn: u.newsletterOptIn, appearance: u.appearance, phone: u.phone })

/** Token firmado para el link "darme de baja de las novedades" de cada email. */
export async function unsubscribeToken(userId: string) {
  return new SignJWT({ purpose: 'unsub' }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setExpirationTime('400d').sign(key())
}
export async function verifyUnsubscribeToken(token: string) {
  try { const { payload } = await jwtVerify(token, key()); return payload.purpose === 'unsub' ? payload.sub ?? null : null } catch { return null }
}
