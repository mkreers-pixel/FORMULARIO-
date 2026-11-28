import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, users } from '@/db'
import { handler, body, requireUser } from '@/lib/http'
import { publicUser } from '@/lib/auth'

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).or(z.literal(''))
const patch = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  newsletterOptIn: z.boolean().optional(),
  appearance: z.object({ theme: z.string().max(20).optional(), font: z.string().max(40).optional(), c1: color.optional(), c2: color.optional(), cbg: color.optional() }).optional(),
})

export const GET = handler(async (req) => Response.json({ user: publicUser(await requireUser(req)) }))

export const PATCH = handler(async (req) => {
  const me = await requireUser(req)
  const d = await body(req, patch)
  const [u] = await db.update(users).set({ ...d }).where(eq(users.id, me.id)).returning()
  return Response.json({ user: publicUser(u) })
})
