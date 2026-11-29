import { z } from 'zod'
import { HttpError } from './http'
import { SHAPES } from './content'

export type Img = { mime: string; data: Buffer }
const text = () => process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash'
const imageModel = () => process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image'

type Part = { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } }
type GeminiResponse = { candidates?: { content?: { parts?: Part[] } }[]; promptFeedback?: { blockReason?: string } }

async function call(model: string, body: unknown): Promise<GeminiResponse> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new HttpError(503, 'La IA todavía no está configurada')
  let r: Response
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000),
    })
  } catch { throw new HttpError(504, 'La IA tardó demasiado. Probá de nuevo.') }
  if (!r.ok) { console.error('gemini', r.status, (await r.text()).slice(0, 300)); throw new HttpError(502, 'La IA no pudo responder ahora. Probá más tarde.') }
  return r.json() as Promise<GeminiResponse>
}
const inline = (i: Img): Part => ({ inlineData: { mimeType: i.mime, data: i.data.toString('base64') } })

const analysisSchema = z.object({
  shape: z.enum(SHAPES).catch('almendra'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch('#f6b8d1'),
  extras: z.array(z.string()).catch([]),
  complexity: z.enum(['basica', 'media', 'alta']).catch('media'),
  notes: z.string().max(400).catch(''),
})

/** Mira la foto de un diseño y detecta forma, color y qué extras lleva (usando la lista de precios actual). */
export async function analyzeDesign(img: Img, extras: { key: string; name: string }[]) {
  const keys = extras.map((e) => e.key)
  const prompt = `Analizá esta foto de un diseño de uñas press-on. Respondé SOLO en JSON.
- shape: la forma de uña más parecida (${SHAPES.join(', ')}).
- color: el color base dominante en formato #rrggbb.
- extras: lista de claves de los elementos que SÍ lleva el diseño. Usá únicamente estas claves:
${extras.map((e) => `  ${e.key}: ${e.name}`).join('\n')}
- complexity: basica (liso o casi liso), media (algún arte o aplique), alta (mucho arte, apliques o personalización).
- notes: una frase breve describiendo el diseño.`
  const data = await call(text(), {
    contents: [{ role: 'user', parts: [{ text: prompt }, inline(img)] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { shape: { type: 'STRING', enum: [...SHAPES] }, color: { type: 'STRING' }, extras: { type: 'ARRAY', items: { type: 'STRING', enum: keys.length ? keys : ['none'] } }, complexity: { type: 'STRING', enum: ['basica', 'media', 'alta'] }, notes: { type: 'STRING' } }, required: ['shape', 'color', 'extras', 'complexity'] } },
  })
  const raw = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text
  if (!raw) throw new HttpError(502, 'La IA no pudo analizar la imagen. Probá con otra foto.')
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { throw new HttpError(502, 'La IA devolvió una respuesta inválida. Probá de nuevo.') }
  const a = analysisSchema.parse(parsed)
  return { ...a, extras: [...new Set(a.extras.filter((k) => keys.includes(k)))] } // descarta claves inventadas
}

/** Genera una imagen de diseño de uñas a partir de un texto, el contexto del tablero y fotos de referencia. */
export async function generateDesign(prompt: string, boardContext: string, refs: Img[]): Promise<Img> {
  const instruction = `Generá una imagen de un set de uñas press-on: 5 uñas visibles, vista desde arriba, sobre un fondo liso y claro, estilo foto de catálogo, sin texto ni marcas de agua.
Diseño pedido: ${prompt}
${boardContext ? `Inspiración del tablero de la clienta: ${boardContext}\n` : ''}${refs.length ? 'Las imágenes adjuntas son solo inspiración de estilo, colores y decoración; no las copies exactamente.' : ''}`
  const data = await call(imageModel(), { contents: [{ role: 'user', parts: [{ text: instruction }, ...refs.map(inline)] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } })
  const parts = data.candidates?.[0]?.content?.parts ?? []
  for (const p of parts) {
    const d = p.inlineData ?? (p.inline_data ? { mimeType: p.inline_data.mime_type, data: p.inline_data.data } : null)
    if (d?.data) return { mime: d.mimeType, data: Buffer.from(d.data, 'base64') }
  }
  throw new HttpError(502, data.promptFeedback?.blockReason ? 'La IA no pudo generar esa imagen. Probá con otro texto.' : 'La IA no devolvió una imagen. Probá de nuevo.')
}
