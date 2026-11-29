import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { sql } from '@/db'
import { resetDb, post, get, ctx, idCtx, signup, adminCookie } from './helpers'
import * as categories from '@/app/api/admin/categories/route'
import * as category from '@/app/api/admin/categories/[id]/route'
import * as categoriesOrder from '@/app/api/admin/categories/order/route'
import * as products from '@/app/api/admin/products/route'
import * as product from '@/app/api/admin/products/[id]/route'
import * as faqs from '@/app/api/admin/faqs/route'
import * as prices from '@/app/api/admin/prices/route'
import * as price from '@/app/api/admin/prices/[id]/route'
import * as content from '@/app/api/admin/content/[key]/route'
import * as adminSettings from '@/app/api/admin/settings/route'
import { GET as site } from '@/app/api/site/route'
import { buildCatalog } from '@/lib/catalog'
import { GET as catalogPdf } from '@/app/api/catalog.pdf/route'

beforeAll(async () => {
  const m = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  await migrate(drizzle(m), { migrationsFolder: './drizzle' })
  await m.end()
})
beforeEach(resetDb)
afterAll(() => sql.end())

const json = async (r: Response) => r.json()
let admin: string
beforeEach(async () => { admin = await adminCookie() })

describe('permisos', () => {
  it('el panel admin rechaza anónimos y clientas', async () => {
    const client = await signup('Sofi', 'sofi@x.com')
    expect((await categories.GET(get('/api/admin/categories'), ctx)).status).toBe(401)
    expect((await categories.GET(get('/api/admin/categories', client), ctx)).status).toBe(403)
    expect((await adminSettings.PATCH(post('/api/admin/settings', { studio: 'X' }, client, 'PATCH'), ctx)).status).toBe(403)
  })
})

describe('categorías y productos', () => {
  it('crea, ordena, edita y borra categorías; los productos quedan sin categoría', async () => {
    const a = (await json(await categories.POST(post('/api/admin/categories', { name: 'Clásicas' }, admin), ctx))).item
    const b = (await json(await categories.POST(post('/api/admin/categories', { name: 'Kawaii' }, admin), ctx))).item
    expect([a.sort, b.sort]).toEqual([0, 1])
    await categoriesOrder.PUT(post('/api/admin/categories/order', { ids: [b.id, a.id] }, admin, 'PUT'), ctx)
    expect((await json(await categories.GET(get('/api/admin/categories', admin), ctx))).items.map((c: { name: string }) => c.name)).toEqual(['Kawaii', 'Clásicas'])
    const p = (await json(await products.POST(post('/api/admin/products', { name: 'Cherry Bow', price: 21000, categoryId: b.id, promo: true }, admin), ctx))).item
    expect((await category.PATCH(post('/x', { name: 'Kawaii ✨' }, admin, 'PATCH'), idCtx(b.id))).status).toBe(200)
    await category.DELETE(post('/x', {}, admin, 'DELETE'), idCtx(b.id))
    const after = (await json(await product.PATCH(post('/x', {}, admin, 'PATCH'), idCtx(p.id)))).item
    expect(after.categoryId).toBeNull()
  })
  it('valida datos y ids inexistentes', async () => {
    expect((await products.POST(post('/api/admin/products', { name: '', price: -5 }, admin), ctx)).status).toBe(400)
    expect((await product.PATCH(post('/x', { name: 'a' }, admin, 'PATCH'), idCtx('no-es-uuid'))).status).toBe(404)
    expect((await product.PATCH(post('/x', { name: 'a' }, admin, 'PATCH'), idCtx('00000000-0000-4000-8000-000000000000'))).status).toBe(404)
    expect((await products.POST(post('/api/admin/products', { name: 'x', price: 1, imageUrl: 'javascript:alert(1)' }, admin), ctx)).status).toBe(400)
  })
})

describe('precios, preguntas frecuentes y guía de talles', () => {
  it('el precio base no se puede borrar pero sí los extras', async () => {
    await sql`insert into price_items (key,name,price,is_base,sort) values ('base','Base lisa',12000,true,0)`
    const base = (await json(await prices.GET(get('/api/admin/prices', admin), ctx))).items[0]
    expect((await price.DELETE(post('/x', {}, admin, 'DELETE'), idCtx(base.id))).status).toBe(409)
    const extra = (await json(await prices.POST(post('/api/admin/prices', { name: 'Cadena larga', price: 4500 }, admin), ctx))).item
    expect(extra.key).toMatch(/^x/)
    expect((await price.PATCH(post('/x', { price: 5000 }, admin, 'PATCH'), idCtx(extra.id))).status).toBe(200)
    expect((await price.DELETE(post('/x', {}, admin, 'DELETE'), idCtx(extra.id))).status).toBe(200)
  })
  it('edita la guía de talles y el inicio; /api/site publica solo lo activo y ordenado', async () => {
    await faqs.POST(post('/api/admin/faqs', { question: '¿Cuánto tardan?', answer: '5 a 10 días' }, admin), ctx)
    await faqs.POST(post('/api/admin/faqs', { question: 'Oculta', answer: 'x', active: false }, admin), ctx)
    await content.PUT(post('/x', { title: 'Medidas', table: [{ size: 0, mm: 18 }] }, admin, 'PUT'), { params: Promise.resolve({ key: 'sizeGuide' }) })
    await content.PUT(post('/x', { promoOn: true, promo: '2do set -15%', order: ['catalog', 'promo', 'steps', 'faq', 'pay'] }, admin, 'PUT'), { params: Promise.resolve({ key: 'landing' }) })
    const s = await json(await site(get('/api/site'), ctx))
    expect(s.faqs.map((f: { question: string }) => f.question)).toEqual(['¿Cuánto tardan?'])
    expect(s.sizeGuide.title).toBe('Medidas')
    expect(s.sizeGuide.steps.length).toBeGreaterThan(0) // conserva los valores por defecto
    expect(s.landing).toMatchObject({ promoOn: true, order: ['catalog', 'promo', 'steps', 'faq', 'pay'] })
    expect((await content.PUT(post('/x', { order: ['promo', 'promo', 'steps', 'faq', 'pay'] }, admin, 'PUT'), { params: Promise.resolve({ key: 'landing' }) })).status).toBe(400)
    expect((await content.PUT(post('/x', {}, admin, 'PUT'), { params: Promise.resolve({ key: 'otra' }) })).status).toBe(404)
  })
  it('ajustes: valida el WhatsApp y guarda los avisos', async () => {
    expect((await adminSettings.PATCH(post('/x', { whatsapp: '+54 11 7609' }, admin, 'PATCH'), ctx)).status).toBe(400)
    const r = await json(await adminSettings.PATCH(post('/x', { whatsapp: '5491176096066', alias: 'mi.alias', notifyOrder: false, senaPct: 40 }, admin, 'PATCH'), ctx))
    expect(r.settings).toMatchObject({ whatsapp: '5491176096066', alias: 'mi.alias', notifyOrder: false, senaPct: 40 })
  })
})

describe('catálogo revista', () => {
  it('agrupa por categoría en orden, deja "Otros" al final y excluye lo inactivo', async () => {
    const c1 = (await json(await categories.POST(post('/x', { name: 'Clásicas' }, admin), ctx))).item
    const c2 = (await json(await categories.POST(post('/x', { name: 'Kawaii' }, admin), ctx))).item
    await categories.POST(post('/x', { name: 'Vacía' }, admin), ctx)
    for (const [name, categoryId, active] of [['Suelto', null, true], ['K1', c2.id, true], ['C1', c1.id, true], ['Oculto', c1.id, false]] as const)
      await products.POST(post('/x', { name, price: 1000, categoryId, active }, admin), ctx)
    const cat = await buildCatalog()
    expect(cat.groups.map((g) => [g.name, g.products.map((p) => p.name)])).toEqual([['Clásicas', ['C1']], ['Kawaii', ['K1']], ['Otros diseños', ['Suelto']]])
    expect((await buildCatalog(c2.id)).groups.map((g) => g.name)).toEqual(['Kawaii'])
  })
  it('descarga un PDF válido', async () => {
    const c = (await json(await categories.POST(post('/x', { name: 'Kawaii ✨' }, admin), ctx))).item
    await products.POST(post('/x', { name: 'Cherry Bow 🎀', description: 'Almendra rosa con moños', price: 21000, categoryId: c.id, promo: true }, admin), ctx)
    await faqs.POST(post('/x', { question: '¿Cuánto tardan?', answer: 'Entre 5 y 10 días.' }, admin), ctx)
    const r = await catalogPdf(get('/api/catalog.pdf'), ctx)
    expect(r.headers.get('content-type')).toBe('application/pdf')
    const buf = Buffer.from(await r.arrayBuffer())
    expect(buf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(buf.length).toBeGreaterThan(5000)
  })
})

describe('imágenes del inicio', () => {
  it('rechaza esquemas peligrosos en los banners', async () => {
    const key = { params: Promise.resolve({ key: 'landing' }) }
    expect((await content.PUT(post('/x', { promoImg: 'javascript:alert(1)' }, admin, 'PUT'), key)).status).toBe(400)
    expect((await content.PUT(post('/x', { promoImg: 'https://cdn.x.com/a.jpg' }, admin, 'PUT'), key)).status).toBe(200)
  })
})
