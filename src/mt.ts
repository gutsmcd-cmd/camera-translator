// Offline JA→EN translation worker: Opus-MT ja-en (Helsinki-NLP, CC-BY-4.0), ONNX export Xenova/opus-mt-ja-en,
// fp16 weights (the 8-bit export garbled many sentences). Files come from this site's verified model store.
import { pipeline, env, type TranslationPipeline } from '@huggingface/transformers'
import { ensure as ensureFiles, transformersCache, MODELS_BASE } from './modelstore'
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = MODELS_BASE
env.useBrowserCache = false
env.useCustomCache = true
env.customCache = transformersCache() as never
;(env.backends.onnx as { wasm: { wasmPaths: string; numThreads: number } }).wasm.wasmPaths = new URL('../ort/', self.location.href).href // never the CDN
;(env.backends.onnx as { wasm: { wasmPaths: string; numThreads: number } }).wasm.numThreads = 1
let trP: Promise<TranslationPipeline> | null = null
function load() {
  if (!trP) {
    trP = (async () => {
      await ensureFiles((p) => postMessage({ type: 'progress', got: p.got, total: p.total }))
      return (await pipeline('translation', 'Xenova/opus-mt-ja-en', { dtype: 'fp16', device: 'wasm' })) as TranslationPipeline
    })()
    trP.catch(() => { trP = null })
  }
  return trP
}
onmessage = async (e: MessageEvent) => {
  const { id, texts, type } = e.data as { id: number; texts: string[]; type?: string }
  try {
    const tr = await load()
    if (type === 'load') { postMessage({ type: 'ready', id }); return }
    postMessage({ type: 'working', id })
    const out: string[] = []
    for (const t of texts) {
      const r = (await tr(t, { max_new_tokens: 128, no_repeat_ngram_size: 3 } as never)) as { translation_text: string }[]
      out.push(r[0]?.translation_text ?? '')
      postMessage({ type: 'step', id, n: out.length, of: texts.length })
    }
    postMessage({ type: 'done', id, out })
  } catch (err) { postMessage({ type: 'error', id, msg: String(err) }) }
}
