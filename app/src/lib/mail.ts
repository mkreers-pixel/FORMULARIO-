import nodemailer, { type Transporter } from 'nodemailer'
import { eq } from 'drizzle-orm'
import { db, settings, emailTemplates, emailLogs } from '@/db'
import { env } from './env'

export const DEFAULT_TEMPLATES: Record<string, { name: string; subject: string; body: string }> = {
  welcome: { name: 'Bienvenida al registrarse', subject: '¡Bienvenida a {estudio}! 💅', body: 'Hola {nombre}, tu cuenta está lista. Ya podés armar tu primer pedido.' },
  order: { name: 'Pedido recibido', subject: 'Recibimos tu pedido {pedido}', body: 'Hola {nombre}! Total estimado {total}. Pago: {pago}. Te escribimos por WhatsApp para coordinar.' },
  status: { name: 'Cambio de estado del pedido', subject: 'Tu pedido {pedido}: {estado}', body: 'Hola {nombre}, tu pedido {pedido} está ahora "{estado}".' },
  paid: { name: 'Pago registrado', subject: 'Pago registrado en {pedido}', body: 'Hola {nombre}, abonado {abonado} de {total}. Saldo: {saldo}.' },
  reset: { name: 'Restablecer contraseña', subject: 'Restablecé tu contraseña', body: 'Hola {nombre}, tocá el botón para crear una nueva contraseña (válido 1 hora). Si no fuiste vos, ignorá este email.' },
  passwordChanged: { name: 'Contraseña cambiada', subject: 'Tu contraseña fue cambiada', body: 'Hola {nombre}, si no fuiste vos, escribinos enseguida.' },
  support: { name: 'Consulta recibida', subject: 'Recibimos tu consulta', body: 'Hola {nombre}, te respondemos a la brevedad por email o WhatsApp.' },
}

export const TEMPLATE_VARS = ['nombre', 'pedido', 'estado', 'total', 'abonado', 'saldo', 'pago', 'estudio']
export const fill = (t: string, vars: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m)
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

export async function getSettings() {
  await db.insert(settings).values({ id: 1 }).onConflictDoNothing()
  const [s] = await db.select().from(settings).where(eq(settings.id, 1))
  return s
}

export async function getTemplate(key: string) {
  const base = DEFAULT_TEMPLATES[key]
  if (!base) throw new Error(`Plantilla desconocida: ${key}`)
  const [row] = await db.select().from(emailTemplates).where(eq(emailTemplates.key, key))
  return { subject: row?.subject ?? base.subject, body: row?.body ?? base.body }
}

type MailInput = { to: string; subject: string; body: string; link?: string; linkLabel?: string; imageUrl?: string; campaignId?: string; footer?: { label: string; url: string } }
const abs = (u: string) => (u.startsWith('/') ? env.appUrl + u : u)

function html(m: MailInput, studio: string) {
  const img = m.imageUrl ? `<img src="${esc(abs(m.imageUrl))}" alt="" style="width:100%;border-radius:12px;margin:12px 0">` : ''
  const btn = m.link ? `<p><a href="${esc(m.link)}" style="background:#f4a8c7;color:#fff;padding:10px 18px;border-radius:99px;text-decoration:none;font-weight:bold">${esc(m.linkLabel ?? 'Ver en la app')}</a></p>` : ''
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;border:2px solid #f4a8c7;border-radius:14px;padding:18px;color:#5b4a55"><h2 style="margin:0 0 10px">✦ ${esc(studio)}</h2><b>${esc(m.subject)}</b>${img}<p>${esc(m.body).replace(/\n/g, '<br>')}</p>${btn}${m.footer ? `<p style="font-size:11px;color:#999"><a href="${esc(m.footer.url)}" style="color:#999">${esc(m.footer.label)}</a></p>` : ''}</div>`
}

let transport: Transporter | null = null
export const resetMailTransport = () => { transport = null }
function smtp(): Transporter | null {
  if (!env.smtpHost) return null
  return (transport ??= nodemailer.createTransport({
    host: env.smtpHost, port: env.smtpPort, secure: env.smtpPort === 465,
    auth: { user: env.smtpUser, pass: env.smtpPass },
    // Tiempos cortos: si el servidor de correo no responde, el pedido no se queda colgado
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  }))
}

/** Envía un email por SMTP (Gmail, etc.) o por Resend; sin ninguno configurado, solo lo registra. Nunca lanza: el fallo de un email no debe romper la operación. */
export async function sendMail(m: MailInput) {
  const s = await getSettings()
  let status: 'sent' | 'logged' | 'failed' = 'logged'
  let error: string | null = null
  const headers = m.footer ? { 'List-Unsubscribe': `<${m.footer.url}>` } : undefined // mejora la entrega de las novedades
  const text = m.body + (m.footer ? `\n\n${m.footer.label}: ${m.footer.url}` : '')
  const t = smtp()
  if (t) {
    try { await t.sendMail({ from: env.mailFrom, to: m.to, subject: m.subject, html: html(m, s.studio), text, headers }); status = 'sent' }
    catch (e) { status = 'failed'; error = String(e).slice(0, 300) }
  } else if (env.resendKey) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.mailFrom, to: [m.to], subject: m.subject, html: html(m, s.studio), text, headers }),
        signal: AbortSignal.timeout(15_000),
      })
      if (r.ok) status = 'sent'
      else { status = 'failed'; error = `${r.status} ${(await r.text()).slice(0, 300)}` }
    } catch (e) { status = 'failed'; error = String(e).slice(0, 300) }
  }
  await db.insert(emailLogs).values({ toEmail: m.to, subject: m.subject, body: m.body, link: m.link ?? null, campaignId: m.campaignId ?? null, status, error })
  return status
}

export async function sendTemplate(key: string, to: string, vars: Record<string, string>, link?: string, linkLabel?: string) {
  const s = await getSettings()
  const t = await getTemplate(key)
  const v = { estudio: s.studio, ...vars }
  return sendMail({ to, subject: fill(t.subject, v), body: fill(t.body, v), link, linkLabel })
}

const FLAG = { register: 'notifyRegister', order: 'notifyOrder', support: 'notifySupport' } as const
/** Avisa a la administradora (si tiene activado ese aviso y configurado su email). */
export async function notifyAdmin(kind: keyof typeof FLAG, subject: string, body: string, link?: string) {
  const s = await getSettings()
  if (!s[FLAG[kind]] || !s.adminEmail) return
  await sendMail({ to: s.adminEmail, subject, body, link, linkLabel: 'Abrir' })
}
