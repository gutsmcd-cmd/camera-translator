# カメラ翻訳 / Camera Translator

**Offline AI: 225 MB one-time download / オフラインAI：初回のみ 225 MB ダウンロード**

Take a photo of Japanese text (signs, menus, letters, vertical book text) and read it in English. Works offline after the first download. Japanese UI by default, English toggle, 大きい文字 / Large text switch. Free, no ads, no login, photos never leave the device.

https://gutsmcd-cmd.github.io/camera-translator/

## How it works
- OCR: [Tesseract.js](https://github.com/naptha/tesseract.js) with `jpn` / `jpn_vert` traineddata (best_int, 2 MB each).
- Translation: [transformers.js](https://github.com/huggingface/transformers.js) running `Xenova/opus-mt-ja-en` (fp16, 221 MB; the old 8-bit files garbled sentences). All model data, 225 MB, downloads once from this site.
- Live mode: point the camera at Japanese text and the English is drawn over it (about every 0.6 s, only when the picture changes). Tap Freeze to hold the frame..
- Only Japanese → English. EN→JA was skipped (the available small Opus-MT model is poor quality).

## Licences
- Tesseract.js, tesseract.js-core, tessdata: Apache-2.0
- transformers.js / onnxruntime-web: Apache-2.0 / MIT
- OPUS-MT ja-en model (Helsinki-NLP): CC-BY-4.0 (attribution in the app footer); ONNX conversion by Xenova
- This app: MIT

## Offline AI download / オフラインAIのダウンロード

Tap **Download offline AI** once (Wi-Fi recommended). The model files come from this same site, in small parts that are each checked (SHA-256). If the connection drops it retries by itself and continues where it left off, even after closing the app. When the card says **Ready**, the AI works with no internet, in the browser, the installed app (PWA) and the Android app alike.

「オフラインAIをダウンロード」を一度押すだけ（Wi-Fi推奨）。モデルはこのサイトから小分けで届き、1つずつ検査（SHA-256）します。途中で切れても自動で再試行し、アプリを閉じても続きから再開。「準備完了」と出たら、ブラウザ・ホーム画面アプリ・Androidアプリのどれでもネットなしで使えます。
