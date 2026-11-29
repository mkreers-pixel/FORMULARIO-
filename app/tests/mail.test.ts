import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from 'vitest'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { desc } from 'drizzle-orm'
import { db, sql, emailLogs } from '@/db'
import { resetDb } from './helpers'

const sendMailMock = vi.fn()
const createTransport = vi.fn(() => ({ sendMail: sendMailMock }))
vi.mock('nodemailer', () => ({ default: { createTransport: (...a: unknown[]) => (createTransport as (...x: unknown[]) => unknown)(...a) } }))
import { sendMail, resetMailTransport } from '@/lib/mail'

const last = async () => (await db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)))[0]
beforeAll(async () => {
  const m = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} })
  await migrate(drizzle(m), { migrationsFolder: './drizzle' })
  await m.end()
})
afterAll(() => sql.end())
beforeEach(async () => { await resetDb(); sendMailMock.mockReset(); createTransport.mockClear(); resetMailTransport() })
afterEach(() => { for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'RESEND_API_KEY']) delete process.env[k]; vi.unstubAllGlobals() })

describe('envío de emails', () => {
  it('por SMTP (Gmail): usa la cuenta como remitente, manda la baja y registra "sent"', async () => {
    Object.assign(process.env, { SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: 'ameli@gmail.com', SMTP_PASS: 'abcd efgh ijkl mnop' })
    sendMailMock.mockResolvedValue({})
    const st = await sendMail({ to: 'sofi@x.com', subject: 'Hola', body: 'Texto', link: 'http://app.test/', footer: { label: 'Baja', url: 'http://app.test/api/unsubscribe?token=t' } })
    expect(st).toBe('sent')
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: 'ameli@gmail.com', pass: 'abcd efgh ijkl mnop' }, connectionTimeout: 10000 }))
    const arg = sendMailMock.mock.calls[0][0]
    expect(arg).toMatchObject({ from: 'Lucid Touch <ameli@gmail.com>', to: 'sofi@x.com', subject: 'Hola' })
    expect(arg.headers['List-Unsubscribe']).toBe('<http://app.test/api/unsubscribe?token=t>')
    expect(arg.text).toContain('Baja: http://app.test/api/unsubscribe?token=t')
    expect((await last()).status).toBe('sent')
  })
  it('si el SMTP falla, no lanza y registra "failed" con el motivo', async () => {
    Object.assign(process.env, { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'a@gmail.com', SMTP_PASS: 'x' })
    sendMailMock.mockRejectedValue(new Error('Invalid login'))
    expect(await sendMail({ to: 'sofi@x.com', subject: 'S', body: 'B' })).toBe('failed')
    expect((await last()).error).toContain('Invalid login')
  })
  it('sin SMTP ni Resend solo registra; con Resend usa su API', async () => {
    expect(await sendMail({ to: 'a@x.com', subject: 'S', body: 'B' })).toBe('logged')
    expect(createTransport).not.toHaveBeenCalled()
    process.env.RESEND_API_KEY = 'rk'
    const f = vi.fn(async () => new Response('{}', { status: 200 })); vi.stubGlobal('fetch', f)
    expect(await sendMail({ to: 'a@x.com', subject: 'S', body: 'B' })).toBe('sent')
    expect(String((f.mock.calls[0] as unknown as [string])[0])).toContain('api.resend.com')
  })
  it('el SMTP tiene prioridad sobre Resend', async () => {
    Object.assign(process.env, { SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'a@gmail.com', SMTP_PASS: 'x', RESEND_API_KEY: 'rk' })
    sendMailMock.mockResolvedValue({})
    const f = vi.fn(); vi.stubGlobal('fetch', f)
    await sendMail({ to: 'a@x.com', subject: 'S', body: 'B' })
    expect(sendMailMock).toHaveBeenCalled()
    expect(f).not.toHaveBeenCalled()
  })
})
