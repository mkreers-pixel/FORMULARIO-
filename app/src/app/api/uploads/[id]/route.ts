import { loadUpload, uploadId } from '@/lib/uploads'

// Las imágenes son públicas por link (el id es un UUID imposible de adivinar), igual que en un bucket público.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const clean = uploadId('/api/uploads/' + id)
  const u = clean ? await loadUpload(clean) : null
  if (!u) return new Response('No encontrada', { status: 404 })
  return new Response(new Uint8Array(u.data), { headers: { 'Content-Type': u.contentType, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } })
}
