import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { desc } from 'drizzle-orm'
import { db, sql, emailLogs, settings } from '@/db'
import { resetDb, post, get, ctx, idCtx, signup, adminCookie } from './helpers'
import * as uploadsRoute from '@/app/api/uploads/route'
import * as uploadGet from '@/app/api/uploads/[id]/route'
import * as boards from '@/app/api/boards/route'
import * as board from '@/app/api/boards/[id]/route'
import * as cards from '@/app/api/boards/[id]/cards/route'
import * as card from '@/app/api/cards/[id]/route'
import * as clients from '@/app/api/admin/clients/route'
import * as client from '@/app/api/admin/clients/[id]/route'
import * as support from '@/app/api/support/route'
import * as myEmails from '@/app/api/me/emails/route'
import * as orders from '@/app/api/orders/route'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const json = (r: Response) => r.json()
function upload(cookie: string, data: Buffer, name = 'a.png', type = 'image/png') {
  const fd = new FormData(); fd.set('file', new File([new Uint8Array(data)], name, { type }))
  return uploadsRoute.POST(new Request('http://app.test/api/uploads', { method: 'POST', body: fd, headers: { cookie } }), ctx)
}
let sofi: string, cami: string, admin: string

beforeAll(async () => {
  const m = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  await migrate(drizzle(m), { migrationsFolder: './drizzle' })
  await m.end()
})
afterAll(() => sql.end())
beforeEach(async () => {
  await resetDb()
  await db.insert(settings).values({ id: 1, adminEmail: 'ameli@x.com' })
  admin = await adminCookie(); sofi = await signup('Sofi', 'sofi@x.com'); cami = await signup('Cami', 'cami@x.com')
})

describe('imágenes', () => {
  it('sube, valida por contenido y sirve la imagen', async () => {
    const r = await upload(sofi, PNG)
    expect(r.status).toBe(201)
    const { url } = await json(r)
    const id = url.split('/').pop()
    const img = await uploadGet.GET(get(url), idCtx(id))
    expect(img.headers.get('content-type')).toBe('image/png')
    expect(img.headers.get('x-content-type-options')).toBe('nosniff')
    expect(Buffer.from(await img.arrayBuffer()).equals(PNG)).toBe(true)
  })
  it('rechaza SVG, texto disfrazado de imagen, archivos grandes y anónimos', async () => {
    expect((await upload(sofi, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.png', 'image/png')).status).toBe(400)
    expect((await upload(sofi, Buffer.alloc(3_100_000, 0xff), 'big.jpg', 'image/jpeg')).status).toBe(400) // 0xff... no es un JPG válido
    const bigJpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3_100_000)])
    expect((await upload(sofi, bigJpg, 'big.jpg', 'image/jpeg')).status).toBe(413)
    expect((await upload('', PNG)).status).toBe(401)
    expect((await uploadGet.GET(get('/x'), idCtx('no-es-un-id'))).status).toBe(404)
  })
})

describe('tableros de inspo', () => {
  let b: { id: string }
  beforeEach(async () => { b = (await json(await boards.POST(post('/x', { name: 'Moños' }, sofi), ctx))).board })

  it('agrega tarjetas de cada tipo con posición automática y las lista', async () => {
    const { url } = await json(await upload(sofi, PNG))
    for (const c of [{ type: 'color', text: '#f6b8d1' }, { type: 'note', text: 'moños 3D' }, { type: 'link', text: 'https://pinterest.com/pin/1' }, { type: 'img', imageUrl: url }])
      expect((await cards.POST(post('/x', c, sofi), idCtx(b.id))).status).toBe(201)
    const list = (await json(await boards.GET(get('/x', sofi), ctx))).boards[0]
    expect(list.cards.map((c: { type: string }) => c.type)).toEqual(['color', 'note', 'link', 'img'])
    expect(list.cards.map((c: { x: number; y: number }) => [c.x, c.y])).toEqual([[8, 8], [160, 8], [8, 143], [160, 143]])
  })
  it('valida las tarjetas (links peligrosos, colores, imágenes ajenas)', async () => {
    expect((await cards.POST(post('/x', { type: 'link', text: 'javascript:alert(1)' }, sofi), idCtx(b.id))).status).toBe(400)
    expect((await cards.POST(post('/x', { type: 'color', text: 'rojo' }, sofi), idCtx(b.id))).status).toBe(400)
    expect((await cards.POST(post('/x', { type: 'note', text: '' }, sofi), idCtx(b.id))).status).toBe(400)
    const camiImg = (await json(await upload(cami, PNG))).url
    expect((await cards.POST(post('/x', { type: 'img', imageUrl: camiImg }, sofi), idCtx(b.id))).status).toBe(400) // imagen de otra clienta
    expect((await cards.POST(post('/x', { type: 'img', imageUrl: 'https://cdn.x.com/a.jpg' }, sofi), idCtx(b.id))).status).toBe(201)
  })
  it('mueve, edita y borra tarjetas; nadie más puede tocarlas', async () => {
    const c = (await json(await cards.POST(post('/x', { type: 'note', text: 'hola' }, sofi), idCtx(b.id)))).card
    expect((await json(await card.PATCH(post('/x', { x: 200, y: 50 }, sofi, 'PATCH'), idCtx(c.id)))).card).toMatchObject({ x: 200, y: 50 })
    expect((await json(await card.PATCH(post('/x', { text: 'chau' }, sofi, 'PATCH'), idCtx(c.id)))).card.text).toBe('chau')
    expect((await card.PATCH(post('/x', { x: 1 }, cami, 'PATCH'), idCtx(c.id))).status).toBe(404)
    expect((await card.DELETE(post('/x', {}, cami, 'DELETE'), idCtx(c.id))).status).toBe(404)
    expect((await cards.POST(post('/x', { type: 'note', text: 'x' }, cami), idCtx(b.id))).status).toBe(404)
    expect((await card.DELETE(post('/x', {}, sofi, 'DELETE'), idCtx(c.id))).status).toBe(200)
  })
  it('limita la cantidad de tableros y renombra/borra', async () => {
    for (let i = 0; i < 9; i++) await boards.POST(post('/x', { name: 'T' + i }, sofi), ctx)
    expect((await boards.POST(post('/x', { name: 'otro' }, sofi), ctx)).status).toBe(409)
    expect((await board.PATCH(post('/x', { name: 'Y2K' }, sofi, 'PATCH'), idCtx(b.id))).status).toBe(200)
    expect((await board.DELETE(post('/x', {}, cami, 'DELETE'), idCtx(b.id))).status).toBe(404)
    expect((await board.DELETE(post('/x', {}, sofi, 'DELETE'), idCtx(b.id))).status).toBe(200)
  })
  it('la admin ve las clientas y sus inspos; las clientas no', async () => {
    await cards.POST(post('/x', { type: 'note', text: 'coquette' }, sofi), idCtx(b.id))
    const list = (await json(await clients.GET(get('/x', admin), ctx))).clients
    expect(list.map((c: { name: string }) => c.name).sort()).toEqual(['Cami', 'Sofi'])
    const sofiRow = list.find((c: { name: string }) => c.name === 'Sofi')
    expect(sofiRow).toMatchObject({ boards: 1, orders: 0, spent: 0 })
    const p = await json(await client.GET(get('/x', admin), idCtx(sofiRow.id)))
    expect(p.boards[0].cards[0].text).toBe('coquette')
    expect((await clients.GET(get('/x', sofi), ctx)).status).toBe(403)
    expect((await client.GET(get('/x', sofi), idCtx(sofiRow.id))).status).toBe(403)
  })
})

describe('soporte, emails y foto de referencia', () => {
  it('una consulta avisa a la clienta y a la admin y aparece en "mis emails"', async () => {
    expect((await support.POST(post('/x', { message: '¿Hacen envíos a Córdoba?' }, sofi), ctx)).status).toBe(201)
    const l = await db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt))
    expect(l.some((m) => m.toEmail === 'ameli@x.com' && m.body.includes('Córdoba'))).toBe(true)
    const mine = (await json(await myEmails.GET(get('/x', sofi), ctx))).emails
    expect(mine.map((m: { subject: string }) => m.subject)).toContain('Recibimos tu consulta')
    expect((await support.POST(post('/x', { message: 'x' }), ctx)).status).toBe(401)
  })
  it('un pedido guarda la foto de referencia solo si es de la clienta', async () => {
    await sql`insert into price_items (key,name,price,is_base,sort) values ('base','Base',12000,true,0)`
    const draft = { shape: 'coffin', color: '#f6b8d1', extras: [], sizes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0], method: 'Transferencia' }
    const mine = (await json(await upload(sofi, PNG))).url
    const o = (await json(await orders.POST(post('/x', { ...draft, referenceImageUrl: mine }, sofi), ctx))).order
    expect(o.referenceImageUrl).toBe(mine)
    const camis = (await json(await upload(cami, PNG))).url
    expect((await orders.POST(post('/x', { ...draft, referenceImageUrl: camis }, sofi), ctx)).status).toBe(400)
  })
})
