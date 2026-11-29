import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { desc } from 'drizzle-orm'
import { db, sql, emailLogs, settings } from '@/db'
import { resetDb, post, get, ctx, idCtx, signup, adminCookie } from './helpers'
import * as orders from '@/app/api/orders/route'
import * as order from '@/app/api/orders/[id]/route'

beforeAll(async () => {
  const m = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  await migrate(drizzle(m), { migrationsFolder: './drizzle' })
  await m.end()
})
afterAll(() => sql.end())

const json = (r: Response) => r.json()
const mails = () => db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt))
const draft = { shape: 'almendra', color: '#f6b8d1', extras: ['french', 'stones'], sizes: [4, 3, 4, 5, 6, 6, 5, 4, 3, 4], method: 'Transferencia', note: 'sin brillos' }
let admin: string, sofi: string, cami: string

beforeEach(async () => {
  await resetDb()
  await sql`insert into price_items (key,name,price,is_base,sort) values ('base','Base lisa',12000,true,0),('french','French',3000,false,1),('stones','Piedritas',2000,false,2),('big','Apliques 3D',5000,false,3)`
  await db.insert(settings).values({ id: 1, adminEmail: 'ameli@x.com' })
  admin = await adminCookie(); sofi = await signup('Sofi', 'sofi@x.com'); cami = await signup('Cami', 'cami@x.com')
})

describe('crear pedido', () => {
  it('calcula el total en el servidor y avisa a la clienta y a la admin con link', async () => {
    const r = await orders.POST(post('/api/orders', { ...draft, total: 1 }, sofi), ctx) // el "total" del cliente se ignora
    expect(r.status).toBe(201)
    const o = (await json(r)).order
    expect(o).toMatchObject({ code: 'LT-0001', total: 17000, paid: 0, status: 'Nuevo', userName: 'Sofi', balance: 17000 })
    expect(o.lines.map((l: { name: string }) => l.name)).toEqual(['Base lisa', 'French', 'Piedritas'])
    expect(o.events.map((e: { status: string }) => e.status)).toEqual(['Nuevo'])
    const l = await mails()
    expect(l.find((m) => m.toEmail === 'sofi@x.com' && m.subject.includes('LT-0001'))?.link).toBe('http://app.test') // el email a la clienta lleva el botón
    const adminMail = l.find((m) => m.toEmail === 'ameli@x.com' && m.subject.includes('Nuevo pedido'))
    expect(adminMail?.link).toBe('http://app.test/pedido/LT-0001')
  })
  it('rechaza extras inexistentes, talles fuera de rango y pedidos sin sesión', async () => {
    expect((await orders.POST(post('/x', { ...draft, extras: ['inventado'] }, sofi), ctx)).status).toBe(400)
    expect((await orders.POST(post('/x', { ...draft, extras: ['base'] }, sofi), ctx)).status).toBe(400)
    expect((await orders.POST(post('/x', { ...draft, sizes: [1, 2, 3] }, sofi), ctx)).status).toBe(400)
    expect((await orders.POST(post('/x', { ...draft, sizes: [4, 3, 4, 5, 6, 6, 5, 4, 3, 12] }, sofi), ctx)).status).toBe(400)
    expect((await orders.POST(post('/x', draft), ctx)).status).toBe(401)
  })
  it('pedir un producto del catálogo usa su precio', async () => {
    const [p] = await sql`insert into products (name,price) values ('Cherry Bow',21000) returning id`
    const o = (await json(await orders.POST(post('/x', { ...draft, extras: ['big'], productId: p.id }, sofi), ctx))).order
    expect(o.total).toBe(26000)
    expect(o.productName).toBe('Cherry Bow')
  })
})

describe('ver pedidos', () => {
  it('cada clienta ve solo los suyos y la admin ve todos', async () => {
    const a = (await json(await orders.POST(post('/x', draft, sofi), ctx))).order
    await orders.POST(post('/x', draft, cami), ctx)
    expect((await json(await orders.GET(get('/api/orders', sofi), ctx))).orders).toHaveLength(1)
    expect((await json(await orders.GET(get('/api/orders', admin), ctx))).orders).toHaveLength(2)
    expect((await order.GET(get('/x', cami), idCtx(a.code))).status).toBe(404)
    expect((await order.GET(get('/x', sofi), idCtx(a.code))).status).toBe(200)
    expect((await order.GET(get('/x', admin), idCtx(a.id))).status).toBe(200)
    expect((await order.GET(get('/x', admin), idCtx('LT-9999'))).status).toBe(404)
  })
})

describe('estados y pagos (admin)', () => {
  let o: { id: string; code: string }
  beforeEach(async () => { o = (await json(await orders.POST(post('/x', draft, sofi), ctx))).order })
  const patch = (data: unknown, who = admin) => order.PATCH(post('/x', data, who, 'PATCH'), idCtx(o.code))

  it('cambiar el estado guarda el historial y avisa a la clienta', async () => {
    const r = (await json(await patch({ status: 'En producción' }))).order
    expect(r.status).toBe('En producción')
    expect(r.events.map((e: { status: string }) => e.status)).toEqual(['Nuevo', 'En producción'])
    expect((await mails()).find((m) => m.toEmail === 'sofi@x.com' && m.subject.includes('En producción'))).toBeTruthy()
  })
  it('"Pago completo recibido" deja todo abonado', async () => {
    const r = (await json(await patch({ status: 'Pago completo recibido' }))).order
    expect(r).toMatchObject({ paid: 17000, balance: 0 })
  })
  it('un pago parcial avisa el pago; cubrir el total pasa solo a "Pago completo recibido"', async () => {
    const half = (await json(await patch({ paid: 8500 }))).order
    expect(half).toMatchObject({ paid: 8500, balance: 8500, status: 'Nuevo' })
    expect((await mails()).find((m) => m.toEmail === 'sofi@x.com' && m.subject.includes('Pago registrado'))).toBeTruthy()
    const full = (await json(await patch({ paid: 99999 }))).order // se limita al total
    expect(full).toMatchObject({ paid: 17000, status: 'Pago completo recibido' })
  })
  it('no avisa a la clienta si la admin desactivó ese aviso', async () => {
    await sql`update settings set notify_client = false`
    const before = (await mails()).length
    await patch({ status: 'Listo' })
    expect((await mails()).length).toBe(before)
  })
  it('estado inválido o clienta intentando cambiar estado/pagos', async () => {
    expect((await patch({ status: 'Volando' })).status).toBe(400)
    expect((await patch({ status: 'Listo' }, sofi)).status).toBe(403)
    expect((await patch({ paid: 17000 }, sofi)).status).toBe(403)
    expect((await patch({ status: 'Listo' }, cami)).status).toBe(404)
  })
  it('la clienta puede cancelar solo si el pedido sigue "Nuevo"', async () => {
    const o2 = (await json(await orders.POST(post('/x', draft, sofi), ctx))).order
    expect((await order.PATCH(post('/x', { status: 'Cancelado' }, sofi, 'PATCH'), idCtx(o2.code))).status).toBe(200)
    await patch({ status: 'En producción' })
    expect((await patch({ status: 'Cancelado' }, sofi)).status).toBe(409)
  })
  it('filtra la lista por estado', async () => {
    await patch({ status: 'Listo' })
    await orders.POST(post('/x', draft, sofi), ctx)
    const r = await json(await orders.GET(get('/api/orders?status=Listo', admin), ctx))
    expect(r.orders.map((x: { status: string }) => x.status)).toEqual(['Listo'])
  })
})
