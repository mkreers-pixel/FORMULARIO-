import { eq } from 'drizzle-orm'
import { db, sql, users, settings, priceItems, faqs, categories, products } from '../src/db'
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

// Preguntas frecuentes de ejemplo (la administradora las edita desde el panel)
const [hasFaq] = await db.select({ id: faqs.id }).from(faqs).limit(1)
if (!hasFaq) await db.insert(faqs).values([
  ['¿Cómo sé mi talle?', 'Mirá la guía de talles en la sección de pedido: medí el ancho de cada uña en milímetros y compará con la tabla.'],
  ['¿Cuánto tardan?', 'Entre 5 y 10 días, según el diseño y la cantidad de pedidos.'],
  ['¿Cómo pago?', 'Por transferencia antes de hacer las uñas, o en efectivo en entregas presenciales.'],
  ['¿Cuánto duran y se pueden reutilizar?', 'Con adhesivo en gel duran hasta 2 semanas; con pegamento en tiras, unos días. Si las sacás con cuidado, se pueden volver a usar.'],
  ['¿Hacen envíos?', 'Sí, enviamos o coordinamos entrega presencial. Lo vemos por WhatsApp.'],
].map(([question, answer], sort) => ({ question, answer, sort })))

// Datos de demostración (categorías y productos): npm run db:seed -- --demo
if (process.argv.includes('--demo')) {
  const [has] = await db.select({ id: categories.id }).from(categories).limit(1)
  if (!has) {
    const cats = await db.insert(categories).values([{ name: 'Kawaii', sort: 0 }, { name: 'Clásicas', sort: 1 }, { name: 'Cromo y glam', sort: 2 }]).returning()
    await db.insert(products).values([
      { name: 'Set Cherry Bow', description: 'Almendra rosa con moños 3D', price: 21000, emoji: '🎀', promo: true, categoryId: cats[0].id, sort: 0 },
      { name: 'Jelly Mint', description: 'Jelly menta translúcido', price: 14000, emoji: '🍃', categoryId: cats[0].id, sort: 1 },
      { name: 'French Cloud', description: 'French suave con piedritas', price: 15000, emoji: '☁️', categoryId: cats[1].id, sort: 2 },
      { name: 'Chrome Angel', description: 'Coffin cromo y alitas', price: 19500, emoji: '🪽', categoryId: cats[2].id, sort: 3 },
    ])
  }
}

console.log(exists ? 'Admin ya existía' : `Admin creado: ${email}`)
await sql.end()
