// Live camera translation: continuous on-device OCR on camera frames, English drawn over the Japanese text.
// Throttled (one frame at a time, skips frames that haven't changed); "Freeze" holds the current frame.
import type { Worker as TWorker } from 'tesseract.js'
import type { Dict } from './i18n'
import { prep, sentences } from './ocrprep'

type Box = { x0: number; y0: number; x1: number; y1: number }
type Hit = { ja: string; en: string; box: Box }
export type Live = { el: HTMLElement; stop: () => void }
type Deps = {
  t: () => Dict; vertical: () => boolean; ocr: () => Promise<TWorker>; tidy: (s: string) => string
  isJa: (s: string) => boolean; translate: (texts: string[]) => Promise<string[]>; onClose: () => void
}
const MAXW = 1280

export async function startLive(d: Deps): Promise<Live> {
  const t = d.t()
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
  const el = document.createElement('div'); el.className = 'live'
  const stage = document.createElement('div'); stage.className = 'livestage'
  const video = document.createElement('video'); video.playsInline = true; video.muted = true; video.autoplay = true; video.srcObject = stream
  const still = document.createElement('canvas'); still.className = 'livestill'; still.hidden = true
  const over = document.createElement('canvas'); over.className = 'liveover'
  const badge = document.createElement('div'); badge.className = 'livebadge'
  stage.append(video, still, over, badge)
  const bar = document.createElement('div'); bar.className = 'ebar'
  const mk = (cls: string, txt: string, fn: () => void) => { const b = document.createElement('button'); b.className = cls; b.textContent = txt; b.onclick = fn; return b }
  const list = document.createElement('ol'); list.className = 'lines'
  const freezeB = mk('primary', '⏸ ' + t.freeze, () => toggleFreeze())
  bar.append(mk('ghost', '← ' + t.home, () => stop()), freezeB)
  el.append(bar, stage, list)
  await video.play().catch(() => {})
  await new Promise<void>((r) => (video.readyState >= 2 ? r() : video.addEventListener('loadeddata', () => r(), { once: true })))

  let frozen = false, stopped = false, hits: Hit[] = [], prevSig: Float32Array | null = null, busy = false
  const grab = document.createElement('canvas')
  const sig = (c: HTMLCanvasElement) => { // 24x24 grey thumbnail, to skip frames that haven't changed
    const s = document.createElement('canvas'); s.width = s.height = 24
    const g = s.getContext('2d', { willReadFrequently: true })!; g.drawImage(c, 0, 0, 24, 24)
    const px = g.getImageData(0, 0, 24, 24).data; const o = new Float32Array(576)
    for (let i = 0; i < 576; i++) o[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 765
    return o
  }
  const diff = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length }

  function frame() {
    const vw = video.videoWidth, vh = video.videoHeight, k = Math.min(1, MAXW / Math.max(vw, vh))
    grab.width = Math.round(vw * k); grab.height = Math.round(vh * k)
    grab.getContext('2d')!.drawImage(video, 0, 0, grab.width, grab.height)
    return grab
  }

  function draw() {
    const r = (frozen ? still : video).getBoundingClientRect()
    const dpr = devicePixelRatio || 1
    over.width = Math.round(r.width * dpr); over.height = Math.round(r.height * dpr)
    over.style.width = r.width + 'px'; over.style.height = r.height + 'px'
    const g = over.getContext('2d')!; g.clearRect(0, 0, over.width, over.height)
    const kk = Math.min(over.width / grab.width, over.height / grab.height)
    const ox = (over.width - grab.width * kk) / 2, oy = (over.height - grab.height * kk) / 2, sx = kk, sy = kk
    for (const h of hits) {
      if (!h.en) continue
      const x = ox + h.box.x0 * sx, y = oy + h.box.y0 * sy, w = (h.box.x1 - h.box.x0) * sx, hh = (h.box.y1 - h.box.y0) * sy
      g.fillStyle = 'rgba(250,246,244,0.93)'; g.strokeStyle = '#C9A3A8'; g.lineWidth = 2 * dpr
      g.beginPath(); g.roundRect(x - 3 * dpr, y - 3 * dpr, w + 6 * dpr, hh + 6 * dpr, 6 * dpr); g.fill(); g.stroke()
      // fit English into the box: shrink the font until the wrapped lines fit
      let size = Math.max(11 * dpr, Math.min(hh * 0.8, 30 * dpr)), lines: string[] = []
      for (; size >= 9 * dpr; size -= dpr) {
        g.font = `600 ${size}px system-ui, sans-serif`; lines = []; let cur = ''
        for (const word of h.en.split(/\s+/)) { const test = cur ? cur + ' ' + word : word; if (g.measureText(test).width > w && cur) { lines.push(cur); cur = word } else cur = test }
        if (cur) lines.push(cur)
        if (lines.length * size * 1.15 <= hh + 6 * dpr || size <= 9 * dpr) break
      }
      g.fillStyle = '#2b2b2b'; g.textBaseline = 'top'
      lines.forEach((ln, i) => g.fillText(ln, x, y + i * size * 1.15, Math.max(w, 10)))
    }
  }

  function showList() {
    list.replaceChildren()
    for (const h of hits) {
      const li = document.createElement('li'); const en = document.createElement('p'); en.className = 'en'; en.textContent = h.en || '…'
      const ja = document.createElement('p'); ja.className = 'ja'; ja.textContent = h.ja; li.append(en, ja); list.append(li)
    }
  }

  async function tick() {
    if (stopped) return
    if (!frozen && !busy && !document.hidden && video.readyState >= 2) {
      busy = true
      try {
        const c = frame(); const s = sig(c)
        const changed = !prevSig || diff(s, prevSig) > 0.035
        if (changed || !hits.length) {
          prevSig = s
          badge.textContent = t.liveReading
          const w = await d.ocr()
          const r = await w.recognize(prep(c), {}, { blocks: true })
          const found: Hit[] = sentences(r.data.blocks as never, d.isJa, d.tidy, 45)
          if (found.length) {
            badge.textContent = t.translating
            const en = await d.translate(found.map((f) => f.ja))
            found.forEach((f, i) => (f.en = en[i]))
          }
          if (!frozen) { hits = found; draw(); showList() }
          badge.textContent = found.length ? '' : t.liveAim
        }
      } catch (e) { console.error(e); badge.textContent = t.fail }
      busy = false
    }
    setTimeout(() => void tick(), 600)
  }

  function toggleFreeze() {
    frozen = !frozen
    if (frozen) {
      still.width = grab.width; still.height = grab.height; still.getContext('2d')!.drawImage(grab, 0, 0)
      still.hidden = false; video.hidden = true; video.pause(); freezeB.textContent = '▶ ' + t.resume
      draw()
    } else { still.hidden = true; video.hidden = false; void video.play(); freezeB.textContent = '⏸ ' + t.freeze; draw() }
  }
  function stop() { stopped = true; stream.getTracks().forEach((tr) => tr.stop()); el.remove(); d.onClose() }
  addEventListener('resize', () => draw())
  void tick()
  return { el, stop }
}
