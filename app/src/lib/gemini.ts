import { z } from 'zod'
import { HttpError } from './http'
import { SHAPES } from './content'

export type Img = { mime: string; data: Buffer }
const API = 'https://generativelanguage.googleapis.com/v1beta'
// Modelos por defecto si no se puede consultar la lista (Google cambia los nombres seguido; se pueden fijar con variables de entorno)
const FALLBACK = { text: 'gemini-3.5-flash', image: 'gemini-3.1-flash-image' }
const ENV = { text: () => process.env.GEMINI_TEXT_MODEL, image: () => process.env.GEMINI_IMAGE_MODEL }
type Kind = 'text' | 'image'
const cache: Partial<Record<Kind, string>> = {}
export const resetModelCache = () => { delete cache.text; delete cache.image }

const version = (n: string) => parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] ?? '0')

/** Elige el modelo más nuevo disponible para la cuenta (texto: *-flash; imágenes: *-flash-image). */
async function pickModel(kind: Kind, key: string): Promise<string> {
  const fixed = ENV[kind]()
  if (fixed) return fixed
  if (cache[kind]) return cache[kind]!
  let chosen = FALLBACK[kind]
  try {
    const r = await fetch(`${API}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) })
    if (r.ok) {
      const j = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
      const names = (j.models ?? []).filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''))
      const ok = kind === 'image' ? (n: string) => /^gemini-[\d.]+-flash-image$/.test(n) : (n: string) => /^gemini-[\d.]+-flash$/.test(n)
      const best = names.filter(ok).sort((a, b) => version(b) - version(a))[0]
      if (best) chosen = best
    }
  } catch { /* se usa el modelo por defecto */ }
  return (cache[kind] = chosen)
}

type Part = { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } }
type GeminiResponse = { candidates?: { content?: { parts?: Part[] } }[]; promptFeedback?: { blockReason?: string } }

async function call(kind: Kind, body: unknown): Promise<GeminiResponse> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new HttpError(503, 'La IA todavía no está configurada')
  for (let attempt = 0; attempt < 2; attempt++) {
    const model = await pickModel(kind, key)
    let r: Response
    try {
      r = await fetch(`${API}/models/${model}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000) })
    } catch { throw new HttpError(504, 'La IA tardó demasiado. Probá de nuevo.') }
    if (r.status === 404 && attempt === 0 && !ENV[kind]()) { delete cache[kind]; continue } // el modelo cambió: se vuelve a elegir
    if (!r.ok) { console.error('gemini', model, r.status, (await r.text()).slice(0, 300)); throw new HttpError(502, 'La IA no pudo responder ahora. Probá más tarde.') }
    return r.json() as Promise<GeminiResponse>
  }
  throw new HttpError(502, 'La IA no pudo responder ahora. Probá más tarde.')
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
  const data = await call('text', {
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

const briefSchema = z.object({
  aesthetic: z.string().max(120).catch(''),
  palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(6).catch([]),
  finish: z.string().max(120).catch(''),
  decorations: z.string().max(300).catch(''),
  shape: z.string().max(60).catch(''),
  description: z.string().max(600).catch(''),
})
export type Brief = z.infer<typeof briefSchema>

/**
 * Paso 1: la IA mira las imágenes del tablero (y las notas y colores) y las convierte en una ficha de estilo precisa:
 * estética, paleta de colores exacta, acabado y decoraciones. Con esa ficha el paso 2 respeta mucho mejor el estilo.
 * Si falla, la generación sigue igual sin la ficha.
 */
export async function describeInspiration(prompt: string, notes: string[], colors: string[], refs: Img[]): Promise<Brief | null> {
  if (!refs.length && !notes.length && !colors.length) return null
  const instruction = `You are an expert nail artist. A customer wants a custom set of press-on nails.
Customer request: ${prompt}
${notes.length ? `Customer notes: ${notes.join('; ')}\n` : ''}${colors.length ? `Colors the customer saved: ${colors.join(', ')}\n` : ''}${refs.length ? 'The attached images are the customer\'s inspiration board. Study them carefully.\n' : ''}
Write a precise style brief for a designer, combining the inspiration images and the request (the request wins if they conflict). Answer ONLY in JSON:
- aesthetic: the style (e.g. coquette, y2k, kawaii, minimalist, chrome glam)
- palette: 3 to 5 dominant colors as #rrggbb, taken from the images and saved colors
- finish: glossy, matte, jelly, chrome, glitter, velvet…
- decorations: exact decorations seen (3D bows, rhinestones, charms, french tips, hand-painted art, chains…)
- shape: nail shape (almond, coffin, square, round, stiletto)
- description: 1-2 sentences in English describing the final nail set to generate.`
  try {
    const data = await call('text', {
      contents: [{ role: 'user', parts: [{ text: instruction }, ...refs.map(inline)] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { aesthetic: { type: 'STRING' }, palette: { type: 'ARRAY', items: { type: 'STRING' } }, finish: { type: 'STRING' }, decorations: { type: 'STRING' }, shape: { type: 'STRING' }, description: { type: 'STRING' } }, required: ['aesthetic', 'palette', 'description'] } },
    })
    const raw = data.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text
    return raw ? briefSchema.parse(JSON.parse(raw)) : null
  } catch { return null }
}

/** Paso 2: genera la imagen con el pedido, la ficha de estilo y las imágenes del tablero como guía principal. */
export async function generateDesign(prompt: string, brief: Brief | null, refs: Img[]): Promise<Img> {
  const lines = [
    'Create a professional catalog photo of a set of 5 press-on nails: flat lay, top-down view, on a clean soft light background, soft studio lighting. No hands, no text, no watermark.',
    `CUSTOMER REQUEST (most important, follow it closely): ${prompt}`,
  ]
  if (brief) {
    lines.push('STYLE BRIEF taken from the customer\'s inspiration board:')
    if (brief.description) lines.push(`- Overall: ${brief.description}`)
    if (brief.aesthetic) lines.push(`- Aesthetic: ${brief.aesthetic}`)
    if (brief.palette.length) lines.push(`- Color palette (use these exact colors): ${brief.palette.join(', ')}`)
    if (brief.finish) lines.push(`- Finish: ${brief.finish}`)
    if (brief.decorations) lines.push(`- Decorations: ${brief.decorations}`)
    if (brief.shape) lines.push(`- Nail shape: ${brief.shape}`)
  }
  if (refs.length) lines.push('The attached images are the customer\'s inspiration. The result MUST clearly match their color palette, finish and decorative style. Do not produce a generic design.')
  const data = await call('image', { contents: [{ role: 'user', parts: [{ text: lines.join('\n') }, ...refs.map(inline)] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } })
  const parts = data.candidates?.[0]?.content?.parts ?? []
  for (const p of parts) {
    const d = p.inlineData ?? (p.inline_data ? { mimeType: p.inline_data.mime_type, data: p.inline_data.data } : null)
    if (d?.data) return { mime: d.mimeType, data: Buffer.from(d.data, 'base64') }
  }
  throw new HttpError(502, data.promptFeedback?.blockReason ? 'La IA no pudo generar esa imagen. Probá con otro texto.' : 'La IA no devolvió una imagen. Probá de nuevo.')
}
