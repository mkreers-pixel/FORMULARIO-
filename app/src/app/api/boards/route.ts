import { z } from 'zod'
import { count, eq } from 'drizzle-orm'
import { db, boards } from '@/db'
import { handler, body, requireUser, HttpError } from '@/lib/http'
import { boardsWithCards, MAX_BOARDS } from '@/lib/boards'

export const GET = handler(async (req) => Response.json({ boards: await boardsWithCards((await requireUser(req)).id) }))

export const POST = handler(async (req) => {
  const me = await requireUser(req)
  const { name } = await body(req, z.object({ name: z.string().trim().min(1).max(40) }))
  const [{ n }] = await db.select({ n: count() }).from(boards).where(eq(boards.userId, me.id))
  if (n >= MAX_BOARDS) throw new HttpError(409, `Podés tener hasta ${MAX_BOARDS} tableros`)
  const [b] = await db.insert(boards).values({ userId: me.id, name }).returning()
  return Response.json({ board: { id: b.id, name: b.name, cards: [] } }, { status: 201 })
})
