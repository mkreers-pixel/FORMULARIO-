import { handler, requireUser } from '@/lib/http'
import { quotaFor } from '@/lib/aiQuota'

export const GET = handler(async (req) => {
  const me = await requireUser(req)
  const [design, analyze] = await Promise.all([quotaFor(me.id, me.role, 'design'), quotaFor(me.id, me.role, 'analyze')])
  const j = (q: { used: number; limit: number }) => ({ used: q.used, limit: Number.isFinite(q.limit) ? q.limit : null })
  return Response.json({ design: j(design), analyze: j(analyze) })
})
