// Lector de texto para escanear tarjetas: PaddleOCR (PP-OCRv4: un modelo que encuentra las líneas de texto y otro que
// las lee) corriendo en el teléfono con ONNX Runtime en WebAssembly. Lee bien fotos de cámara, con relieve, poca luz y
// algo de desenfoque, donde un lector de documentos no puede. Todo se baja de nuestra propia web (los modelos de /ocr/,
// ver vite.config.ts) la primera vez y queda en el caché: la imagen de la tarjeta nunca sale del teléfono.
import type { InferenceSession, Tensor } from 'onnxruntime-web'

/** Una imagen en memoria (lo mismo que ImageData). */
export interface Rgba {
  data: Uint8ClampedArray
  width: number
  height: number
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** Un carácter leído, con la segunda opción del lector (sirve para corregir un dígito dudoso con el dígito de control). */
export interface ReadChar {
  ch: string
  p: number
  alt: string | null
  altP: number
}

export interface CardOcr {
  detect: (img: Rgba) => Promise<Box[]>
  /** Lee una línea. Con `digitsOnly`, el lector solo puede escoger dígitos, «/» y espacios. */
  read: (img: Rgba, digitsOnly: boolean) => Promise<ReadChar[]>
}

const BASE = `${import.meta.env.BASE_URL}ocr/`
let loading: Promise<CardOcr> | null = null

/** Empieza a bajar el lector (se puede llamar antes de abrir la cámara, para que esté listo). */
export function loadCardOcr(): Promise<CardOcr> {
  loading ??= load().catch((e) => {
    loading = null
    throw e
  })
  return loading
}

async function load(): Promise<CardOcr> {
  const ort = await import('onnxruntime-web/wasm')
  // Un solo hilo: los hilos piden aislamiento de origen, que la web no tiene.
  ort.env.wasm.numThreads = 1
  const bytes = (name: string) =>
    fetch(BASE + name).then((r) => {
      if (!r.ok) throw new Error(`No se pudo bajar ${name}`)
      return r.arrayBuffer()
    })
  const [detBytes, recBytes, keys] = await Promise.all([
    bytes('det.onnx'),
    bytes('rec.onnx'),
    fetch(BASE + 'keys.txt').then((r) => r.text()),
  ])
  const options: InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }
  const det = await ort.InferenceSession.create(new Uint8Array(detBytes), options)
  const rec = await ort.InferenceSession.create(new Uint8Array(recBytes), options)
  const lines = keys.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  // El índice 0 es el «nada» del lector; al final va el espacio.
  const dict = ['', ...lines, ' ']
  const digitIds = [0, ...'0123456789/ '.split('').map((c) => dict.indexOf(c)).filter((i) => i > 0)]

  async function detect(img: Rgba): Promise<Box[]> {
    const k = Math.min(1, 640 / Math.max(img.width, img.height))
    const W = Math.max(32, Math.round((img.width * k) / 32) * 32)
    const H = Math.max(32, Math.round((img.height * k) / 32) * 32)
    const r = resize(img, W, H)
    const mean = [0.485, 0.456, 0.406]
    const std = [0.229, 0.224, 0.225]
    const t = new Float32Array(3 * W * H)
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) t[c * W * H + i] = (r.data[i * 4 + c] / 255 - mean[c]) / std[c]
    const out = await det.run({ [det.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, H, W]) })
    const prob = (out[det.outputNames[0]] as Tensor).data as Float32Array
    // Las zonas donde el modelo ve texto (probabilidad > 0.3), cada una como un rectángulo un poco agrandado.
    const seen = new Uint8Array(W * H)
    const boxes: Box[] = []
    const stack: number[] = []
    for (let i = 0; i < W * H; i++) {
      if (seen[i] || prob[i] <= 0.3) continue
      let minX = W
      let minY = H
      let maxX = 0
      let maxY = 0
      let n = 0
      let sum = 0
      stack.push(i)
      seen[i] = 1
      while (stack.length) {
        const j = stack.pop()!
        const x = j % W
        const y = (j / W) | 0
        n++
        sum += prob[j]
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        if (x > 0 && !seen[j - 1] && prob[j - 1] > 0.3) (seen[j - 1] = 1), stack.push(j - 1)
        if (x < W - 1 && !seen[j + 1] && prob[j + 1] > 0.3) (seen[j + 1] = 1), stack.push(j + 1)
        if (y > 0 && !seen[j - W] && prob[j - W] > 0.3) (seen[j - W] = 1), stack.push(j - W)
        if (y < H - 1 && !seen[j + W] && prob[j + W] > 0.3) (seen[j + W] = 1), stack.push(j + W)
      }
      const bw = maxX - minX + 1
      const bh = maxY - minY + 1
      if (n < 12 || sum / n < 0.5 || bh < 3) continue
      const d = (bw * bh * 1.5) / (2 * (bw + bh))
      const sx = img.width / W
      const sy = img.height / H
      boxes.push({ x: (minX - d) * sx, y: (minY - d) * sy, w: (bw + 2 * d) * sx, h: (bh + 2 * d) * sy })
    }
    return boxes.sort((a, b) => a.y - b.y || a.x - b.x)
  }

  async function read(img: Rgba, digitsOnly: boolean): Promise<ReadChar[]> {
    const H = 48
    const W = Math.min(960, Math.max(48, Math.ceil((img.width * H) / img.height / 8) * 8))
    const r = resize(img, W, H)
    const t = new Float32Array(3 * W * H)
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) t[c * W * H + i] = (r.data[i * 4 + c] / 255 - 0.5) / 0.5
    const out = (await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, H, W]) }))[rec.outputNames[0]] as Tensor
    const [, T, C] = out.dims
    const p = out.data as Float32Array
    const chars: ReadChar[] = []
    let last = 0
    for (let s = 0; s < T; s++) {
      let best = 0
      let bp = -1
      let alt = 0
      let ap = -1
      const consider = (c: number) => {
        const v = p[s * C + c]
        if (v > bp) (alt = best), (ap = bp), (best = c), (bp = v)
        else if (v > ap) (alt = c), (ap = v)
      }
      if (digitsOnly) for (const c of digitIds) consider(c)
      else for (let c = 0; c < C; c++) consider(c)
      if (best !== 0 && best !== last) chars.push({ ch: dict[best] ?? '', p: bp, alt: alt > 0 ? dict[alt] : null, altP: Math.max(0, ap) })
      last = best
    }
    return chars
  }

  return { detect, read }
}

/** Recorta un rectángulo de la imagen (sin salirse). */
export function cropRgba(src: Rgba, box: Box): Rgba {
  const x = Math.max(0, Math.round(box.x))
  const y = Math.max(0, Math.round(box.y))
  const w = Math.max(1, Math.min(src.width - x, Math.round(box.w)))
  const h = Math.max(1, Math.min(src.height - y, Math.round(box.h)))
  const data = new Uint8ClampedArray(w * h * 4)
  for (let r = 0; r < h; r++) data.set(src.data.subarray(((y + r) * src.width + x) * 4, ((y + r) * src.width + x + w) * 4), r * w * 4)
  return { data, width: w, height: h }
}

/** Cambia el tamaño (bilineal). */
function resize(src: Rgba, w: number, h: number): Rgba {
  const out = new Uint8ClampedArray(w * h * 4)
  const kx = src.width / w
  const ky = src.height / h
  for (let y = 0; y < h; y++) {
    const sy = Math.min(src.height - 1, Math.max(0, (y + 0.5) * ky - 0.5))
    const y0 = Math.floor(sy)
    const y1 = Math.min(src.height - 1, y0 + 1)
    const ty = sy - y0
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.max(0, (x + 0.5) * kx - 0.5))
      const x0 = Math.floor(sx)
      const x1 = Math.min(src.width - 1, x0 + 1)
      const tx = sx - x0
      const a = (y0 * src.width + x0) * 4
      const b = (y0 * src.width + x1) * 4
      const c = (y1 * src.width + x0) * 4
      const d = (y1 * src.width + x1) * 4
      const o = (y * w + x) * 4
      for (let k = 0; k < 3; k++) out[o + k] = (src.data[a + k] * (1 - tx) + src.data[b + k] * tx) * (1 - ty) + (src.data[c + k] * (1 - tx) + src.data[d + k] * tx) * ty
      out[o + 3] = 255
    }
  }
  return { data: out, width: w, height: h }
}
