import { z } from 'zod'
import { desc, eq, inArray, and } from 'drizzle-orm'
import { db, users, campaigns } from '@/db'
import { handler, body, requireAdmin, HttpError } from '@/lib/http'
import { imageUrlSchema } from '@/lib/uploads'
import { fill, getSettings, sendMail } from '@/lib/mail'
import { unsubscribeToken } from '@/lib/auth'
import { env } from '@/lib/env'

export const GET = handler(async (req) => {
  await requireAdmin(req)
  return Response.json({ campaigns: await db.select().from(campaigns).orderBy(desc(campaigns.createdAt)).limit(100) })
})

const schema = z.object({
  subject: z.string().trim().min(1).max(150), body: z.string().trim().min(1).max(3000),
  imageUrl: imageUrlSchema.nullable().optional(),
  link: z.url().max(500).refine((u) => /^https?:\/\//i.test(u)).nullable().optional(),
  recipientIds: z.array(z.uuid()).min(1).max(1000),
})

/** Envía una novedad. Solo llega a clientas que aceptaron recibir novedades; cada email lleva su link para darse de baja. */
export const POST = handler(async (req) => {
  await requireAdmin(req)
  const d = await body(req, schema)
  const s = await getSettings()
  const rcpts = await db.select().from(users).where(and(inArray(users.id, [...new Set(d.recipientIds)]), eq(users.role, 'client'), eq(users.newsletterOptIn, true)))
  if (!rcpts.length) throw new HttpError(400, 'Ninguna de las clientas elegidas acepta recibir novedades')
  const link = d.link ?? env.appUrl
  const [c] = await db.insert(campaigns).values({ subject: d.subject, body: d.body, imageUrl: d.imageUrl ?? null, link, recipientCount: rcpts.length }).returning()
  let failed = 0
  for (let i = 0; i < rcpts.length; i += 5) {
    await Promise.all(rcpts.slice(i, i + 5).map(async (u) => {
      const vars = { nombre: u.name, estudio: s.studio }
      const st = await sendMail({ to: u.email, subject: fill(d.subject, vars), body: fill(d.body, vars), link, imageUrl: d.imageUrl ?? undefined, campaignId: c.id, footer: { label: 'Dejar de recibir novedades', url: `${env.appUrl}/api/unsubscribe?token=${await unsubscribeToken(u.id)}` } })
      if (st === 'failed') failed++
    }))
  }
  const skipped = new Set(d.recipientIds).size - rcpts.length
  return Response.json({ campaign: { ...c, failed, skipped } }, { status: 201 })
})
