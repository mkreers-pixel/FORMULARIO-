import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import { categories, faqs, priceItems, products } from '@/db'
import { crud } from './crud'
import { HttpError } from './http'

const name = (n: number) => z.string().trim().min(1).max(n)
const money = z.number().int().min(0).max(10_000_000)
// Solo http(s): z.url() también aceptaría javascript: u otros esquemas peligrosos
const url = z.url().max(2000).refine((u) => /^https?:\/\//i.test(u), 'Debe ser un link http(s)')

export const categoriesCrud = crud({
  table: categories,
  create: z.object({ name: name(40), active: z.boolean().optional() }),
  update: z.object({ name: name(40), active: z.boolean() }).partial(),
})
export const faqsCrud = crud({
  table: faqs,
  create: z.object({ question: name(200), answer: name(1500), active: z.boolean().optional() }),
  update: z.object({ question: name(200), answer: name(1500), active: z.boolean() }).partial(),
})
export const productsCrud = crud({
  table: products,
  create: z.object({ name: name(80), description: z.string().max(300).optional(), price: money, categoryId: z.uuid().nullable().optional(), emoji: z.string().max(8).optional(), imageUrl: url.nullable().optional(), promo: z.boolean().optional(), active: z.boolean().optional() }),
  update: z.object({ name: name(80), description: z.string().max(300), price: money, categoryId: z.uuid().nullable(), emoji: z.string().max(8), imageUrl: url.nullable(), promo: z.boolean(), active: z.boolean() }).partial(),
})
export const pricesCrud = crud({
  table: priceItems,
  create: z.object({ name: name(80), price: money, active: z.boolean().optional() }).transform((d) => ({ ...d, key: 'x' + randomBytes(4).toString('hex') })),
  update: z.object({ name: name(80), price: money, active: z.boolean() }).partial(),
  beforeDelete: (row) => { if (row.isBase) throw new HttpError(409, 'El precio base no se puede borrar, solo editar') },
})
