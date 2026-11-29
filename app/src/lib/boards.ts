import { and, asc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { db, boards, boardCards } from '@/db'
import { HttpError } from './http'
import { imageUrlSchema } from './uploads'
import { SHAPES } from './content'

export const MAX_BOARDS = 10
export const MAX_CARDS = 60

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const httpUrl = z.url().max(500).refine((u) => /^https?:\/\//i.test(u), 'Debe ser un link http(s)')
const pos = { x: z.number().int().min(0).max(5000).optional(), y: z.number().int().min(0).max(5000).optional() }

export const cardSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('img'), imageUrl: imageUrlSchema, ...pos }),
  z.object({ type: z.literal('link'), text: httpUrl, ...pos }),
  z.object({ type: z.literal('note'), text: z.string().trim().min(1).max(300), ...pos }),
  z.object({ type: z.literal('color'), text: hex, ...pos }),
  z.object({ type: z.literal('gen'), imageUrl: imageUrlSchema.optional(), data: z.object({ shape: z.enum(SHAPES), color: hex, extras: z.array(z.string().max(40)).max(20) }), ...pos }),
])

/** Tableros de una persona con sus tarjetas. */
export async function boardsWithCards(userId: string) {
  const bs = await db.select().from(boards).where(eq(boards.userId, userId)).orderBy(asc(boards.createdAt))
  const cards = bs.length ? await db.select().from(boardCards).where(inArray(boardCards.boardId, bs.map((b) => b.id))).orderBy(asc(boardCards.createdAt)) : []
  return bs.map((b) => ({ id: b.id, name: b.name, createdAt: b.createdAt, cards: cards.filter((c) => c.boardId === b.id).map(publicCard) }))
}
export const publicCard = (c: typeof boardCards.$inferSelect) => ({ id: c.id, boardId: c.boardId, type: c.type, text: c.text, imageUrl: c.imageUrl, data: c.data, x: c.x, y: c.y })

/** Devuelve el tablero solo si es de esa persona; si no, "no existe". */
export async function ownBoard(id: string, userId: string) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, 'Tablero no encontrado')
  const [b] = await db.select().from(boards).where(and(eq(boards.id, id), eq(boards.userId, userId)))
  if (!b) throw new HttpError(404, 'Tablero no encontrado')
  return b
}
