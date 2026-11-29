import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { desc, eq } from 'drizzle-orm'
import { db, sql, emailLogs, settings, users, aiUsage } from '@/db'
import { resetDb, post, get, ctx, idCtx, signup, adminCookie } from './helpers'
import * as uploadsRoute from '@/app/api/uploads/route'
import * as templates from '@/app/api/admin/email-templates/route'
import * as template from '@/app/api/admin/email-templates/[key]/route'
import * as templateTest from '@/app/api/admin/email-templates/[key]/test/route'
import * as campaigns from '@/app/api/admin/campaigns/route'
import * as recipients from '@/app/api/admin/campaigns/recipients/route'
import { GET as unsubscribe } from '@/app/api/unsubscribe/route'
import { POST as analyze } from '@/app/api/ai/analyze/route'
import { POST as design } from '@/app/api/ai/design/route'
import { GET as quota } from '@/app/api/ai/quota/route'
import * as boards from '@/app/api/boards/route'
import * as cards from '@/app/api/boards/[id]/cards/route'
import * as register from '@/app/api/auth/register/route'
import * as orders from '@/app/api/orders/route'
import { unsubscribeToken } from '@/lib/auth'
import { resetModelCache } from '@/lib/gemini'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const json = (r: Response) => r.json()
const mails = () => db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt))
function upload(cookie: string) {
  const fd = new FormData(); fd.set('file', new File([new Uint8Array(PNG)], 'a.png', { type: 'image/png' }))
  return uploadsRoute.POST(new Request('http://app.test/api/uploads', { method: 'POST', body: fd, headers: { cookie } }), ctx).then(json)
}
let admin: string, sofi: string, cami: string

beforeAll(async () => {
  const m = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  await migrate(drizzle(m), { migrationsFolder: './drizzle' })
  await m.end()
})
afterAll(() => sql.end())
beforeEach(async () => {
  await resetDb()
  await db.insert(settings).values({ id: 1, adminEmail: 'ameli@x.com' })
  await sql`insert into price_items (key,name,price,is_base,sort) values ('base','Base lisa',12000,true,0),('french','French',3000,false,1),('stones','Piedritas',2000,false,2)`
  admin = await adminCookie(); sofi = await signup('Sofi', 'sofi@x.com'); cami = await signup('Cami', 'cami@x.com')
})
afterEach(() => { vi.unstubAllGlobals(); delete process.env.GEMINI_API_KEY; delete process.env.GEMINI_TEXT_MODEL; resetModelCache() })

describe('plantillas de email', () => {
  it('lista, edita, usa la plantilla editada y restaura la original', async () => {
    const list = (await json(await templates.GET(get('/x', admin), ctx)))
    expect(list.templates.map((t: { key: string }) => t.key)).toContain('welcome')
    expect(list.variables).toContain('nombre')
    expect((await template.PUT(post('/x', { subject: 'Hola {nombre} 💖', body: 'Bienvenida a {estudio}' }, admin, 'PUT'), { params: Promise.resolve({ key: 'welcome' }) })).status).toBe(200)
    await register.POST(post('/x', { name: 'Ana', email: 'ana@x.com', password: 'abcdef12', acceptTerms: true, phone: '1155551234' }), ctx)
    expect((await mails()).find((m) => m.toEmail === 'ana@x.com')).toMatchObject({ subject: 'Hola Ana 💖', body: 'Bienvenida a Lucid Touch' })
    await template.DELETE(post('/x', {}, admin, 'DELETE'), { params: Promise.resolve({ key: 'welcome' }) })
    expect((await json(await templates.GET(get('/x', admin), ctx))).templates.find((t: { key: string }) => t.key === 'welcome').edited).toBe(false)
  })
  it('manda una prueba a la admin, valida la plantilla y exige ser admin', async () => {
    expect((await templateTest.POST(post('/x', {}, admin), { params: Promise.resolve({ key: 'order' }) })).status).toBe(200)
    expect((await mails()).find((m) => m.toEmail === 'ameli@x.com' && m.subject.includes('LT-0001'))).toBeTruthy()
    await templateTest.POST(post('/x', {}, admin), { params: Promise.resolve({ key: 'reset' }) })
    expect((await mails()).find((m) => m.subject.includes('contraseña'))?.link).toBe('http://app.test/reset?token=ejemplo-de-prueba') // la prueba muestra el botón
    expect((await templateTest.POST(post('/x', {}, admin), { params: Promise.resolve({ key: 'otra' }) })).status).toBe(404)
    expect((await template.PUT(post('/x', { subject: '', body: 'x' }, admin, 'PUT'), { params: Promise.resolve({ key: 'order' }) })).status).toBe(400)
    expect((await template.PUT(post('/x', { subject: 'a', body: 'b' }, sofi, 'PUT'), { params: Promise.resolve({ key: 'order' }) })).status).toBe(403)
  })
})

describe('novedades', () => {
  it('segmenta clientas y respeta a quienes no aceptaron novedades', async () => {
    await register.POST(post('/x', { name: 'Nora', email: 'nora@x.com', password: 'abcdef12', acceptTerms: true, phone: '1155551234', newsletter: false }), ctx)
    await sql`insert into price_items (key,name,price,is_base,sort) values ('x','y',1,false,9) on conflict do nothing`
    await orders.POST(post('/x', { shape: 'coffin', color: '#f6b8d1', extras: [], sizes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0], method: 'Transferencia' }, sofi), ctx)
    const all = await json(await recipients.GET(get('/x', admin), ctx))
    expect(all.recipients.map((r: { name: string }) => r.name)).toEqual(['Cami', 'Sofi'])
    expect(all.optedOut).toBe(1)
    const withOrders = await json(await recipients.GET(get('/api/x?segment=with_orders', admin), ctx))
    expect(withOrders.recipients.map((r: { name: string }) => r.name)).toEqual(['Sofi'])
    expect((await json(await recipients.GET(get('/api/x?segment=no_orders', admin), ctx))).recipients.map((r: { name: string }) => r.name)).toEqual(['Cami'])
  })
  it('envía solo a las elegidas que aceptan, con su nombre, banner y link de baja', async () => {
    const nora = await register.POST(post('/x', { name: 'Nora', email: 'nora@x.com', password: 'abcdef12', acceptTerms: true, phone: '1155551234', newsletter: false }), ctx)
    const ids = Object.fromEntries((await db.select().from(users)).map((u) => [u.name, u.id]))
    const banner = (await upload(admin)).url
    const r = await campaigns.POST(post('/x', { subject: 'Nueva colección ✨', body: 'Hola {nombre}! Llegaron diseños nuevos.', imageUrl: banner, recipientIds: [ids.Sofi, ids.Nora] }, admin), ctx)
    expect(r.status).toBe(201)
    const c = (await json(r)).campaign
    expect(c).toMatchObject({ recipientCount: 1, skipped: 1, failed: 0 })
    const sent = (await mails()).filter((m) => m.campaignId === c.id)
    expect(sent.map((m) => m.toEmail)).toEqual(['sofi@x.com'])
    expect(sent[0].body).toBe('Hola Sofi! Llegaron diseños nuevos.')
    expect((await json(await campaigns.GET(get('/x', admin), ctx))).campaigns[0].subject).toBe('Nueva colección ✨')
    expect((await campaigns.POST(post('/x', { subject: 'a', body: 'b', recipientIds: [ids.Nora] }, admin), ctx)).status).toBe(400)
    expect((await campaigns.POST(post('/x', { subject: 'a', body: 'b', recipientIds: [ids.Sofi] }, sofi), ctx)).status).toBe(403)
    void nora
  })
  it('el link de baja desactiva las novedades y rechaza tokens falsos', async () => {
    const [u] = await db.select().from(users).where(eq(users.email, 'sofi@x.com'))
    expect(u.newsletterOptIn).toBe(true)
    const ok = await unsubscribe(get('/api/unsubscribe?token=' + (await unsubscribeToken(u.id))))
    expect(ok.status).toBe(200)
    expect((await db.select().from(users).where(eq(users.id, u.id)))[0].newsletterOptIn).toBe(false)
    expect((await unsubscribe(get('/api/unsubscribe?token=falso'))).status).toBe(400)
  })
})

describe('IA (Gemini)', () => {
  const MODELS = { models: ['gemini-2.5-flash', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-2.5-flash-image', 'gemini-3.1-flash-image', 'embedding-001'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: n.startsWith('embedding') ? ['embedContent'] : ['generateContent'] })) }
  // La app primero consulta la lista de modelos; esa llamada se responde aparte y no cuenta como llamada a la IA
  const gemini = (impl: (url: string, init: RequestInit) => Response) => {
    const f = vi.fn(async (url: string | URL, init: RequestInit) => (String(url).includes('/models?') ? new Response(JSON.stringify(MODELS)) : impl(String(url), init)))
    vi.stubGlobal('fetch', f)
    const gen = () => f.mock.calls.filter((c) => !String(c[0]).includes('/models?'))
    return Object.assign(f, { gen })
  }
  const analysisJson = { shape: 'coffin', color: '#c9c6f5', extras: ['french', 'stones', 'inventado'], complexity: 'media', notes: 'French lila con piedritas' }
  const ok = (parts: unknown[]) => new Response(JSON.stringify({ candidates: [{ content: { parts } }] }))

  it('analiza una foto, descarta claves inventadas y estima el precio con la lista de la admin', async () => {
    process.env.GEMINI_API_KEY = 'k'
    const f = gemini(() => ok([{ text: JSON.stringify(analysisJson) }]))
    const { url } = await upload(sofi)
    const r = await analyze(post('/x', { imageUrl: url }, sofi), ctx)
    expect(r.status).toBe(200)
    const d = await json(r)
    expect(d.analysis).toMatchObject({ shape: 'coffin', extras: ['french', 'stones'], complexity: 'media' })
    expect(d.estimate.total).toBe(17000)
    const [calledUrl, init] = f.gen()[0] as unknown as [string, RequestInit]
    expect(calledUrl).toContain('gemini-3.8-flash:generateContent') // elige el modelo de texto más nuevo, sin -lite ni -image
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('k')
    expect(String(init.body)).toContain('french: French')
  })
  const IMG = { inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }
  const brief = { aesthetic: 'coquette', palette: ['#f6b8d1', '#ffffff', '#e8a0bf'], finish: 'glossy', decorations: 'tiny 3D bows and pearls', shape: 'almond', description: 'Pastel pink coquette almond nails with 3D bows' }
  const imageCall = (f: { gen: () => unknown[] }) => f.gen().find((c) => String((c as [string])[0]).includes('flash-image:generateContent')) as unknown as [string, RequestInit]
  const textCall = (f: { gen: () => unknown[] }) => f.gen().find((c) => String((c as [string])[0]).includes('3.8-flash:generateContent')) as unknown as [string, RequestInit]
  const count = (body: string, needle: string) => body.split(needle).length - 1

  it('genera en dos pasos: ficha de estilo con las imágenes del tablero y luego la imagen', async () => {
    process.env.GEMINI_API_KEY = 'k'
    const f = gemini((url) => (url.includes('flash-image') ? ok([{ text: 'listo' }, IMG]) : ok([{ text: JSON.stringify(brief) }])))
    const b = (await json(await boards.POST(post('/x', { name: 'Moños' }, sofi), ctx))).board
    await cards.POST(post('/x', { type: 'note', text: 'moños 3D chiquitos' }, sofi), idCtx(b.id))
    await cards.POST(post('/x', { type: 'color', text: '#f6b8d1' }, sofi), idCtx(b.id))
    for (let i = 0; i < 2; i++) await cards.POST(post('/x', { type: 'img', imageUrl: (await upload(sofi)).url }, sofi), idCtx(b.id))
    // La clienta NO marcó referencias: igual se usan las imágenes del tablero
    const r = await design(post('/x', { prompt: 'almendra rosa pastel con french', boardId: b.id }, sofi), ctx)
    expect(r.status).toBe(200)
    const d = await json(r)
    expect(d.imageUrl).toMatch(/^\/api\/uploads\//)
    expect(d.remaining).toBe(4)
    const t1 = String(textCall(f)[1].body)
    expect(t1).toContain('moños 3D chiquitos')
    expect(t1).toContain('almendra rosa pastel')
    expect(count(t1, '"inlineData"')).toBe(2)
    const t2 = String(imageCall(f)[1].body)
    expect(t2).toContain('#f6b8d1, #ffffff, #e8a0bf') // la paleta de la ficha viaja a la imagen
    expect(t2).toContain('tiny 3D bows and pearls')
    expect(t2).toContain('MUST clearly match')
    expect(t2).not.toContain('no las copies')
    expect(count(t2, '"inlineData"')).toBe(2)
  })
  it('si la ficha de estilo falla, igual genera la imagen; sin tablero ni notas no hace el paso 1', async () => {
    process.env.GEMINI_API_KEY = 'k'
    const f = gemini((url) => (url.includes('flash-image') ? ok([IMG]) : new Response('boom', { status: 500 })))
    const b = (await json(await boards.POST(post('/x', { name: 'Y2K' }, sofi), ctx))).board
    await cards.POST(post('/x', { type: 'note', text: 'cromo' }, sofi), idCtx(b.id))
    expect((await design(post('/x', { prompt: 'cromo espejado', boardId: b.id }, sofi), ctx)).status).toBe(200)
    const g = gemini(() => ok([IMG]))
    expect((await design(post('/x', { prompt: 'liso rojo' }, sofi), ctx)).status).toBe(200)
    expect(g.gen()).toHaveLength(1) // solo la generación de imagen
  })
  it('respeta el límite diario y lo devuelve si la IA falla', async () => {
    process.env.GEMINI_API_KEY = 'k'
    await db.update(settings).set({ aiDailyLimit: 2 })
    gemini(() => new Response('error', { status: 500 }))
    expect((await design(post('/x', { prompt: 'algo lindo' }, sofi), ctx)).status).toBe(502)
    expect(await db.select().from(aiUsage)).toHaveLength(0) // la falla no gasta cuota
    gemini(() => ok([{ inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }]))
    expect((await design(post('/x', { prompt: 'algo lindo' }, sofi), ctx)).status).toBe(200)
    expect((await design(post('/x', { prompt: 'otro lindo' }, sofi), ctx)).status).toBe(200)
    expect((await design(post('/x', { prompt: 'uno más' }, sofi), ctx)).status).toBe(429)
    expect((await json(await quota(get('/x', sofi), ctx))).design).toEqual({ used: 2, limit: 2 })
    expect((await design(post('/x', { prompt: 'otra clienta' }, cami), ctx)).status).toBe(200) // el límite es por clienta
  })
  it('sin API key, sin sesión o con imágenes ajenas', async () => {
    const f = gemini(() => ok([]))
    expect((await design(post('/x', { prompt: 'algo lindo' }, sofi), ctx)).status).toBe(503)
    process.env.GEMINI_API_KEY = 'k'
    expect((await design(post('/x', { prompt: 'algo lindo' }), ctx)).status).toBe(401)
    const camis = (await upload(cami)).url
    expect((await design(post('/x', { prompt: 'algo lindo', referenceUrls: [camis] }, sofi), ctx)).status).toBe(400)
    expect((await analyze(post('/x', { imageUrl: camis }, sofi), ctx)).status).toBe(400)
    expect(f.gen()).toHaveLength(0)
  })
  it('si la IA no devuelve imagen, responde un error claro', async () => {
    process.env.GEMINI_API_KEY = 'k'
    gemini(() => new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } })))
    const r = await design(post('/x', { prompt: 'algo lindo' }, sofi), ctx)
    expect(r.status).toBe(502)
    expect((await json(r)).error).toContain('otro texto')
  })
  it('si el modelo da 404 vuelve a elegir y reintenta; con la variable de entorno usa ese modelo', async () => {
    process.env.GEMINI_API_KEY = 'k'
    let n = 0
    const f = gemini((url) => (url.includes('gemini-3.8-flash:') && n++ === 0 ? new Response('not found', { status: 404 }) : ok([{ text: JSON.stringify(analysisJson) }])))
    const { url } = await upload(sofi)
    expect((await analyze(post('/x', { imageUrl: url }, sofi), ctx)).status).toBe(200)
    expect(f.gen()).toHaveLength(2)
    resetModelCache(); process.env.GEMINI_TEXT_MODEL = 'mi-modelo-fijo'
    const g = gemini(() => ok([{ text: JSON.stringify(analysisJson) }]))
    await analyze(post('/x', { imageUrl: url }, sofi), ctx)
    expect((g.gen()[0] as unknown as [string])[0]).toContain('mi-modelo-fijo:generateContent')
  })
})
