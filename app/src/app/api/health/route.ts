import { count } from 'drizzle-orm'
import { db, sql, settings } from '@/db'

const timeout = (ms: number) => new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))

/** Chequeo de salud: prueba una consulta simple y una con parámetros (la que usa la app). Falla rápido si la base no responde. */
export async function GET() {
  const step = { name: 'conexion' }
  try {
    await Promise.race([sql`select 1`, timeout(8000)])
    step.name = 'consulta con parametros'
    await Promise.race([db.select({ n: count() }).from(settings), timeout(8000)])
    return Response.json({ ok: true })
  } catch (e) {
    return Response.json({ ok: false, paso: step.name, motivo: e instanceof Error && e.message === 'timeout' ? 'se quedó esperando' : 'error de la base' }, { status: 503 })
  }
}
