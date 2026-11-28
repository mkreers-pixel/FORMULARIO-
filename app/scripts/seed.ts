import { eq } from 'drizzle-orm'
import { db, sql, users, settings, priceItems } from '../src/db'
import { hashPassword } from '../src/lib/auth'

const email = process.env.ADMIN_EMAIL?.toLowerCase()
const password = process.env.ADMIN_PASSWORD
if (!email || !password || password.length < 8) throw new Error('Definí ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 8 caracteres)')

const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email))
if (!exists) await db.insert(users).values({ name: 'Admin', email, passwordHash: await hashPassword(password), role: 'admin' })
await db.insert(settings).values({ id: 1, adminEmail: email }).onConflictDoNothing()

// Precios de ejemplo (ARS): la administradora los cambia desde el panel
const prices = [
  ['base', 'Base lisa (set 10 uñas)', 12000, true], ['french', 'French / degradé', 3000], ['chrome', 'Efecto cromo / ojo de gato', 3500],
  ['art', 'Nail art dibujado a mano', 4000], ['stones', 'Piedritas pequeñas', 2000], ['chains', 'Cadenas', 3500],
  ['big', 'Apliques grandes 3D (moños, charms)', 5000], ['custom', 'Diseño personalizado', 6000],
] as const
for (const [i, [key, name, price, isBase]] of prices.entries())
  await db.insert(priceItems).values({ key, name, price, isBase: !!isBase, sort: i }).onConflictDoNothing()

console.log(exists ? 'Admin ya existía' : `Admin creado: ${email}`)
await sql.end()
