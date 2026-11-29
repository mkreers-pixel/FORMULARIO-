/**
 * Normaliza un número de WhatsApp a solo dígitos con código de país, listo para wa.me.
 * - Con "+" o "00" se respeta el código de país.
 * - Sin código de país se asume Argentina: se agrega 549 (celular). Se ignora el 0 inicial.
 * Devuelve null si el número no parece válido.
 */
export function normalizePhone(raw: string): string | null {
  const t = raw.trim()
  let d = t.replace(/\D/g, '')
  if (!d) return null
  if (t.startsWith('+') || t.startsWith('00')) {
    if (t.startsWith('00')) d = d.slice(2)
    if (d.startsWith('54') && !d.startsWith('549')) d = '549' + d.slice(2) // Argentina sin el 9 de celular
  } else {
    d = d.replace(/^0+/, '')
    if (d.startsWith('549')) { /* ya está completo */ }
    else if (d.startsWith('54') && d.length >= 12) d = '549' + d.slice(2)
    else d = '549' + d
  }
  if (d.startsWith('549')) return d.length === 13 ? d : null // 549 + código de área + número = 13 dígitos
  return d.length >= 8 && d.length <= 15 ? d : null
}
