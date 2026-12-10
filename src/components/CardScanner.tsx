// Escanear la tarjeta con la cámara: el número y el vencimiento se reconocen en el mismo teléfono con PaddleOCR
// (src/lib/cardOcr.ts), y mientras lee se ve encima de la tarjeta lo que va reconociendo. La imagen nunca sale del
// teléfono. Un número vale si cumple el dígito de control (Luhn); el CVV no se lee: lo escribe la persona.
import { useEffect, useRef, useState } from 'react'
import { type Box, type ReadChar, cropRgba, loadCardOcr } from '../lib/cardOcr'
import { brandOf, luhn } from './CardCheckout'

export interface ScannedCard {
  number: string
  exp: string | null
}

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
  for (const t of text.split(/\s+/).reverse()) {
    const m = t.match(/^(0[1-9]|1[0-2])[17]?(\d{2})$/)
    if (m && fits(m[2])) return `${m[1]}/${m[2]}`
  }
  return null
}

/** Si los dígitos tienen el largo de una tarjeta (16, o 15 en Amex) y empiezan como una. */
function fits(n: string) {
  return brandOf(n) === 'amex' ? n.length === 15 : n.length === 16 && /^[2-6]/.test(n)
}

export interface NumberRead {
  number: string
  /** Salió tal cual, sin corregir ningún dígito. */
  exact: boolean
  /** La confianza más baja del lector entre los dígitos. */
  minP: number
}

/** El número de tarjeta en una línea leída. Si no cumple el dígito de control por un dígito dudoso, se prueba con la
 * segunda opción del lector en los dígitos menos seguros; vale solo si una sola corrección lo arregla. */
export function numberFrom(chars: ReadChar[]): NumberRead | null {
  const ds = chars.filter((c) => /\d/.test(c.ch))
  const digits = ds.map((c) => c.ch).join('')
  const minP = ds.reduce((m, c) => Math.min(m, c.p), 1)
  if (fits(digits) && luhn(digits)) return { number: digits, exact: true, minP }
  const byDoubt = ds.map((c, i) => ({ i, p: c.p })).sort((a, b) => a.p - b.p)
  const fixes = new Set<string>()
  // Un dígito de más (el lector partió uno en dos): se quita uno de los menos seguros.
  if (digits.length === 17 || (digits.length === 16 && brandOf(digits) === 'amex')) {
    for (const { i } of byDoubt.slice(0, 3)) {
      const n = digits.slice(0, i) + digits.slice(i + 1)
      if (fits(n) && luhn(n)) fixes.add(n)
    }
  }
  // Un dígito dudoso: su segunda opción.
  if (fits(digits)) {
    for (const { i } of byDoubt.slice(0, 4)) {
      const alt = ds[i].alt
      if (!alt || !/\d/.test(alt)) continue
      const n = digits.slice(0, i) + alt + digits.slice(i + 1)
      if (luhn(n)) fixes.add(n)
    }
  }
  if (fixes.size === 1) return { number: [...fixes][0], exact: false, minP }
  return null
}

/** Qué tan nítida se ve la imagen: el borde fuerte típico (el 1 % más marcado de los cambios entre puntos vecinos), con
 * el contraste estirado. Una tarjeta enfocada da más de 35; una muy borrosa, menos de 18. */
function sharpness(data: Uint8ClampedArray, w: number, h: number): number {
  const n = w * h
  const g = new Float32Array(n)
  const hist = new Uint32Array(256)
  for (let i = 0; i < n; i++) hist[(g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) | 0]++
  let lo = 0
  let hi = 255
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < n * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < n * 0.01; hi--);
  const k = 255 / Math.max(1, hi - lo)
  const edges = new Uint32Array(256)
  let count = 0
  for (let y = 0; y < h; y += 2)
    for (let x = 0, i = y * w; x < w - 1; x++, i++) {
      edges[Math.min(255, Math.abs(g[i + 1] - g[i]) * k) | 0]++
      count++
    }
  let v = 255
  for (let acc = 0; v > 0 && (acc += edges[v]) < count * 0.01; v--);
  return v
}

/** Junta en una sola línea los pedazos que van en la misma fila y casi pegados (el número suele salir en 4 grupos). */
export function mergeRows(boxes: Box[]): Box[] {
  const rows: Box[] = []
  for (const b of [...boxes].sort((a, c) => a.x - c.x)) {
    const row = rows.find((r) => {
      const overlap = Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y)
      const gap = b.x - (r.x + r.w)
      return overlap > Math.min(r.h, b.h) * 0.5 && gap < Math.max(r.h, b.h) * 2.5
    })
    if (!row) {
      rows.push({ ...b })
      continue
    }
    const x1 = Math.max(row.x + row.w, b.x + b.w)
    const y1 = Math.max(row.y + row.h, b.y + b.h)
    row.x = Math.min(row.x, b.x)
    row.y = Math.min(row.y, b.y)
    row.w = x1 - row.x
    row.h = y1 - row.y
  }
  return rows.sort((a, b) => a.y - b.y)
}

type Stage = 'abriendo' | 'cargando' | 'leyendo' | 'error'

/** Lo que se dibuja encima de la tarjeta: cada línea encontrada y lo que se leyó en ella (en fracción del marco). */
interface Seen {
  box: Box
  text: string
  kind: 'numero' | 'fecha' | 'otro'
}

export default function CardScanner({ onResult, onClose }: { onResult: (card: ScannedCard) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage>('abriendo')
  const [message, setMessage] = useState<string | null>(null)
  const [seen, setSeen] = useState<Seen[]>([])
  const [blur, setBlur] = useState(false)
  const [found, setFound] = useState<ScannedCard | null>(null)
  const done = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer = 0
    let stopped = false
    let blurRun = 0
    let frames = 0
    const canvas = document.createElement('canvas')
    // Cuántas veces salió cada número y cada vencimiento.
    const numbers = new Map<string, number>()
    const exps = new Map<string, number>()
    let confirmed: string | null = null
    let confirmedAt = 0

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStage('error')
        setMessage('Este navegador no deja usar la cámara. Escribe los datos a mano.')
        return
      }
      const ocrReady = loadCardOcr()
      ocrReady.catch(() => undefined)
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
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
      try {
        await ocrReady
      } catch {
        setStage('error')
        setMessage('No se pudo preparar el lector. Revisa tu conexión o escribe los datos a mano.')
        return
      }
      if (stopped) return
      setStage('leyendo')
      void loop()
    }

    function count(map: Map<string, number>, key: string, by = 1) {
      const n = (map.get(key) ?? 0) + by
      map.set(key, n)
      return n
    }

    function best(map: Map<string, number>) {
      let top: string | null = null
      let n = 0
      for (const [k, c] of map) if (c > n) (top = k), (n = c)
      return top
    }

    function finish() {
      if (done.current || stopped || !confirmed) return
      done.current = true
      onResult({ number: confirmed, exp: best(exps) })
    }

    async function loop() {
      if (stopped || done.current) return
      const ocr = await loadCardOcr()
      const v = video.current
      const f = frame.current
      if (v && f && v.videoWidth) {
        // Lo que queda dentro del marco, con un poco de margen (el video se muestra con object-fit: cover).
        const vr = v.getBoundingClientRect()
        const fr = f.getBoundingClientRect()
        const scale = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight)
        const offX = (v.videoWidth * scale - vr.width) / 2
        const offY = (v.videoHeight * scale - vr.height) / 2
        const pad = 0.06
        const sx = Math.max(0, (fr.left - vr.left + offX - fr.width * pad) / scale)
        const sy = Math.max(0, (fr.top - vr.top + offY - fr.height * pad) / scale)
        const sw = Math.min(v.videoWidth - sx, (fr.width * (1 + 2 * pad)) / scale)
        const sh = Math.min(v.videoHeight - sy, (fr.height * (1 + 2 * pad)) / scale)
        const k = Math.min(1, 960 / sw)
        const w = (canvas.width = Math.max(1, Math.round(sw * k)))
        const h = (canvas.height = Math.max(1, Math.round(sh * k)))
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h)
        const img = ctx.getImageData(0, 0, w, h)
        frames++
        blurRun = sharpness(img.data, w, h) < 18 ? blurRun + 1 : 0
        setBlur(blurRun >= 4)
        try {
          const boxes = mergeRows(await ocr.detect(img)).filter((b) => b.w > w * 0.08 && b.h > h * 0.03)
          // Del medio para abajo van el número (una línea larga: se lee solo como dígitos) y el vencimiento.
          const lines: Seen[] = []
          for (const b of boxes) {
            if (b.y + b.h / 2 < h * 0.35) continue
            const box = { x: b.x - b.h * 0.6, y: b.y, w: b.w + b.h * 1.2, h: b.h }
            const chars = await ocr.read(cropRgba(img, box), true)
            const text = chars
              .map((c) => c.ch)
              .join('')
              .trim()
            if (!text) continue
            const inFrame = {
              x: (box.x / w) * (1 + 2 * pad) - pad,
              y: (box.y / h) * (1 + 2 * pad) - pad,
              w: (box.w / w) * (1 + 2 * pad),
              h: (box.h / h) * (1 + 2 * pad),
            }
            const read = b.w > w * 0.4 ? numberFrom(chars) : null
            if (read) {
              // Se confirma con el número tal cual y el lector seguro, o cuando sale igual en dos cuadros.
              const times = count(numbers, read.number, read.exact ? 1 : 0.5)
              if (!confirmed && ((read.exact && read.minP > 0.8) || times >= 2)) {
                confirmed = read.number
                confirmedAt = frames
                navigator.vibrate?.(60)
              }
              lines.push({ box: inFrame, text: groupNumber(read.number), kind: 'numero' })
              continue
            }
            const exp = expOf(text, text.replace(/\D/g, '').length < 12)
            if (exp) count(exps, exp)
            lines.push({ box: inFrame, text: exp ?? text, kind: exp ? 'fecha' : 'otro' })
          }
          if (!stopped) setSeen(lines)
          if (confirmed && !stopped) setFound({ number: confirmed, exp: best(exps) })
          // Con el número ya seguro, unos cuadros más para el vencimiento si todavía no salió; luego se ve un momento
          // lo leído antes de pasar al formulario.
          if (confirmed && (exps.size > 0 || frames - confirmedAt >= 4)) {
            setFound({ number: confirmed, exp: best(exps) })
            timer = window.setTimeout(finish, 700)
            return
          }
        } catch {
          // Un cuadro que no se pudo leer: se sigue con el siguiente.
        }
      }
      timer = window.setTimeout(loop, 30)
    }

    void start()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onResult])

  return (
    <div className="rx-scan" role="dialog" aria-modal="true" aria-label="Escanear tarjeta">
      <video ref={video} className="rx-scan-video" playsInline muted />
      <div className="rx-scan-shade" aria-hidden="true">
        <div ref={frame} className={`rx-scan-frame${stage === 'leyendo' ? ' on' : ''}${found ? ' ok' : ''}`}>
          {stage === 'leyendo' && !seen.length && <span className="rx-scan-line" />}
          {seen.map((s, i) => (
            <span
              key={i}
              className={`rx-scan-box ${s.kind}`}
              style={{ left: `${s.box.x * 100}%`, top: `${s.box.y * 100}%`, width: `${s.box.w * 100}%`, height: `${s.box.h * 100}%` }}
            >
              <b>{s.text}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="rx-scan-top">
        <button type="button" className="rx-back rx-scan-back" onClick={onClose}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 5-7 7 7 7" />
          </svg>
          Regresar
        </button>
      </div>
      <div className="rx-scan-help" aria-live="polite">
        <strong>
          {found
            ? '¡Listo! Leímos tu tarjeta'
            : stage === 'abriendo'
              ? 'Abriendo la cámara…'
              : stage === 'cargando'
                ? 'Preparando el lector…'
                : stage === 'leyendo'
                  ? 'Pon el frente de tu tarjeta dentro del marco'
                  : 'No se pudo escanear'}
        </strong>
        <span className={found ? 'rx-scan-result' : undefined}>
          {found
            ? `${groupNumber(found.number)}${found.exp ? `, vence ${found.exp}` : ''}`
            : (message ??
              (stage === 'cargando'
                ? 'La primera vez se baja el lector (unos segundos); después queda en tu teléfono.'
                : stage === 'leyendo' && blur
                  ? 'Se ve borrosa: aleja un poco la tarjeta (unos 20 cm) y mantenla quieta hasta que los números se vean nítidos.'
                  : stage === 'leyendo'
                    ? 'Ponla a unos 20 cm, quieta y con buena luz. La imagen no sale de tu teléfono.'
                    : 'Con buena luz y sin reflejos. La imagen no sale de tu teléfono.'))}
        </span>
        <button type="button" className="rx-pill rx-pill-white" onClick={onClose}>
          Escribir los datos a mano
        </button>
      </div>
    </div>
  )
}

function groupNumber(n: string) {
  return n.length === 15 ? `${n.slice(0, 4)} ${n.slice(4, 10)} ${n.slice(10)}` : n.replace(/(\d{4})(?=\d)/g, '$1 ')
}
