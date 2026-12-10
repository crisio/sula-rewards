// Escanear la tarjeta con la cámara: el número (y el vencimiento, si se lee) se reconocen en el mismo teléfono con
// Tesseract (OCR en WebAssembly), que se baja de nuestra propia web (/ocr/, vite.config.ts). La imagen de la tarjeta
// nunca sale del teléfono.
// Un número vale si cumple el dígito de control (Luhn); el CVV no se lee: lo escribe la persona.
import { useEffect, useRef, useState } from 'react'
import { brandOf, luhn } from './CardCheckout'

export interface ScannedCard {
  number: string
  exp: string | null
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
export function parseCardText(text: string): ScannedCard | null {
  const exp = text.match(/\b(0[1-9]|1[0-2])\s*[/\-]\s*(\d{2})\b/)
  const rest = exp ? text.replace(exp[0], ' ') : text
  let number: string | null = null
  for (const line of rest.split('\n')) {
    number = findNumber(line.replace(/\D/g, ''))
    if (number) break
  }
  number ??= findNumber(rest.replace(/\D/g, ''))
  if (!number) return null
  return { number, exp: exp ? `${exp[1]}/${exp[2]}` : null }
}

type Stage = 'abriendo' | 'cargando' | 'leyendo' | 'error'

export default function CardScanner({ onResult, onClose }: { onResult: (card: ScannedCard) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [stage, setStage] = useState<Stage>('abriendo')
  const [message, setMessage] = useState<string | null>(null)
  const done = useRef(false)

  useEffect(() => {
    let stream: MediaStream | null = null
    let worker: { recognize: (c: HTMLCanvasElement) => Promise<{ data: { text: string } }>; terminate: () => Promise<unknown> } | null = null
    let timer = 0
    let attempt = 0
    const seen = new Set<string>()
    let stopped = false
    const canvas = document.createElement('canvas')

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStage('error')
        setMessage('Este navegador no deja usar la cámara. Escribe los datos a mano.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      } catch {
        setStage('error')
        setMessage('No pudimos abrir la cámara. Revisa el permiso de cámara del navegador o escribe los datos a mano.')
        return
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop())
      const v = video.current!
      v.srcObject = stream
      await v.play().catch(() => undefined)
      setStage('cargando')
      // El lector se baja la primera vez (unos segundos) y luego queda en el teléfono.
      const { createWorker, PSM } = await import('tesseract.js')
      const ocr = `${import.meta.env.BASE_URL}ocr/`
      const w = await createWorker('eng', 1, { workerPath: `${ocr}worker.min.js`, corePath: ocr, langPath: ocr, gzip: true, workerBlobURL: false })
      await w.setParameters({ tessedit_char_whitelist: '0123456789/ ', tessedit_pageseg_mode: PSM.SPARSE_TEXT })
      if (stopped) return void w.terminate()
      worker = w as unknown as typeof worker
      setStage('leyendo')
      loop()
    }

    async function loop() {
      if (stopped || done.current || !worker) return
      const v = video.current
      const f = frame.current
      if (v && f && v.videoWidth) {
        // Se recorta lo que queda dentro del marco (el video se muestra con object-fit: cover).
        const vr = v.getBoundingClientRect()
        const fr = f.getBoundingClientRect()
        const scale = Math.max(vr.width / v.videoWidth, vr.height / v.videoHeight)
        const offX = (v.videoWidth * scale - vr.width) / 2
        const offY = (v.videoHeight * scale - vr.height) / 2
        // Una vez el marco justo y otra con margen, por si la tarjeta quedó un poco fuera.
        const pad = attempt++ % 2 === 0 ? 0 : 0.2
        const sx = Math.max(0, (fr.left - vr.left + offX - fr.width * pad) / scale)
        const sy = Math.max(0, (fr.top - vr.top + offY - fr.height * pad) / scale)
        const sw = Math.min(v.videoWidth - sx, (fr.width * (1 + 2 * pad)) / scale)
        const sh = Math.min(v.videoHeight - sy, (fr.height * (1 + 2 * pad)) / scale)
        canvas.width = Math.round(sw)
        canvas.height = Math.round(sh)
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.filter = 'grayscale(1) contrast(1.6)'
        ctx.drawImage(v, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
        try {
          const { data } = await worker.recognize(canvas)
          const card = parseCardText(data.text)
          // Se acepta cuando dos lecturas dan el mismo número (así no se cuela una lectura equivocada).
          const confirmed = card !== null && seen.has(card.number)
          if (card) seen.add(card.number)
          if (card && confirmed && !done.current && !stopped) {
            done.current = true
            navigator.vibrate?.(60)
            onResult(card)
            return
          }
        } catch {
          // Un cuadro que no se pudo leer: se intenta con el siguiente.
        }
      }
      timer = window.setTimeout(loop, 350)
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
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 5-7 7 7 7" />
          </svg>
          Regresar
        </button>
      </div>
      <div className="rx-scan-help" aria-live="polite">
        <strong>
          {stage === 'abriendo' ? 'Abriendo la cámara…' : stage === 'cargando' ? 'Preparando el lector…' : stage === 'leyendo' ? 'Pon el frente de tu tarjeta dentro del marco' : 'No se pudo escanear'}
        </strong>
        <span>{message ?? 'Con buena luz y sin reflejos. La imagen no sale de tu teléfono.'}</span>
        <button type="button" className="rx-pill rx-pill-white" onClick={onClose}>
          Escribir los datos a mano
        </button>
      </div>
    </div>
  )
}
