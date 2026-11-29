import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, settings } from '@/db'
import { handler, body, requireAdmin } from '@/lib/http'
import { getSettings } from '@/lib/mail'

const patch = z.object({
  studio: z.string().trim().min(1).max(60), adminEmail: z.email().or(z.literal('')), whatsapp: z.string().regex(/^\d{8,15}$/, 'Solo números, con código de país').or(z.literal('')),
  alias: z.string().trim().max(60), senaPct: z.number().int().min(0).max(100), plazoDias: z.number().int().min(1).max(365),
  instagram: z.url().max(200).refine((u) => /^https?:\/\//i.test(u)).or(z.literal('')), tiktok: z.url().max(200).refine((u) => /^https?:\/\//i.test(u)).or(z.literal('')),
  waReadyMsg: z.string().trim().min(1).max(800),
  notifyRegister: z.boolean(), notifyOrder: z.boolean(), notifySupport: z.boolean(), notifyClient: z.boolean(),
}).partial()

export const GET = handler(async (req) => { await requireAdmin(req); return Response.json({ settings: await getSettings() }) })
export const PATCH = handler(async (req) => {
  await requireAdmin(req)
  const d = await body(req, patch)
  await getSettings()
  const [s] = Object.keys(d).length ? await db.update(settings).set(d).where(eq(settings.id, 1)).returning() : [await getSettings()]
  return Response.json({ settings: s })
})
