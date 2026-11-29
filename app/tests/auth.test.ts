import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { desc, eq } from 'drizzle-orm'
import { db, sql, emailLogs, settings, users } from '@/db'
import { resetDb, post, get, cookieOf, ctx } from './helpers'
import { POST as register } from '@/app/api/auth/register/route'
import { POST as login } from '@/app/api/auth/login/route'
import { GET as me, PATCH as patchMe } from '@/app/api/auth/me/route'
import { POST as forgot } from '@/app/api/auth/forgot/route'
import { POST as reset } from '@/app/api/auth/reset/route'
import { POST as changePassword } from '@/app/api/auth/password/route'
import { POST as logout } from '@/app/api/auth/logout/route'

const ok = { name: 'Sofi', email: 'Sofi@Demo.com', password: 'abcdef12', acceptTerms: true, phone: '1155551234', newsletter: true }
const mails = () => db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt))

beforeAll(async () => {
  const m = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  await migrate(drizzle(m), { migrationsFolder: './drizzle' })
  await m.end()
})
beforeEach(resetDb)
afterAll(() => sql.end())

describe('registro', () => {
  it('crea la cuenta, inicia sesión y manda bienvenida', async () => {
    const r = await register(post('/api/auth/register', ok), ctx)
    expect(r.status).toBe(201)
    const cookie = cookieOf(r)
    const who = await (await me(get('/api/auth/me', cookie), ctx)).json()
    expect(who.user).toMatchObject({ email: 'sofi@demo.com', role: 'client', newsletterOptIn: true })
    expect(who.user.passwordHash).toBeUndefined()
    expect((await mails()).map((m) => m.toEmail)).toContain('sofi@demo.com')
  })
  it('avisa a la admin cuando se registra una clienta', async () => {
    await db.insert(settings).values({ id: 1, adminEmail: 'ameli@x.com' })
    await register(post('/api/auth/register', ok), ctx)
    const l = await mails()
    expect(l.find((m) => m.toEmail == 'ameli@x.com')?.subject).toContain('Nueva clienta registrada')
  })
  it('no avisa si la admin desactivó el aviso', async () => {
    await db.insert(settings).values({ id: 1, adminEmail: 'ameli@x.com', notifyRegister: false })
    await register(post('/api/auth/register', ok), ctx)
    expect((await mails()).some((m) => m.toEmail == 'ameli@x.com')).toBe(false)
  })
  it('rechaza email repetido, clave corta y términos sin aceptar', async () => {
    await register(post('/api/auth/register', ok), ctx)
    expect((await register(post('/api/auth/register', ok), ctx)).status).toBe(409)
    expect((await register(post('/api/auth/register', { ...ok, email: 'b@b.com', password: '123' }), ctx)).status).toBe(400)
    expect((await register(post('/api/auth/register', { ...ok, email: 'c@c.com', acceptTerms: false }), ctx)).status).toBe(400)
  })
  it('guarda la contraseña cifrada', async () => {
    await register(post('/api/auth/register', ok), ctx)
    const [u] = await db.select().from(users)
    expect(u.passwordHash).not.toContain('abcdef12')
  })
})

describe('login y sesión', () => {
  beforeEach(async () => { await register(post('/api/auth/register', ok), ctx) })
  it('ingresa con credenciales correctas', async () => {
    const r = await login(post('/api/auth/login', { email: 'sofi@demo.com', password: 'abcdef12' }), ctx)
    expect(r.status).toBe(200)
    expect(r.headers.get('set-cookie')).toMatch(/HttpOnly/)
  })
  it('rechaza contraseña o email incorrectos con el mismo mensaje', async () => {
    const a = await login(post('/api/auth/login', { email: 'sofi@demo.com', password: 'mala' }), ctx)
    const b = await login(post('/api/auth/login', { email: 'nadie@demo.com', password: 'mala' }), ctx)
    expect([a.status, b.status]).toEqual([401, 401])
    expect((await a.json()).error).toBe((await b.json()).error)
  })
  it('bloquea tras demasiados intentos', async () => {
    let last = 0
    for (let i = 0; i < 10; i++) last = (await login(post('/api/auth/login', { email: 'sofi@demo.com', password: 'mala' }), ctx)).status
    expect(last).toBe(429)
  })
  it('/me exige sesión y rechaza cookies falsas', async () => {
    expect((await me(get('/api/auth/me'), ctx)).status).toBe(401)
    expect((await me(get('/api/auth/me', 'lt_session=falsa'), ctx)).status).toBe(401)
  })
  it('logout borra la cookie', async () => {
    const r = await logout()
    expect(r.headers.get('set-cookie')).toMatch(/Max-Age=0/)
  })
  it('actualiza apariencia y novedades', async () => {
    const cookie = cookieOf(await login(post('/api/auth/login', { email: 'sofi@demo.com', password: 'abcdef12' }), ctx))
    const r = await patchMe(post('/api/auth/me', { newsletterOptIn: false, appearance: { theme: 'lila', c1: '#33aa66' } }, cookie, 'PATCH'), ctx)
    expect((await r.json()).user).toMatchObject({ newsletterOptIn: false, appearance: { theme: 'lila', c1: '#33aa66' } })
    expect((await patchMe(post('/api/auth/me', { appearance: { c1: 'rojo' } }, cookie, 'PATCH'), ctx)).status).toBe(400)
  })
})

describe('contraseña', () => {
  beforeEach(async () => { await register(post('/api/auth/register', ok), ctx) })
  const tokenFromMail = async () => (await mails()).find((m) => m.link?.includes('token='))!.link!.split('token=')[1]

  it('restablece con el link del email y el link sirve una sola vez', async () => {
    expect((await forgot(post('/api/auth/forgot', { email: 'sofi@demo.com' }), ctx)).status).toBe(200)
    const token = await tokenFromMail()
    expect((await reset(post('/api/auth/reset', { token, password: 'nueva-clave-9' }), ctx)).status).toBe(200)
    expect((await login(post('/api/auth/login', { email: 'sofi@demo.com', password: 'nueva-clave-9' }), ctx)).status).toBe(200)
    expect((await login(post('/api/auth/login', { email: 'sofi@demo.com', password: 'abcdef12' }), ctx)).status).toBe(401)
    expect((await reset(post('/api/auth/reset', { token, password: 'otra-clave-99' }), ctx)).status).toBe(400)
    expect((await mails()).some((m) => m.subject.includes('contraseña fue cambiada'))).toBe(true)
  })
  it('responde igual si el email no existe y no manda nada', async () => {
    const before = (await mails()).length
    const r = await forgot(post('/api/auth/forgot', { email: 'fantasma@x.com' }), ctx)
    expect([r.status, await r.json()]).toEqual([200, { ok: true }])
    expect((await mails()).length).toBe(before)
  })
  it('rechaza tokens inventados o vencidos', async () => {
    expect((await reset(post('/api/auth/reset', { token: 'x'.repeat(64), password: 'nueva-clave-9' }), ctx)).status).toBe(400)
    await forgot(post('/api/auth/forgot', { email: 'sofi@demo.com' }), ctx)
    const token = await tokenFromMail()
    await sql`update password_resets set expires_at = now() - interval '1 minute'`
    expect((await reset(post('/api/auth/reset', { token, password: 'nueva-clave-9' }), ctx)).status).toBe(400)
  })
  it('cambia la contraseña logueada exigiendo la actual', async () => {
    const cookie = cookieOf(await login(post('/api/auth/login', { email: 'sofi@demo.com', password: 'abcdef12' }), ctx))
    expect((await changePassword(post('/api/auth/password', { current: 'mala', password: 'nueva-clave-9' }, cookie), ctx)).status).toBe(400)
    expect((await changePassword(post('/api/auth/password', { current: 'abcdef12', password: 'nueva-clave-9' }, cookie), ctx)).status).toBe(200)
    expect((await changePassword(post('/api/auth/password', { current: 'abcdef12', password: 'nueva-clave-9' }), ctx)).status).toBe(401)
  })
})
void eq
