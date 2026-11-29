import { z } from 'zod'
import { handler } from '@/lib/http'
import { buildCatalog } from '@/lib/catalog'
import { renderCatalogPdf } from '@/lib/catalogPdf'

/** Catálogo digital tipo revista (PDF). ?category=<id> para una sola categoría. */
export const GET = handler(async (req) => {
  const raw = new URL(req.url).searchParams.get('category') ?? undefined
  const category = raw && z.uuid().safeParse(raw).success ? raw : undefined
  const catalog = await buildCatalog(category)
  const imageUrls = Object.fromEntries(catalog.groups.flatMap((g) => g.products.map((p) => [p.id, p.imageUrl] as const)))
  const pdf = await renderCatalogPdf(catalog, imageUrls)
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="catalogo-lucid-touch.pdf"', 'Cache-Control': 'no-store' } })
})
