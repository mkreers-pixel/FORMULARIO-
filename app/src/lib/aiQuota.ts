import { and, count, eq, gt } from 'drizzle-orm'
import { db, aiUsage } from '@/db'
import { HttpError } from './http'
import { getSettings } from './mail'

type Kind = 'design' | 'analyze'
const DAY = 24 * 3600_000

/** Límite diario por clienta (la administradora no tiene límite). Analizar una foto cuesta menos, así que permite el triple. */
export async function quotaFor(userId: string, role: string, kind: Kind) {
  const s = await getSettings()
  const limit = role === 'admin' ? Infinity : kind === 'design' ? s.aiDailyLimit : s.aiDailyLimit * 3
  const [{ n }] = await db.select({ n: count() }).from(aiUsage).where(and(eq(aiUsage.userId, userId), eq(aiUsage.kind, kind), gt(aiUsage.createdAt, new Date(Date.now() - DAY))))
  return { used: n, limit }
}

/** Reserva un uso antes de llamar a la IA; si la llamada falla, se devuelve con release(). */
export async function reserve(userId: string, role: string, kind: Kind) {
  const q = await quotaFor(userId, role, kind)
  if (q.used >= q.limit) throw new HttpError(429, `Llegaste al límite de hoy (${q.limit}). Mañana podés seguir creando ✨`)
  const [u] = await db.insert(aiUsage).values({ userId, kind }).returning({ id: aiUsage.id })
  return { remaining: q.limit === Infinity ? null : q.limit - q.used - 1, release: () => db.delete(aiUsage).where(eq(aiUsage.id, u.id)) }
}
