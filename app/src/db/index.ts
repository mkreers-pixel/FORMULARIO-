import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from './schema'
import { env } from '@/lib/env'

const g = globalThis as unknown as { __sql?: ReturnType<typeof postgres> }
// prepare:false para funcionar con los pooler de Supabase/Neon
export const sql = (g.__sql ??= postgres(env.databaseUrl, { max: 5, prepare: false, connect_timeout: 10, idle_timeout: 20, onnotice: () => {} }))
export const db = drizzle(sql, { schema })
export * from './schema'
