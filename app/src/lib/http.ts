import { ZodError, type ZodType } from 'zod'
import { getSessionUser } from './auth'

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>
export function handler(fn: Handler): Handler {
  return async (req, ctx) => {
    try { return await fn(req, ctx) }
    catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status })
      if (e instanceof ZodError) return Response.json({ error: 'Datos inválidos', details: e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }, { status: 400 })
      console.error(e)
      return Response.json({ error: 'Error interno' }, { status: 500 })
    }
  }
}

export async function body<T>(req: Request, schema: ZodType<T>): Promise<T> {
  if (!req.headers.get('content-type')?.includes('application/json')) throw new HttpError(415, 'Se espera JSON')
  let raw: unknown
  try { raw = await req.json() } catch { throw new HttpError(400, 'JSON inválido') }
  return schema.parse(raw)
}

export async function requireUser(req: Request) {
  const u = await getSessionUser(req)
  if (!u) throw new HttpError(401, 'Necesitás ingresar')
  return u
}
export async function requireAdmin(req: Request) {
  const u = await requireUser(req)
  if (u.role !== 'admin') throw new HttpError(403, 'Solo para la administradora')
  return u
}

// Límite de intentos en memoria. En producción con varias instancias conviene un store compartido (p. ej. Upstash).
const hits = new Map<string, number[]>()
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now()
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (arr.length >= max) throw new HttpError(429, 'Demasiados intentos. Probá de nuevo en unos minutos.')
  arr.push(now); hits.set(key, arr)
}
export const clientIp = (req: Request) => req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local'
export const resetRateLimits = () => hits.clear()
