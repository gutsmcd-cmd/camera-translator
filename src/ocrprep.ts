// OCR helpers shared by photo and live mode: grey + auto-contrast (helps coloured signs), and turning
// Tesseract's sparse-text lines back into sentences (lines that continue each other are merged).
type Box = { x0: number; y0: number; x1: number; y1: number }
export type Found = { ja: string; en: string; box: Box }

export function prep(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(src, 0, 0)
  const im = g.getImageData(0, 0, c.width, c.height); const d = im.data
  const hist = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = v; hist[v]++ }
  const n = d.length / 4; let lo = 0, hi = 255, acc = 0
  for (; lo < 255; lo++) { acc += hist[lo]; if (acc > n * 0.01) break }
  acc = 0; for (; hi > 0; hi--) { acc += hist[hi]; if (acc > n * 0.01) break }
  const k = 255 / Math.max(1, hi - lo)
  for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, (d[i] - lo) * k)); d[i] = d[i + 1] = d[i + 2] = v }
  g.putImageData(im, 0, 0)
  return c
}

type TLine = { text: string; confidence: number; bbox: Box }
type TBlock = { paragraphs: { lines: TLine[] }[] }
export function sentences(blocks: TBlock[] | null | undefined, isJa: (s: string) => boolean, tidy: (s: string) => string, minConf: number): Found[] {
  const lines = (blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
    .filter((l) => l.confidence >= minConf && isJa(l.text))
    .map((l) => ({ ja: tidy(l.text), en: '', box: { ...l.bbox } }))
    .filter((l) => l.ja.replace(/[\s\p{P}]/gu, '').length >= 2)
    .sort((a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0)
  const out: Found[] = []
  for (const l of lines) {
    const h = l.box.y1 - l.box.y0
    const prev = out.find((p) => {
      const ph = p.box.y1 - p.box.y0
      // only continue a sentence: the line above must end mid-sentence (particle/comma), not like a separate sign line
      return /[をにがはのでともてへや、，,]$/.test(p.ja) && l.box.y0 - p.box.y1 < Math.max(h, ph) * 0.9 && l.box.y0 >= p.box.y1 - ph * 0.3 &&
        Math.abs(l.box.x0 - p.box.x0) < Math.max(h, ph) * 1.2 && Math.abs(h - ph) < Math.max(h, ph) * 0.35
    })
    if (prev) { prev.ja += l.ja; prev.box = { x0: Math.min(prev.box.x0, l.box.x0), y0: prev.box.y0, x1: Math.max(prev.box.x1, l.box.x1), y1: l.box.y1 } }
    else out.push(l)
  }
  return out
}
