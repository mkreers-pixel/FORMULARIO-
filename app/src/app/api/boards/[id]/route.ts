import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, boards } from '@/db'
import { handler, body, requireUser } from '@/lib/http'
import { ownBoard } from '@/lib/boards'

export const PATCH = handler(async (req, ctx) => {
  const me = await requireUser(req)
  const b = await ownBoard((await ctx.params).id, me.id)
  const { name } = await body(req, z.object({ name: z.string().trim().min(1).max(40) }))
  const [u] = await db.update(boards).set({ name }).where(eq(boards.id, b.id)).returning()
  return Response.json({ board: { id: u.id, name: u.name } })
})
export const DELETE = handler(async (req, ctx) => {
  const me = await requireUser(req)
  const b = await ownBoard((await ctx.params).id, me.id)
  await db.delete(boards).where(eq(boards.id, b.id))
  return Response.json({ ok: true })
})
