import { handler, requireAdmin, HttpError } from '@/lib/http'
import { DEFAULT_TEMPLATES, getSettings, sendTemplate } from '@/lib/mail'
import { env } from '@/lib/env'

// Botón de ejemplo para que la prueba se vea como el email real
const LINKS: Record<string, [string, string]> = {
  welcome: [env.appUrl, 'Armar mi pedido'],
  order: [env.appUrl, 'Ver mi pedido'], status: [env.appUrl, 'Ver mi pedido'], paid: [env.appUrl, 'Ver mi pedido'],
  reset: [`${env.appUrl}/reset?token=ejemplo-de-prueba`, 'Crear nueva contraseña'],
}

/** Manda una prueba de la plantilla al email de la administradora, con datos de ejemplo. */
export const POST = handler(async (req, ctx) => {
  await requireAdmin(req)
  const { key } = await ctx.params
  if (!(key in DEFAULT_TEMPLATES)) throw new HttpError(404, 'Plantilla no encontrada')
  const s = await getSettings()
  if (!s.adminEmail) throw new HttpError(400, 'Cargá tu email en Ajustes para recibir pruebas')
  await sendTemplate(key, s.adminEmail, { nombre: 'Sofi', pedido: 'LT-0001', estado: 'En producción', total: '$17.500', abonado: '$8.750', saldo: '$8.750', pago: 'Transferencia' }, LINKS[key]?.[0], LINKS[key]?.[1])
  return Response.json({ ok: true })
})
