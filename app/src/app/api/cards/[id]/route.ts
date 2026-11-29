import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db, boards, boardCards } from '@/db'
import { handler, body, requireUser, HttpError } from '@/lib/http'
import { publicCard } from '@/lib/boards'

async function ownCard(id: string, userId: string) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, 'Tarjeta no encontrada')
  const [row] = await db.select({ card: boardCards }).from(boardCards).innerJoin(boards, eq(boards.id, boardCards.boardId)).where(and(eq(boardCards.id, id), eq(boards.userId, userId)))
  if (!row) throw new HttpError(404, 'Tarjeta no encontrada')
  return row.card
}

// Mover una tarjeta (arrastrar) o editar su texto
export const PATCH = handler(async (req, ctx) => {
  const me = await requireUser(req)
  const c = await ownCard((await ctx.params).id, me.id)
  const d = await body(req, z.object({ x: z.number().int().min(0).max(5000), y: z.number().int().min(0).max(5000), text: z.string().trim().min(1).max(500) }).partial())
  if (d.text !== undefined && !['note', 'link'].includes(c.type)) throw new HttpError(400, 'Esta tarjeta no tiene texto editable')
  const [u] = Object.keys(d).length ? await db.update(boardCards).set(d).where(eq(boardCards.id, c.id)).returning() : [c]
  return Response.json({ card: publicCard(u) })
})
export const DELETE = handler(async (req, ctx) => {
  const me = await requireUser(req)
  const c = await ownCard((await ctx.params).id, me.id)
  await db.delete(boardCards).where(eq(boardCards.id, c.id))
  return Response.json({ ok: true })
})
