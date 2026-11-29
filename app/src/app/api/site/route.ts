import { asc, eq } from 'drizzle-orm'
import { db, categories, faqs, priceItems, products } from '@/db'
import { handler } from '@/lib/http'
import { getContent } from '@/lib/content'
import { getSettings } from '@/lib/mail'

/** Todo lo que necesita la parte pública de la app: inicio, catálogo, preguntas, talles y precios. */
export const GET = handler(async () => {
  const [s, landing, sizeGuide, cats, prods, qs, prices] = await Promise.all([
    getSettings(), getContent('landing'), getContent('sizeGuide'),
    db.select().from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sort)),
    db.select().from(products).where(eq(products.active, true)).orderBy(asc(products.sort)),
    db.select().from(faqs).where(eq(faqs.active, true)).orderBy(asc(faqs.sort)),
    db.select().from(priceItems).where(eq(priceItems.active, true)).orderBy(asc(priceItems.sort)),
  ])
  return Response.json({
    studio: { name: s.studio, whatsapp: s.whatsapp, alias: s.alias, senaPct: s.senaPct, plazoDias: s.plazoDias, instagram: s.instagram, tiktok: s.tiktok },
    landing, sizeGuide, categories: cats, products: prods, faqs: qs,
    prices: prices.map((p) => ({ id: p.id, key: p.key, name: p.name, price: p.price, isBase: p.isBase })),
  })
})
