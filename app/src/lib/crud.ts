import { z, type ZodType } from 'zod'
import { asc, eq, max } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { db } from '@/db'
import { handler, body, requireAdmin, HttpError } from './http'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Opts = { table: PgTable & { id: any; sort: any }; create: ZodType<any>; update: ZodType<any>; beforeDelete?: (row: any) => void }

const uuid = z.uuid()
const idOf = async (ctx: { params: Promise<Record<string, string>> }) => {
  const { id } = await ctx.params
  if (!uuid.safeParse(id).success) throw new HttpError(404, 'No encontrado')
  return id
}

/** CRUD de administración para tablas ordenables (categorías, productos, preguntas, precios). */
export function crud({ table, create, update, beforeDelete }: Opts) {
  const t = table as any
  return {
    list: handler(async (req) => {
      await requireAdmin(req)
      return Response.json({ items: await db.select().from(t).orderBy(asc(t.sort)) })
    }),
    create: handler(async (req) => {
      await requireAdmin(req)
      const d = await body(req, create)
      const [{ m }] = await db.select({ m: max(t.sort) }).from(t)
      const [item] = await db.insert(t).values({ ...d, sort: ((m as number | null) ?? -1) + 1 }).returning()
      return Response.json({ item }, { status: 201 })
    }),
    update: handler(async (req, ctx) => {
      await requireAdmin(req)
      const id = await idOf(ctx)
      const d = await body(req, update)
      const [item] = Object.keys(d).length
        ? await db.update(t).set(d).where(eq(t.id, id)).returning()
        : await db.select().from(t).where(eq(t.id, id))
      if (!item) throw new HttpError(404, 'No encontrado')
      return Response.json({ item })
    }),
    remove: handler(async (req, ctx) => {
      await requireAdmin(req)
      const id = await idOf(ctx)
      const [row] = await db.select().from(t).where(eq(t.id, id))
      if (!row) throw new HttpError(404, 'No encontrado')
      beforeDelete?.(row)
      await db.delete(t).where(eq(t.id, id))
      return Response.json({ ok: true })
    }),
    order: handler(async (req) => {
      await requireAdmin(req)
      const { ids } = await body(req, z.object({ ids: z.array(z.uuid()).max(500) }))
      await db.transaction(async (tx) => { for (const [i, id] of ids.entries()) await tx.update(t).set({ sort: i }).where(eq(t.id, id)) })
      return Response.json({ ok: true })
    }),
  }
}
