import { sql } from '@/db'
import { resetRateLimits } from '@/lib/http'

export async function resetDb() {
  await sql`truncate table users, settings, price_items, products, categories, faqs, site_content, orders, boards, support_tickets, email_templates, email_logs, campaigns restart identity cascade`
  resetRateLimits()
}
export function post(path: string, data: unknown, cookie?: string, method = 'POST') {
  return new Request('http://app.test' + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(data) })
}
export const get = (path: string, cookie?: string) => new Request('http://app.test' + path, { headers: cookie ? { cookie } : {} })
export const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0]
export const ctx = { params: Promise.resolve({}) }

import { db, users } from '@/db'
import { hashPassword } from '@/lib/auth'
import { POST as registerRoute } from '@/app/api/auth/register/route'
import { POST as loginRoute } from '@/app/api/auth/login/route'

export async function signup(name: string, email: string) {
  const r = await registerRoute(post('/api/auth/register', { name, email, password: 'abcdef12', acceptTerms: true, phone: '1155551234', newsletter: true }), ctx)
  return cookieOf(r)
}
export async function adminCookie() {
  await db.insert(users).values({ name: 'Ameli', email: 'ameli@x.com', passwordHash: await hashPassword('admin-pass-1'), role: 'admin' })
  return cookieOf(await loginRoute(post('/api/auth/login', { email: 'ameli@x.com', password: 'admin-pass-1' }), ctx))
}
export const idCtx = (id: string) => ({ params: Promise.resolve({ id }) })
