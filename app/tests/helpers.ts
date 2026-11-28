import { sql } from '@/db'
import { resetRateLimits } from '@/lib/http'

export async function resetDb() {
  await sql`truncate table users, settings, price_items, products, landing, email_templates, email_logs, campaigns cascade`
  resetRateLimits()
}
export function post(path: string, data: unknown, cookie?: string, method = 'POST') {
  return new Request('http://app.test' + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(data) })
}
export const get = (path: string, cookie?: string) => new Request('http://app.test' + path, { headers: cookie ? { cookie } : {} })
export const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0]
export const ctx = { params: Promise.resolve({}) }
