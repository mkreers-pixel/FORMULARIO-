import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { db, sql, settings } from '@/db'
import { resetDb, post, get, ctx, idCtx, signup, adminCookie } from './helpers'
import { GET as metrics } from '@/app/api/admin/metrics/route'
import * as supportAdmin from '@/app/api/admin/support/route'
import * as ticket from '@/app/api/admin/support/[id]/route'
import { GET as emailLog } from '@/app/api/admin/emails/route'
import * as support from '@/app/api/support/route'
import * as orders from '@/app/api/orders/route'
import * as order from '@/app/api/orders/[id]/route'
import * as boards from '@/app/api/boards/route'
import * as cards from '@/app/api/boards/[id]/cards/route'

const json = (r: Response) => r.json()
let admin: string, sofi: string, cami: string
const draft = (o = {}) => ({ shape: 'almendra', color: '#f6b8d1', extras: ['french'], sizes: [4, 3, 4, 5, 6, 6, 5, 4, 3, 4], method: 'Transferencia', ...o })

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

describe('métricas', () => {
  it('cuenta pedidos, facturación, estilos y colores de inspo; excluye cancelados', async () => {
    const a = (await json(await orders.POST(post('/x', draft({ extras: ['french', 'stones'] }), sofi), ctx))).order
    await orders.POST(post('/x', draft({ shape: 'coffin', extras: [] }), cami), ctx)
    const c = (await json(await orders.POST(post('/x', draft({ extras: ['french'] }), cami), ctx))).order
    await order.PATCH(post('/x', { paid: 17000 }, admin, 'PATCH'), idCtx(a.code))
    await order.PATCH(post('/x', { status: 'Cancelado' }, admin, 'PATCH'), idCtx(c.code))
    const b = (await json(await boards.POST(post('/x', { name: 'Rosa' }, sofi), ctx))).board
    await cards.POST(post('/x', { type: 'color', text: '#F6B8D1' }, sofi), idCtx(b.id))
    await cards.POST(post('/x', { type: 'color', text: '#f6b8d1' }, cami), idCtx((await json(await boards.POST(post('/x', { name: 'Otro' }, cami), ctx))).board.id))
    const m = await json(await metrics(get('/x', admin), ctx))
    expect(m.totals).toMatchObject({ orders: 3, activeOrders: 2, clients: 2, revenue: 29000, collected: 17000, pending: 12000, avgTicket: 14500 })
    expect(m.byShape).toEqual({ almendra: 1, coffin: 1 })
    expect(m.byExtra).toEqual({ French: 1, Piedritas: 1 })
    expect(m.byStyle).toEqual({ 'French + Piedritas': 1, Liso: 1 })
    expect(m.byStatus).toMatchObject({ Cancelado: 1 })
    expect(m.byMonth).toHaveLength(6)
    expect(m.byMonth.at(-1)).toMatchObject({ orders: 2, revenue: 29000 })
    expect(m.inspo).toEqual({ boards: 2, topColors: [{ color: '#f6b8d1', n: 2 }] })
    expect((await metrics(get('/x', sofi), ctx)).status).toBe(403)
  })
})

describe('consultas y registro de emails (admin)', () => {
  it('lista consultas, las marca resueltas y muestra los emails enviados', async () => {
    await support.POST(post('/x', { message: '¿Hacen envíos?' }, sofi), ctx)
    const t = (await json(await supportAdmin.GET(get('/x', admin), ctx))).tickets
    expect(t).toMatchObject([{ message: '¿Hacen envíos?', name: 'Sofi', email: 'sofi@x.com', resolved: false }])
    expect((await json(await ticket.PATCH(post('/x', { resolved: true }, admin, 'PATCH'), idCtx(t[0].id)))).ticket.resolved).toBe(true)
    expect((await ticket.PATCH(post('/x', { resolved: true }, admin, 'PATCH'), idCtx('00000000-0000-4000-8000-000000000000'))).status).toBe(404)
    expect((await supportAdmin.GET(get('/x', sofi), ctx)).status).toBe(403)
    const log = (await json(await emailLog(get('/x', admin), ctx))).emails
    expect(log.length).toBeGreaterThan(0)
    expect((await emailLog(get('/x', cami), ctx)).status).toBe(403)
  })
})
