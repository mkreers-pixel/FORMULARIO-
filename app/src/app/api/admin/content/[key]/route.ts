import { z } from 'zod'
import { handler, body, requireAdmin, HttpError } from '@/lib/http'
import { CONTENT, getContent, isContentKey, setContent } from '@/lib/content'

export const GET = handler(async (req, ctx) => {
  await requireAdmin(req)
  const { key } = await ctx.params
  if (!isContentKey(key)) throw new HttpError(404, 'No encontrado')
  return Response.json({ content: await getContent(key) })
})
export const PUT = handler(async (req, ctx) => {
  await requireAdmin(req)
  const { key } = await ctx.params
  if (!isContentKey(key)) throw new HttpError(404, 'No encontrado')
  const d = await body(req, CONTENT[key].schema as z.ZodType<Record<string, unknown>>)
  return Response.json({ content: await setContent(key, d) })
})
