import { z } from 'zod'
import { handler, body, requireUser, HttpError } from '@/lib/http'
import { loadUpload, uploadId, saveUpload, imageUrlSchema } from '@/lib/uploads'
import { describeInspiration, generateDesign, type Img } from '@/lib/gemini'
import { reserve } from '@/lib/aiQuota'
import { boardsWithCards } from '@/lib/boards'

const schema = z.object({
  prompt: z.string().trim().min(3).max(500),
  boardId: z.uuid().optional(),
  referenceUrls: z.array(imageUrlSchema).max(3).default([]),
})

/** Genera un diseño con IA usando el texto, el tablero de inspo elegido y hasta 3 imágenes de referencia. */
export const POST = handler(async (req) => {
  const me = await requireUser(req)
  const d = await body(req, schema)

  const load = async (url: string): Promise<Img | null> => {
    const id = uploadId(url)
    const up = id ? await loadUpload(id) : null
    if (!up || (me.role !== 'admin' && up.userId !== me.id)) return null
    return { mime: up.contentType, data: up.data }
  }
  const refs: Img[] = []
  for (const url of d.referenceUrls) {
    const img = await load(url)
    if (!img) throw new HttpError(400, 'Una de las imágenes de referencia no existe o no es tuya')
    refs.push(img)
  }
  let notes: string[] = [], colors: string[] = []
  if (d.boardId) {
    const b = (await boardsWithCards(me.id)).find((x) => x.id === d.boardId)
    if (!b) throw new HttpError(404, 'Tablero no encontrado')
    notes = b.cards.filter((c) => c.type === 'note').map((c) => c.text ?? '').filter(Boolean)
    colors = b.cards.filter((c) => c.type === 'color').map((c) => c.text ?? '').filter(Boolean)
    // Si la clienta no eligió referencias, se usan las últimas imágenes del tablero: son su inspiración
    if (!refs.length) {
      for (const c of [...b.cards].reverse()) {
        if (refs.length >= 3) break
        if (c.type === 'img' && c.imageUrl) { const img = await load(c.imageUrl); if (img) refs.push(img) }
      }
    }
  }

  const slot = await reserve(me.id, me.role, 'design')
  try {
    const brief = await describeInspiration(d.prompt, notes, colors, refs)
    const img = await generateDesign(d.prompt, brief, refs)
    const saved = await saveUpload(me.id, img.data, 8_000_000)
    return Response.json({ imageUrl: saved.url, remaining: slot.remaining })
  } catch (e) { await slot.release(); throw e }
})
