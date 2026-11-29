import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { db, sql, settings, users } from '@/db'
import { resetDb, post, get, ctx, cookieOf, signup, adminCookie } from './helpers'
import { normalizePhone } from '@/lib/phone'
import { POST as register } from '@/app/api/auth/register/route'
import { PATCH as patchMe, GET as getMe } from '@/app/api/auth/me/route'
import * as orders from '@/app/api/orders/route'
import * as adminSettings from '@/app/api/admin/settings/route'
import * as clients from '@/app/api/admin/clients/route'
import { GET as site } from '@/app/api/site/route'

beforeAll(async () => {
  const m = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  await migrate(drizzle(m), { migrationsFolder: './drizzle' })
  await m.end()
})
afterAll(() => sql.end())
beforeEach(async () => { await resetDb(); await db.insert(settings).values({ id: 1, adminEmail: 'ameli@x.com' }) })
const json = (r: Response) => r.json()
const base = { name: 'Sofi', email: 'sofi@x.com', password: 'abcdef12', acceptTerms: true }

describe('normalizePhone', () => {
  it.each([
    ['11 5555-1234', '5491155551234'], ['011 5555 1234', '5491155551234'], ['+54 9 11 5555-1234', '5491155551234'],
    ['+54 11 5555-1234', '5491155551234'], ['5491155551234', '5491155551234'], ['0054 9 11 5555 1234', '5491155551234'],
    ['+1 305 555 0123', '13055550123'],
  ])('%s → %s', (raw, out) => expect(normalizePhone(raw)).toBe(out))
  it.each(['', 'abc', '123', '5555', '11 5555'])('rechaza "%s"', (raw) => expect(normalizePhone(raw)).toBeNull())
})

describe('WhatsApp de la clienta', () => {
  it('el registro lo exige y lo guarda normalizado', async () => {
    expect((await register(post('/x', base), ctx)).status).toBe(400) // sin teléfono
    expect((await register(post('/x', { ...base, phone: '12' }), ctx)).status).toBe(400)
    const r = await register(post('/x', { ...base, phone: '011 5555-1234' }), ctx)
    expect(r.status).toBe(201)
    expect((await json(r)).user.phone).toBe('5491155551234')
  })
  it('la clienta puede actualizarlo y no aceptar basura', async () => {
    const cookie = await signup('Cami', 'cami@x.com')
    expect((await json(await patchMe(post('/x', { phone: '+54 9 351 555-9876' }, cookie, 'PATCH'), ctx))).user.phone).toBe('5493515559876')
    expect((await patchMe(post('/x', { phone: 'hola' }, cookie, 'PATCH'), ctx)).status).toBe(400)
    expect((await json(await getMe(get('/x', cookie), ctx))).user.phone).toBe('5493515559876')
  })
  it('el pedido y la lista de clientas muestran el WhatsApp para que Ameli le escriba', async () => {
    await sql`insert into price_items (key,name,price,is_base,sort) values ('base','Base',12000,true,0)`
    const admin = await adminCookie(); const sofi = await signup('Sofi', 'sofi@x.com')
    const o = (await json(await orders.POST(post('/x', { shape: 'coffin', color: '#f6b8d1', extras: [], sizes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0], method: 'Transferencia' }, sofi), ctx))).order
    expect(o.userPhone).toBe('5491155551234')
    expect((await json(await orders.GET(get('/x', admin), ctx))).orders[0].userPhone).toBe('5491155551234')
    expect((await json(await clients.GET(get('/x', admin), ctx))).clients[0].phone).toBe('5491155551234')
  })
})

describe('redes sociales y mensaje de "pedido listo"', () => {
  it('vienen con los valores de Lucid Touch, se publican y Ameli los edita', async () => {
    const admin = await adminCookie()
    const s = await json(await site(get('/x'), ctx))
    expect(s.studio.instagram).toBe('https://www.instagram.com/lucidtouch.presson')
    expect(s.studio.tiktok).toBe('https://www.tiktok.com/@lucidtouch.presson')
    const r = await json(await adminSettings.GET(get('/x', admin), ctx))
    expect(r.settings.waReadyMsg).toContain('{nombre}')
    const upd = await json(await adminSettings.PATCH(post('/x', { instagram: 'https://instagram.com/otro', waReadyMsg: 'Hola {nombre}, listo {pedido}' }, admin, 'PATCH'), ctx))
    expect(upd.settings).toMatchObject({ instagram: 'https://instagram.com/otro', waReadyMsg: 'Hola {nombre}, listo {pedido}' })
    expect((await adminSettings.PATCH(post('/x', { tiktok: 'javascript:alert(1)' }, admin, 'PATCH'), ctx)).status).toBe(400)
    expect((await adminSettings.PATCH(post('/x', { instagram: '' }, admin, 'PATCH'), ctx)).status).toBe(200) // se puede ocultar
  })
})
void users; void cookieOf
