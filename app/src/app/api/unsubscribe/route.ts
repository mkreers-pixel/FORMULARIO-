import { eq } from 'drizzle-orm'
import { db, users } from '@/db'
import { verifyUnsubscribeToken } from '@/lib/auth'

const page = (msg: string, status = 200) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;text-align:center;padding:40px;color:#5b4a55"><h2>✦ ${msg}</h2></body>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } })

export async function GET(req: Request) {
  const id = await verifyUnsubscribeToken(new URL(req.url).searchParams.get('token') ?? '')
  if (!id) return page('El link no es válido', 400)
  await db.update(users).set({ newsletterOptIn: false }).where(eq(users.id, id))
  return page('Listo, no vas a recibir más novedades. Podés volver a activarlas desde Mi cuenta.')
}
