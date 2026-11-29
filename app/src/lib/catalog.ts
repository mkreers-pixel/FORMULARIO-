import { asc, eq } from 'drizzle-orm'
import { db, categories, faqs, priceItems, products } from '@/db'
import { getContent } from './content'
import { getSettings } from './mail'

/** Catálogo ordenado por categoría con toda la info importante. Lo usa el PDF "revista". */
export async function buildCatalog(categoryId?: string) {
  const [s, landing, sizeGuide, cats, prods, qs, prices] = await Promise.all([
    getSettings(), getContent('landing'), getContent('sizeGuide'),
    db.select().from(categories).where(eq(categories.active, true)).orderBy(asc(categories.sort)),
    db.select().from(products).where(eq(products.active, true)).orderBy(asc(products.sort)),
    db.select().from(faqs).where(eq(faqs.active, true)).orderBy(asc(faqs.sort)),
    db.select().from(priceItems).where(eq(priceItems.active, true)).orderBy(asc(priceItems.sort)),
  ])
  const activeIds = new Set(cats.map((c) => c.id))
  const groups = cats.map((c) => ({ id: c.id as string | null, name: c.name, products: prods.filter((p) => p.categoryId === c.id) }))
  // Productos sin categoría (o de una categoría desactivada) van al final
  groups.push({ id: null, name: 'Otros diseños', products: prods.filter((p) => !p.categoryId || !activeIds.has(p.categoryId)) })
  const visible = groups.filter((g) => g.products.length && (!categoryId || g.id === categoryId))
  return {
    studio: s.studio, whatsapp: s.whatsapp, alias: s.alias, instagram: s.instagram, tiktok: s.tiktok, senaPct: s.senaPct, plazoDias: s.plazoDias,
    tagline: landing.title, promo: landing.promoOn ? landing.promo : '',
    groups: visible,
    prices: prices.map((p) => ({ name: p.name, price: p.price, isBase: p.isBase })),
    faqs: qs.map((q) => ({ question: q.question, answer: q.answer })),
    sizeGuide,
  }
}
export type Catalog = Awaited<ReturnType<typeof buildCatalog>>
