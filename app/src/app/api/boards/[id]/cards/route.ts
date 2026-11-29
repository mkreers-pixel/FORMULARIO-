import { count, eq } from 'drizzle-orm'
import { db, boardCards } from '@/db'
import { handler, body, requireUser, HttpError } from '@/lib/http'
import { cardSchema, ownBoard, publicCard, MAX_CARDS } from '@/lib/boards'
import { assertImageAllowed } from '@/lib/uploads'

export const POST = handler(async (req, ctx) => {
  const me = await requireUser(req)
  const b = await ownBoard((await ctx.params).id, me.id)
  const d = await body(req, cardSchema)
  const [{ n }] = await db.select({ n: count() }).from(boardCards).where(eq(boardCards.boardId, b.id))
  if (n >= MAX_CARDS) throw new HttpError(409, `Cada tablero admite hasta ${MAX_CARDS} tarjetas`)
  if ('imageUrl' in d && d.imageUrl) await assertImageAllowed(d.imageUrl, me.id)
  // Posición automática en una grilla de 2 columnas, como en la maqueta
  const x = d.x ?? 8 + (n % 2) * 152, y = d.y ?? 8 + Math.floor(n / 2) * 135
  const [c] = await db.insert(boardCards).values({ boardId: b.id, type: d.type, text: 'text' in d ? d.text : null, imageUrl: 'imageUrl' in d ? d.imageUrl ?? null : null, data: 'data' in d ? d.data : null, x, y }).returning()
  return Response.json({ card: publicCard(c) }, { status: 201 })
})
