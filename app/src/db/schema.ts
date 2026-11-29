import { pgTable, text, integer, boolean, timestamp, jsonb, uuid, customType } from 'drizzle-orm/pg-core'

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })

const id = () => uuid('id').primaryKey().defaultRandom()
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

export type Appearance = { theme?: string; font?: string; c1?: string; c2?: string; cbg?: string }
export const ORDER_STATUSES = ['Nuevo', 'Seña recibida', 'Pago completo recibido', 'En producción', 'Listo', 'Entregado', 'Cancelado'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const users = pgTable('users', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  phone: text('phone'), // WhatsApp de la clienta, solo dígitos con código de país (ej: 5491155551234)
  role: text('role').$type<'client' | 'admin'>().notNull().default('client'),
  newsletterOptIn: boolean('newsletter_opt_in').notNull().default(false),
  appearance: jsonb('appearance').$type<Appearance>().notNull().default({}),
  createdAt: createdAt(),
})

export const passwordResets = pgTable('password_resets', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: createdAt(),
})

// Una sola fila (id = 1) con los ajustes del estudio
export const settings = pgTable('settings', {
  id: integer('id').primaryKey().default(1),
  studio: text('studio').notNull().default('Lucid Touch'),
  adminEmail: text('admin_email').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  alias: text('alias').notNull().default(''),
  senaPct: integer('sena_pct').notNull().default(50),
  plazoDias: integer('plazo_dias').notNull().default(15),
  notifyRegister: boolean('notify_register').notNull().default(true),
  notifyOrder: boolean('notify_order').notNull().default(true),
  notifySupport: boolean('notify_support').notNull().default(true),
  notifyClient: boolean('notify_client').notNull().default(true),
  aiDailyLimit: integer('ai_daily_limit').notNull().default(5), // diseños con IA por clienta por día
  instagram: text('instagram').notNull().default('https://www.instagram.com/lucidtouch.presson'),
  tiktok: text('tiktok').notNull().default('https://www.tiktok.com/@lucidtouch.presson'),
  // Mensaje de WhatsApp para avisarle a la clienta que su pedido está listo. Variables: {nombre} {pedido} {saldo} {total} {alias} {entrega}
  waReadyMsg: text('wa_ready_msg').notNull().default('Hola {nombre}! 💅 Tu pedido {pedido} ya está listo ✨\n\nPara coordinar:\n• Saldo a abonar: {saldo}\n• Transferencia al alias: {alias}\n• Entrega: {entrega}\n\n¿Te lo mando o lo retirás? Avisame cómo te queda mejor 🎀'),
})

// Lista de precios: el ítem base (set liso) + extras
export const priceItems = pgTable('price_items', {
  id: id(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  price: integer('price').notNull(),
  isBase: boolean('is_base').notNull().default(false),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
})

export const categories = pgTable('categories', {
  id: id(),
  name: text('name').notNull(),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
})

export const products = pgTable('products', {
  id: id(),
  name: text('name').notNull(),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
  description: text('description').notNull().default(''),
  price: integer('price').notNull(),
  emoji: text('emoji').notNull().default('💅'),
  imageUrl: text('image_url'),
  promo: boolean('promo').notNull().default(false),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
})

// Contenido editable del sitio: 'landing' (textos, banner, orden de secciones) y 'sizeGuide' (tabla de talles)
export const siteContent = pgTable('site_content', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const faqs = pgTable('faqs', {
  id: id(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
})

export const orders = pgTable('orders', {
  id: id(),
  number: integer('number').notNull().unique().generatedAlwaysAsIdentity(), // LT-0001
  userId: uuid('user_id').notNull().references(() => users.id),
  shape: text('shape').notNull(),
  color: text('color').notNull(),
  extras: jsonb('extras').$type<string[]>().notNull().default([]),
  sizes: jsonb('sizes').$type<number[]>().notNull().default([]),
  method: text('method').notNull(),
  note: text('note').notNull().default(''),
  dueDate: text('due_date'),
  status: text('status').$type<OrderStatus>().notNull().default('Nuevo'),
  total: integer('total').notNull(),
  paid: integer('paid').notNull().default(0),
  productName: text('product_name'),
  referenceImageUrl: text('reference_image_url'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const orderLines = pgTable('order_lines', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  price: integer('price').notNull(),
})

export const orderEvents = pgTable('order_events', {
  id: id(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  status: text('status').notNull(),
  createdAt: createdAt(),
})

export const boards = pgTable('boards', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: createdAt(),
})

export const boardCards = pgTable('board_cards', {
  id: id(),
  boardId: uuid('board_id').notNull().references(() => boards.id, { onDelete: 'cascade' }),
  type: text('type').$type<'img' | 'link' | 'note' | 'color' | 'gen'>().notNull(),
  text: text('text'),
  imageUrl: text('image_url'),
  data: jsonb('data').$type<Record<string, unknown>>(),
  x: integer('x').notNull().default(0),
  y: integer('y').notNull().default(0),
  createdAt: createdAt(),
})

export const campaigns = pgTable('campaigns', {
  id: id(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  link: text('link'),
  recipientCount: integer('recipient_count').notNull().default(0),
  createdAt: createdAt(),
})

export const emailTemplates = pgTable('email_templates', {
  key: text('key').primaryKey(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const emailLogs = pgTable('email_logs', {
  id: id(),
  toEmail: text('to_email').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  link: text('link'),
  campaignId: uuid('campaign_id').references(() => campaigns.id, { onDelete: 'set null' }),
  status: text('status').$type<'sent' | 'logged' | 'failed'>().notNull(),
  error: text('error'),
  createdAt: createdAt(),
})

export const supportTickets = pgTable('support_tickets', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  message: text('message').notNull(),
  resolved: boolean('resolved').notNull().default(false),
  createdAt: createdAt(),
})

// Imágenes subidas (se guardan en la base para no depender de otro servicio; se sirven en /api/uploads/:id)
export const uploads = pgTable('uploads', {
  id: id(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  contentType: text('content_type').notNull(),
  size: integer('size').notNull(),
  data: bytea('data').notNull(),
  createdAt: createdAt(),
})

// Registro de usos de la IA para limitar el gasto por clienta
export const aiUsage = pgTable('ai_usage', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<'design' | 'analyze'>().notNull(),
  createdAt: createdAt(),
})
