import PDFDocument from 'pdfkit'
import { eq } from 'drizzle-orm'
import { db, uploads } from '@/db'
import { money } from './orders'
import { uploadId } from './uploads'
import type { Catalog } from './catalog'

const PINK = '#f4a8c7', LILAC = '#c9c6f5', INK = '#5b4a55', PALE = '#ffeaf3'
// Las fuentes estándar del PDF no tienen emojis: se quitan para que no salgan cuadraditos
const clean = (s: string) => s.replace(/[^ -ɏ‐-‧€\n]/g, '').replace(/[ \t]+/g, ' ').trim()

function privateHost(h: string) { return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1)/.test(h) }
async function fetchImage(url: string | null): Promise<Buffer | null> {
  if (!url) return null
  const local = uploadId(url)
  if (local) { const [u] = await db.select().from(uploads).where(eq(uploads.id, local)); return u && /jpeg|png/.test(u.contentType) ? u.data : null }
  try {
    const u = new URL(url)
    if (!/^https?:$/.test(u.protocol) || privateHost(u.hostname)) return null
    const r = await fetch(u, { signal: AbortSignal.timeout(5000) })
    const type = r.headers.get('content-type') ?? ''
    if (!r.ok || !/image\/(jpeg|png)/.test(type)) return null
    const buf = Buffer.from(await r.arrayBuffer())
    return buf.length <= 3_000_000 ? buf : null
  } catch { return null }
}

export async function renderCatalogPdf(c: Catalog, imageUrls: Record<string, string | null> = {}): Promise<Buffer> {
  const images = new Map<string, Buffer | null>()
  await Promise.all(Object.entries(imageUrls).map(async ([id, url]) => images.set(id, await fetchImage(url))))

  const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: `Catálogo ${c.studio}`, Author: c.studio } })
  const chunks: Buffer[] = []
  doc.on('data', (b: Buffer) => chunks.push(b))
  const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))))
  const W = doc.page.width, H = doc.page.height, M = 40
  const month = new Date().toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })

  // Portada
  doc.rect(0, 0, W, H).fill(PALE)
  doc.rect(0, 0, W, 14).fill(PINK); doc.rect(0, H - 14, W, 14).fill(LILAC)
  doc.fillColor(INK).font('Helvetica-BoldOblique').fontSize(54).text(clean(c.studio), M, 250, { align: 'center', width: W - 2 * M })
  doc.font('Helvetica').fontSize(16).text(clean(c.tagline), { align: 'center', width: W - 2 * M })
  doc.moveDown(2).fontSize(13).fillColor(PINK).text(`Catálogo digital · ${month}`, { align: 'center' })
  if (c.promo) { doc.moveDown(1.5).fontSize(13).fillColor(INK).text(clean(c.promo), { align: 'center', width: W - 2 * M }) }

  const ensure = (need: number) => { if (doc.y + need > H - 60) { doc.addPage(); doc.y = M + 10 } }
  const title = (t: string) => {
    ensure(70)
    const y = doc.y
    doc.roundedRect(M, y, W - 2 * M, 30, 8).fill(PINK)
    doc.fillColor('#fff').font('Helvetica-Bold').fontSize(16).text(clean(t), M + 14, y + 8, { lineBreak: false })
    doc.fillColor(INK); doc.y = y + 44; doc.x = M
  }

  // Productos por categoría (2 columnas)
  const CW = (W - 2 * M - 20) / 2, CH = 215
  let first = true
  for (const g of c.groups) {
    if (first) { doc.addPage(); doc.y = M; first = false } else ensure(CH + 100)
    title(g.name)
    for (let i = 0; i < g.products.length; i += 2) {
      ensure(CH + 10)
      const y = doc.y
      for (const [j, p] of g.products.slice(i, i + 2).entries()) {
        const x = M + j * (CW + 20)
        doc.roundedRect(x, y, CW, CH, 14).lineWidth(2).fillAndStroke(PALE, PINK)
        const img = images.get(p.id)
        let drawn = false
        if (img) { try { doc.save().roundedRect(x + 8, y + 8, CW - 16, 112, 10).clip(); doc.image(img, x + 8, y + 8, { cover: [CW - 16, 112], align: 'center', valign: 'center' }); doc.restore(); drawn = true } catch { doc.restore() } }
        if (!drawn) { doc.roundedRect(x + 8, y + 8, CW - 16, 112, 10).fill(LILAC); doc.fillColor('#fff').font('Helvetica-BoldOblique').fontSize(40).text(clean(p.name).slice(0, 1).toUpperCase(), x + 8, y + 40, { width: CW - 16, align: 'center', lineBreak: false }) }
        if (p.promo) { doc.roundedRect(x + 14, y + 14, 46, 16, 8).fill('#e86a8a'); doc.fillColor('#fff').font('Helvetica-Bold').fontSize(9).text('PROMO', x + 14, y + 18, { width: 46, align: 'center', lineBreak: false }) }
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(13).text(clean(p.name), x + 12, y + 128, { width: CW - 24, height: 18, ellipsis: true })
        doc.font('Helvetica').fontSize(9.5).text(clean(p.description), x + 12, y + 147, { width: CW - 24, height: 36, ellipsis: true })
        doc.fillColor('#d1578f').font('Helvetica-Bold').fontSize(15).text(money(p.price), x + 12, y + CH - 26, { width: CW - 24, lineBreak: false })
      }
      doc.y = y + CH + 14; doc.x = M
    }
  }

  // Extras y precios
  ensure(250)
  title('Extras y precios')
  doc.fontSize(10).fillColor(INK).font('Helvetica')
  for (const p of c.prices) {
    ensure(22); const y = doc.y
    doc.font('Helvetica').text(clean(p.name) + (p.isBase ? ' (base)' : ''), M + 6, y, { lineBreak: false })
    doc.font('Helvetica-Bold').text(money(p.price), M, y, { width: W - 2 * M - 6, align: 'right', lineBreak: false })
    doc.moveTo(M, y + 17).lineTo(W - M, y + 17).dash(2, { space: 3 }).strokeColor(PINK).lineWidth(1).stroke().undash()
    doc.y = y + 24; doc.x = M
  }
  doc.moveDown(1)

  // Guía de talles
  const g = c.sizeGuide
  title(g.title)
  doc.fillColor(INK).font('Helvetica').fontSize(10).text(clean(g.intro), M, doc.y, { width: W - 2 * M }).moveDown(0.6)
  for (const s of g.steps) { ensure(50); doc.font('Helvetica-Bold').text(clean(s.t), M, doc.y, { width: W - 2 * M }); doc.font('Helvetica').text(clean(s.d), { width: W - 2 * M }).moveDown(0.5) }
  ensure(110)
  const BW = (W - 2 * M - 4 * 8) / 5, y0 = doc.y + 4
  for (const [i, t] of g.table.entries()) {
    const x = M + (i % 5) * (BW + 8), y = y0 + Math.floor(i / 5) * 50
    if (y + 46 > H - 60) break
    doc.roundedRect(x, y, BW, 42, 8).lineWidth(1.5).fillAndStroke(PALE, PINK)
    doc.fillColor('#d1578f').font('Helvetica-Bold').fontSize(14).text(`Talle ${t.size}`, x, y + 6, { width: BW, align: 'center', lineBreak: false })
    doc.fillColor(INK).font('Helvetica').fontSize(10).text(`${t.mm} mm`, x, y + 25, { width: BW, align: 'center', lineBreak: false })
  }
  doc.y = y0 + Math.ceil(g.table.length / 5) * 50 + 4; doc.x = M
  if (g.tip) doc.fillColor(INK).font('Helvetica-Oblique').fontSize(10).text(clean(g.tip), M, doc.y, { width: W - 2 * M }).moveDown(1)

  // Preguntas frecuentes
  if (c.faqs.length) {
    title('Preguntas frecuentes')
    for (const q of c.faqs) {
      ensure(60)
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(10.5).text(clean(q.question), M, doc.y, { width: W - 2 * M })
      doc.font('Helvetica').fontSize(10).text(clean(q.answer), { width: W - 2 * M }).moveDown(0.7)
    }
  }

  // Cómo pedir
  title('Cómo pedir')
  doc.fillColor(INK).font('Helvetica').fontSize(11)
  const steps = ['Elegí tu forma, tu color y los extras que quieras.', 'Cargá tus talles (mirá la guía) y la fecha de entrega.', `Confirmá el pedido en la app: te escribimos por WhatsApp${c.whatsapp ? ` (+${c.whatsapp})` : ''}.`, `Pago por transferencia antes de hacer las uñas${c.alias ? ` · alias ${clean(c.alias)}` : ''}. Reservas con seña del ${c.senaPct}% (plazo ${c.plazoDias} días).`]
  for (const [i, s] of steps.entries()) { ensure(34); doc.text(`${i + 1}. ${clean(s)}`, M, doc.y, { width: W - 2 * M }).moveDown(0.4) }

  const handle = (u: string) => { try { const p = new URL(u).pathname.split('/').filter(Boolean)[0] ?? ''; return p.startsWith('@') ? p : '@' + p } catch { return '' } }
  const social = [c.instagram && `Instagram ${handle(c.instagram)}`, c.tiktok && `TikTok ${handle(c.tiktok)}`].filter(Boolean).join('  ·  ')
  if (social) { ensure(30); doc.moveDown(0.6).fillColor('#d1578f').font('Helvetica-Bold').fontSize(11).text(`Seguinos: ${clean(social)}`, M, doc.y, { width: W - 2 * M }) }

  // Pie de página con número
  const range = doc.bufferedPageRange()
  for (let i = 1; i < range.count; i++) {
    doc.switchToPage(i)
    doc.page.margins.bottom = 0
    doc.fillColor(PINK).font('Helvetica').fontSize(9).text(`${clean(c.studio)} · ${i + 1}`, 0, H - 30, { width: W, align: 'center', lineBreak: false })
  }
  doc.end()
  return done
}
