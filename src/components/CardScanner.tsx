// Escanear la tarjeta con la cámara: el número (y el vencimiento, si se lee) se reconocen en el mismo teléfono con
// Tesseract (OCR en WebAssembly), que se baja de nuestra propia web (/ocr/, vite.config.ts). La imagen de la tarjeta
// nunca sale del teléfono.
// Un número vale si cumple el dígito de control (Luhn); el CVV no se lee: lo escribe la persona.
import { useEffect, useRef, useState } from 'react'
import { brandOf, luhn } from './CardCheckout'

export interface ScannedCard {
  number: string
  exp: string | null
  /** Si el número salió en sus grupos (4 4 4 4 o 4 6 5 en Amex): una lectura así basta. */
  grouped?: boolean
}

/** Un número de tarjeta válido dentro de una tira de dígitos (largo y Luhn), de cualquier marca. */
function findNumber(digits: string): string | null {
  for (const len of [16, 15]) {
    for (let i = 0; i + len <= digits.length; i++) {
      const candidate = digits.slice(i, i + len)
      // Amex son 15; las demás marcas, 16. Las tarjetas empiezan con 2 a 6.
      const fits = brandOf(candidate) === 'amex' ? len === 15 : len === 16 && /^[2-6]/.test(candidate)
      if (fits && luhn(candidate)) return candidate
    }
  }
  return null
}

/** Busca en el texto leído un número de tarjeta válido y un vencimiento MM/AA. El lector a veces parte el número en
 * varias líneas: primero se busca línea por línea y luego con todos los dígitos juntos, en orden. */
const EXP = /\b(0[1-9]|1[0-2])\s*[/\-]\s*(\d{2})\b/

/** El vencimiento de una línea leída (MM/AA), con un año creíble. En la línea del vencimiento el lector a veces pega
 * «VALID THRU» al mes como un número más («403/29»), lee la diagonal como un 1 o un 7 («03729») o se la come («0329»):
 * con `loose` también se aceptan esas formas. */
export function expOf(text: string, loose = false): string | null {
  const now = new Date().getFullYear() % 100
  const fits = (yy: string) => +yy >= now - 1 && +yy <= now + 15
  for (const m of text.matchAll(new RegExp(EXP.source, 'g'))) if (fits(m[2])) return `${m[1]}/${m[2]}`
  if (!loose) return null
  for (const m of text.matchAll(/(0[1-9]|1[0-2])\s*[/\-]\s*(\d{2})(?!\d)/g)) if (fits(m[2])) return `${m[1]}/${m[2]}`
  const tokens = text.split(/\s+/).reverse()
  for (const t of tokens) {
    const m = t.match(/^(0[1-9]|1[0-2])[17]?(\d{2})$/)
    if (m && fits(m[2])) return `${m[1]}/${m[2]}`
  }
  return null
}

export function parseCardText(text: string): ScannedCard | null {
  const exp = text.match(EXP)
  const rest = exp ? text.replace(exp[0], ' ') : text
  let number: string | null = null
  for (const line of rest.split('\n')) {
    number = findNumber(line.replace(/\D/g, ''))
    if (number) break
  }
  number ??= findNumber(rest.replace(/\D/g, ''))
  if (!number) return null
  const spaced = rest.replace(/[^\d\n]+/g, ' ')
  const grouped = new RegExp(
    number.length === 15 ? `${number.slice(0, 4)} ${number.slice(4, 10)} ${number.slice(10)}` : number.replace(/(\d{4})(?=\d)/g, '$1 '),
  ).test(spaced)
  return { number, exp: exp ? `${exp[1]}/${exp[2]}` : null, grouped }
}

type Channel = 'luz' | 'azul' | 'verde' | 'rojo'
// Cada intento ve la tarjeta en otro color: los números en relieve casi no se distinguen en la imagen normal, pero
// resaltan en alguno de sus colores (en las tarjetas azules, en el azul o el verde).
const CHANNELS: Channel[] = ['luz', 'azul', 'verde', 'luz', 'rojo']

/** Grises de un solo color (o la luz), con el contraste estirado del 1 % al 99 %. */
function grayOf(px: Uint8ClampedArray, n: number, channel: Channel): Float32Array {
  const g = new Float32Array(n)
  const hist = new Uint32Array(256)
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const v =
      channel === 'azul' ? px[i + 2] : channel === 'rojo' ? px[i] : channel === 'verde' ? px[i + 1] : 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
    g[j] = v
    hist[v | 0]++
  }
  let lo = 0
  let hi = 255
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < n * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < n * 0.01; hi--);
  const range = Math.max(1, hi - lo)
  for (let j = 0; j < n; j++) g[j] = Math.min(255, Math.max(0, ((g[j] - lo) * 255) / range))
  return g
}

/** Qué tan nítida se ve la imagen: el borde fuerte típico (el 1 % más marcado de los cambios entre puntos vecinos),
 * sobre grises con el contraste ya estirado. Una tarjeta enfocada da más de 35; una borrosa, menos de 22. */
export function sharpness(g: Float32Array, w: number, h: number): number {
  const hist = new Uint32Array(256)
  let n = 0
  for (let y = 0; y < h; y += 2)
    for (let x = 0, i = y * w; x < w - 1; x++, i++) {
      hist[Math.min(255, Math.abs(g[i + 1] - g[i]) | 0)]++
      n++
    }
  let v = 255
  for (let acc = 0; v > 0 && (acc += hist[v]) < n * 0.01; v--);
  return v
}

/** Las franjas con texto de la tarjeta (filas con muchos bordes verticales), de la más marcada a la menos. */
function textBands(g: Float32Array, w: number, h: number): { top: number; bottom: number; score: number }[] {
  const x0 = Math.round(w * 0.04)
  const x1 = Math.round(w * 0.96)
  const rows = new Float32Array(h)
  for (let y = 0; y < h; y++) {
    let sum = 0
    for (let x = x0, i = y * w + x0; x < x1; x++, i++) sum += Math.abs(g[i + 1] - g[i])
    rows[y] = sum / (x1 - x0)
  }
  const k = Math.max(1, Math.round(h * 0.012))
  const smooth = new Float32Array(h)
  for (let y = 0; y < h; y++) {
    let sum = 0
    let count = 0
    for (let d = -k; d <= k; d++) if (y + d >= 0 && y + d < h) ((sum += rows[y + d]), count++)
    smooth[y] = sum / count
  }
  const sorted = Array.from(smooth).sort((a, b) => a - b)
  const cut = sorted[Math.floor(h * 0.6)]
  const bands: { top: number; bottom: number; score: number }[] = []
  let from = -1
  for (let y = 0; y <= h; y++) {
    const on = y < h && smooth[y] > cut
    if (on && from < 0) from = y
    if (!on && from >= 0) {
      const size = y - from
      // Ni una raya suelta ni media tarjeta: una línea de texto.
      if (size > h * 0.035 && size < h * 0.3) {
        let score = 0
        for (let i = from; i < y; i++) score += smooth[i] - cut
        bands.push({ top: from, bottom: y, score })
      }
      from = -1
    }
  }
  return bands.sort((a, b) => b.score - a.score)
}

/** Recorta una franja (con poco margen: si entra la línea de al lado, el lector se confunde), la agranda a un alto
 * cómodo para el lector y la pasa a blanco y negro comparando cada punto con los de su alrededor: así el relieve sale
 * negro sobre blanco aunque la tarjeta tenga dibujos o sombras. `light` es para números claros sobre fondo oscuro
 * y `strict` pide más contraste: se van alternando. */
function lineImage(out: HTMLCanvasElement, g: Float32Array, w: number, h: number, band: { top: number; bottom: number }, light: boolean, strict: boolean) {
  const size = band.bottom - band.top
  const top = Math.max(0, Math.round(band.top - size * 0.4))
  const bottom = Math.min(h, Math.round(band.bottom + size * 0.4))
  const k = Math.min(3, Math.max(0.5, 64 / size))
  const ow = Math.round(w * k)
  const oh = Math.round((bottom - top) * k)
  const pad = 24
  out.width = ow + pad * 2
  out.height = oh + pad * 2
  const ctx = out.getContext('2d', { willReadFrequently: true })!
  // Grises agrandados (bilineal).
  const big = new Float32Array(ow * oh)
  for (let y = 0; y < oh; y++) {
    const fy = Math.min(h - 1.001, top + y / k)
    const y0 = Math.floor(fy)
    const ty = fy - y0
    for (let x = 0; x < ow; x++) {
      const fx = Math.min(w - 1.001, x / k)
      const x0 = Math.floor(fx)
      const tx = fx - x0
      const i = y0 * w + x0
      big[y * ow + x] = (g[i] * (1 - tx) + g[i + 1] * tx) * (1 - ty) + (g[i + w] * (1 - tx) + g[i + w + 1] * tx) * ty
    }
  }
  // Promedio local con una tabla de sumas.
  const sums = new Float64Array((ow + 1) * (oh + 1))
  for (let y = 0; y < oh; y++) {
    let row = 0
    for (let x = 0; x < ow; x++) {
      row += big[y * ow + x]
      sums[(y + 1) * (ow + 1) + x + 1] = sums[y * (ow + 1) + x + 1] + row
    }
  }
  const r = Math.max(4, Math.round(size * k * 0.6))
  const img = ctx.createImageData(out.width, out.height)
  img.data.fill(255)
  for (let y = 0; y < oh; y++) {
    const ya = Math.max(0, y - r)
    const yb = Math.min(oh, y + r + 1)
    for (let x = 0; x < ow; x++) {
      const xa = Math.max(0, x - r)
      const xb = Math.min(ow, x + r + 1)
      const mean = (sums[yb * (ow + 1) + xb] - sums[ya * (ow + 1) + xb] - sums[yb * (ow + 1) + xa] + sums[ya * (ow + 1) + xa]) / ((yb - ya) * (xb - xa))
      const d = big[y * ow + x] - mean
      const v = (light ? d > (strict ? 20 : 12) : d < -(strict ? 20 : 12)) ? 0 : 255
      const o = ((y + pad) * out.width + x + pad) * 4
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v
    }
  }
  ctx.putImageData(img, 0, 0)
}

/** Junta las lecturas del número: cada lectura de 15 o 16 dígitos vota por cada posición. El número sale cuando lo que
 * gana en cada posición tiene por lo menos dos votos y cumple el dígito de control. */
export class NumberVotes {
  private votes = new Map<number, Map<string, number>[]>()

  add(digits: string): string | null {
    const len = digits.length
    if (len !== 15 && len !== 16) return null
    let slots = this.votes.get(len)
    if (!slots) this.votes.set(len, (slots = Array.from({ length: len }, () => new Map<string, number>())))
    for (let i = 0; i < len; i++) slots[i].set(digits[i], (slots[i].get(digits[i]) ?? 0) + 1)
    let best = ''
    for (const slot of slots) {
      let top = ''
      let count = 0
      for (const [d, n] of slot) if (n > count) ((top = d), (count = n))
      if (count < 2) return null
      best += top
    }
    const fits = brandOf(best) === 'amex' ? len === 15 : len === 16 && /^[2-6]/.test(best)
    return fits && luhn(best) ? best : null
  }
}

type Stage = 'abriendo' | 'cargando' | 'leyendo' | 'error'

export default function CardScanner({ onResult, onClose }: { onResult: (card: ScannedCard) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage>('abriendo')
  const [message, setMessage] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const [blur, setBlur] = useState(false)
  const done = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let worker: {
      recognize: (c: HTMLCanvasElement) => Promise<{ data: { text: string } }>
      setParameters: (p: Record<string, unknown>) => Promise<unknown>
      terminate: () => Promise<unknown>
    } | null = null
    let PSM_LINE: unknown
    let PSM_BLOCK: unknown
    let timer = 0
    let attempt = 0
    let stopped = false
    const canvas = document.createElement('canvas')
    const line = document.createElement('canvas')
    const votes = new NumberVotes()
    const seenNumbers = new Set<string>()
    const expSeen = new Map<string, number>()
    let found: string | null = null
    let afterFound = 0
    let blurRun = 0

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStage('error')
        setMessage('Este navegador no deja usar la cámara. Escribe los datos a mano.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        })
      } catch {
        setStage('error')
        setMessage('No pudimos abrir la cámara. Revisa el permiso de cámara del navegador o escribe los datos a mano.')
        return
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop())
      // Enfoque continuo donde el navegador lo deja escoger (en otros ya viene así).
      void stream
        .getVideoTracks()[0]
        ?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
        .catch(() => undefined)
      const v = video.current!
      v.srcObject = stream
      await v.play().catch(() => undefined)
      setStage('cargando')
      // El lector se baja la primera vez (unos segundos) y luego queda en el teléfono.
      const { createWorker, PSM } = await import('tesseract.js')
      const ocr = `${import.meta.env.BASE_URL}ocr/`
      const w = await createWorker('eng', 1, {
        workerPath: `${ocr}worker.min.js`,
        corePath: ocr,
        langPath: ocr,
        gzip: true,
        workerBlobURL: false,
      })
      PSM_LINE = PSM.SINGLE_LINE
      PSM_BLOCK = PSM.SINGLE_BLOCK
      await w.setParameters({
        tessedit_char_whitelist: '0123456789/ ',
        tessedit_pageseg_mode: PSM.SINGLE_LINE,
      })
      if (stopped) return void w.terminate()
      worker = w as unknown as typeof worker
      setStage('leyendo')
      loop()
    }

    /** Lee una franja y anota lo que encuentre. Devuelve el número si ya quedó confirmado. */
    async function readBand(g: Float32Array, w: number, h: number, band: { top: number; bottom: number }) {
      lineImage(line, g, w, h, band, attempt % 2 === 0, Math.floor(attempt / 2) % 2 === 1)
      const { data } = await worker!.recognize(line)
      return note(data.text)
    }

    /** De vez en cuando se lee la tarjeta entera, en grises y como un bloque: sirve cuando las franjas no se encuentran
     * (una tarjeta con otro diseño, o que quedó un poco fuera del marco). */
    async function readWhole(g: Float32Array, w: number, h: number) {
      line.width = w
      line.height = h
      const ctx = line.getContext('2d', { willReadFrequently: true })!
      const img = ctx.createImageData(w, h)
      for (let i = 0, j = 0; j < w * h; i += 4, j++) ((img.data[i] = img.data[i + 1] = img.data[i + 2] = g[j]), (img.data[i + 3] = 255))
      ctx.putImageData(img, 0, 0)
      await worker!.setParameters({ tessedit_pageseg_mode: PSM_BLOCK })
      try {
        const { data } = await worker!.recognize(line)
        return note(data.text)
      } finally {
        await worker!.setParameters({ tessedit_pageseg_mode: PSM_LINE })
      }
    }

    /** Anota lo que salió en una lectura. Devuelve el número si ya quedó confirmado. */
    function note(text: string) {
      const card = parseCardText(text)
      // En la línea del número no se buscan formas sueltas del vencimiento (serían pedazos del número).
      const exp = expOf(text, !card && text.replace(/\D/g, '').length < 12)
      if (exp) expSeen.set(exp, (expSeen.get(exp) ?? 0) + 1)
      // Una lectura con el número en sus grupos y el dígito de control bien basta; si no, se juntan votos.
      if (card?.grouped) return card.number
      const digits = text.replace(EXP, ' ').replace(/\D/g, '')
      if (card) {
        if (seenNumbers.has(card.number)) return card.number
        seenNumbers.add(card.number)
      }
      return votes.add(digits)
    }

    function finish(number: string) {
      if (done.current || stopped) return
      done.current = true
      let exp: string | null = null
      let best = 0
      for (const [value, n] of expSeen) if (n > best) ((exp = value), (best = n))
      navigator.vibrate?.(60)
      onResult({ number, exp, grouped: true })
    }

    async function loop() {
      if (stopped || done.current || !worker) return
      const v = video.current
      const f = frame.current
      if (v && f && v.videoWidth) {
        // Se recorta lo que queda dentro del marco, con un poco de margen (el video se muestra con object-fit: cover).
        const vr = v.getBoundingClientRect()
        const fr = f.getBoundingClientRect()
        const scale = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight)
        const offX = (v.videoWidth * scale - vr.width) / 2
        const offY = (v.videoHeight * scale - vr.height) / 2
        const pad = 0.04
        const sx = Math.max(0, (fr.left - vr.left + offX - fr.width * pad) / scale)
        const sy = Math.max(0, (fr.top - vr.top + offY - fr.height * pad) / scale)
        const sw = Math.min(v.videoWidth - sx, (fr.width * (1 + 2 * pad)) / scale)
        const sh = Math.min(v.videoHeight - sy, (fr.height * (1 + 2 * pad)) / scale)
        // A lo mucho 1,000 px de ancho: los números siguen bien grandes y se procesa rápido.
        const k = Math.min(1, 1000 / sw)
        const w = (canvas.width = Math.max(1, Math.round(sw * k)))
        const h = (canvas.height = Math.max(1, Math.round(sh * k)))
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h)
        const g = grayOf(ctx.getImageData(0, 0, w, h).data, w * h, CHANNELS[attempt++ % CHANNELS.length])
        // Borrosa (muy cerca para que el teléfono enfoque, o moviéndose): no vale la pena leerla, se avisa y se espera.
        const blurry = sharpness(g, w, h) < 24
        blurRun = blurry ? blurRun + 1 : 0
        setBlur(blurRun >= 3)
        if (blurry) {
          timer = window.setTimeout(loop, 120)
          return
        }
        // El número y el vencimiento van de la mitad para abajo: se leen las dos franjas de texto más marcadas de esa
        // parte. Si no se ve ninguna, se prueba donde suele ir el número.
        let bands = textBands(g, w, h).filter((b) => (b.top + b.bottom) / 2 > h * 0.3)
        if (!bands.length)
          bands = [
            {
              top: Math.round(h * 0.5),
              bottom: Math.round(h * 0.62),
              score: 0,
            },
          ]
        setTries((n) => n + 1)
        try {
          for (const band of bands.slice(0, 2)) {
            if (found) break
            found = await readBand(g, w, h, band)
            afterFound = attempt
          }
          if (!found && attempt % 4 === 0) {
            found = await readWhole(g, w, h)
            afterFound = attempt
          }
          // Con el número ya leído, se dan un par de intentos más para el vencimiento si todavía no salió.
          if (found) {
            if (!expSeen.size) for (const band of bands.slice(0, 3)) await readBand(g, w, h, band)
            if (expSeen.size || attempt - afterFound >= 3) return finish(found)
          }
        } catch {
          // Un cuadro que no se pudo leer: se intenta con el siguiente.
        }
      }
      timer = window.setTimeout(loop, 80)
    }

    void start()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      void worker?.terminate()
    }
  }, [onResult])

  return (
    <div className="rx-scan" role="dialog" aria-modal="true" aria-label="Escanear tarjeta">
      <video ref={video} className="rx-scan-video" playsInline muted />
      <div className="rx-scan-shade" aria-hidden="true">
        <div ref={frame} className={`rx-scan-frame${stage === 'leyendo' ? ' on' : ''}`}>
          <span className="rx-scan-line" />
        </div>
      </div>
      <div className="rx-scan-top">
        <button type="button" className="rx-back rx-scan-back" onClick={onClose}>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m15 5-7 7 7 7" />
          </svg>
          Regresar
        </button>
      </div>
      <div className="rx-scan-help" aria-live="polite">
        <strong>
          {stage === 'abriendo'
            ? 'Abriendo la cámara…'
            : stage === 'cargando'
              ? 'Preparando el lector…'
              : stage === 'leyendo'
                ? 'Pon el frente de tu tarjeta dentro del marco'
                : 'No se pudo escanear'}
        </strong>
        <span>
          {message ??
            (stage === 'leyendo' && blur
              ? 'Se ve borrosa: aleja un poco la tarjeta (unos 20 cm) y mantenla quieta hasta que los números se vean nítidos.'
              : stage === 'leyendo' && tries > 14
                ? 'Sigue intentando: que llene el marco, nítida, quieta y sin reflejos. También puedes escribir los datos a mano.'
                : stage === 'leyendo'
                  ? 'Ponla a unos 20 cm, quieta y con buena luz. La imagen no sale de tu teléfono.'
                  : 'Con buena luz y sin reflejos. La imagen no sale de tu teléfono.')}
        </span>
        {stage === 'leyendo' && (
          <span className="rx-scan-reading" aria-hidden="true">
            Leyendo<i>.</i>
            <i>.</i>
            <i>.</i>
          </span>
        )}
        <button type="button" className="rx-pill rx-pill-white" onClick={onClose}>
          Escribir los datos a mano
        </button>
      </div>
    </div>
  )
}
