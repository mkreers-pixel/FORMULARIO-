import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db, siteContent } from '@/db'

export const SHAPES = ['cuadrada', 'redonda', 'almendra', 'coffin', 'stiletto'] as const
export const METHODS = ['Transferencia', 'Efectivo (entrega presencial)'] as const
export const SECTIONS = ['promo', 'steps', 'catalog', 'faq', 'pay'] as const

export const DEFAULT_LANDING = {
  title: 'Press on hechas a mano',
  sub: 'Elegí tu forma, tu diseño y tu talle. Las hago en casa y te las mando o te las entrego.',
  heroBg: 'kawaii', heroImg: '', promo: '', promoOn: false, promoImg: '', hide: [] as string[],
  order: [...SECTIONS] as string[],
  stepsTitle: 'cómo funciona', catTitle: 'catálogo', faqTitle: 'preguntas frecuentes', payTitle: 'pagos y reservas', payExtra: '',
  steps: [{ e: '📏', t: 'Elegí forma y talles' }, { e: '🖼️', t: 'Subí tu diseño y mirá el precio' }, { e: '💬', t: 'Confirmás por WhatsApp' }],
}
const str = (n: number) => z.string().max(n)
const img = z.string().max(2000).refine((u) => u === '' || /^(https?:\/\/|\/)/i.test(u), 'Debe ser un link http(s)')
export const landingSchema = z.object({
  title: str(80), sub: str(300), heroBg: str(20), heroImg: img, promo: str(160), promoOn: z.boolean(), promoImg: img,
  hide: z.array(z.enum(SECTIONS)).max(5), order: z.array(z.enum(SECTIONS)).length(SECTIONS.length).refine((a) => new Set(a).size === a.length, 'Secciones repetidas'),
  stepsTitle: str(40), catTitle: str(40), faqTitle: str(40), payTitle: str(40), payExtra: str(300),
  steps: z.array(z.object({ e: str(8), t: str(80) })).length(3),
}).partial()

export const DEFAULT_SIZE_GUIDE = {
  title: 'Cómo tomarte la medida',
  intro: 'Medí el ancho de cada uña en su parte más ancha, sin apretar. Hacelo con ambas manos: pueden ser distintas.',
  steps: [
    { t: 'Método cinta', d: 'Pegá una tirita de cinta de papel sobre la uña, marcá los dos bordes con una lapicera, despegala y medí la distancia en milímetros con una regla.' },
    { t: 'Método regla', d: 'Apoyá una regla milimetrada sobre la uña y anotá el ancho en su parte más ancha.' },
    { t: 'Dos fotos', d: 'Si preferís, mandanos una foto de tus manos con una moneda al lado de cada dedo y te decimos tu talle.' },
  ],
  tip: 'Si estás entre dos talles, elegí el más grande y limá los costados.',
  table: [{ size: 0, mm: 18 }, { size: 1, mm: 17 }, { size: 2, mm: 16 }, { size: 3, mm: 15 }, { size: 4, mm: 14 }, { size: 5, mm: 13 }, { size: 6, mm: 12 }, { size: 7, mm: 11 }, { size: 8, mm: 10 }, { size: 9, mm: 9 }],
}
export const sizeGuideSchema = z.object({
  title: str(80), intro: str(400), tip: str(300),
  steps: z.array(z.object({ t: str(60), d: str(500) })).max(6),
  table: z.array(z.object({ size: z.number().int().min(0).max(20), mm: z.number().min(1).max(40) })).max(20),
}).partial()

export const CONTENT = { landing: { defaults: DEFAULT_LANDING, schema: landingSchema }, sizeGuide: { defaults: DEFAULT_SIZE_GUIDE, schema: sizeGuideSchema } } as const
export type ContentKey = keyof typeof CONTENT
export const isContentKey = (k: string): k is ContentKey => k in CONTENT

export async function getContent<K extends ContentKey>(key: K): Promise<(typeof CONTENT)[K]['defaults']> {
  const [row] = await db.select().from(siteContent).where(eq(siteContent.key, key))
  return { ...CONTENT[key].defaults, ...(row?.value ?? {}) } as (typeof CONTENT)[K]['defaults']
}
export async function setContent(key: ContentKey, patch: Record<string, unknown>) {
  const merged = { ...(await getContent(key)), ...patch }
  await db.insert(siteContent).values({ key, value: merged }).onConflictDoUpdate({ target: siteContent.key, set: { value: merged, updatedAt: new Date() } })
  return merged
}
