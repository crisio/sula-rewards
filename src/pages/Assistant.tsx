import { useEffect, useRef, useState, type FormEvent } from 'react'
import PanelBar from '../components/PanelBar'
import { BRAND } from '../brand'
import { api } from '../lib/api'

type Message = { role: 'user' | 'assistant'; content: string }

const SUGGESTIONS = [
  '¿Cómo le fue a mi negocio este mes?',
  '¿Quiénes son mis clientes que más vienen?',
  '¿Cuántos premios hay por canjear?',
  'Propón una promoción para traer clientes los lunes',
]

// La conversación se guarda en esta pestaña (no en el servidor): al cerrarla se pierde.
const KEY = 'asistente'
const load = (): Message[] => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Message[]
  } catch {
    return []
  }
}

/** El asistente de Claude: contesta con los datos del negocio (src/assistant.ts en la API). */
export default function Assistant() {
  const [messages, setMessages] = useState<Message[]>(load)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(messages))
    } catch {
      /* sin almacenamiento: solo no se recuerda */
    }
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  async function send(question: string) {
    const q = question.trim()
    if (!q || busy) return
    const next: Message[] = [...messages, { role: 'user', content: q }]
    setMessages(next)
    setText('')
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ reply: string }>('/assistant', { method: 'POST', json: { messages: next } })
      setMessages([...next, { role: 'assistant', content: res.reply }])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page narrow">
      <PanelBar back="/panel" title="Panel" />
      <div className="stack">
        <div className="stack" style={{ gap: 4 }}>
          <h1 style={{ fontSize: 30 }}>Asistente</h1>
          <p className="muted" style={{ margin: 0 }}>
            Pregúntale por tus clientes, sus visitas, premios y promociones de {BRAND.name}. Contesta con tus datos, con Claude.
          </p>
        </div>

        {messages.length === 0 && (
          <div className="chips">
            {SUGGESTIONS.map((s) => (
              <button key={s} className="chip chip-light" onClick={() => void send(s)}>
                {s}
              </button>
            ))}
          </div>
        )}

        <div className="stack" style={{ gap: 12 }}>
          {messages.map((m, i) => (
            <div key={i} className={`bubble bubble-${m.role}`}>
              {m.content}
            </div>
          ))}
          {busy && <div className="bubble bubble-assistant muted">Pensando…</div>}
          <div ref={end} />
        </div>

        {error && <p className="notice notice-error">{error}</p>}

        <form
          className="row"
          style={{ flexWrap: 'nowrap' }}
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            void send(text)
          }}
        >
          <input
            className="input"
            style={{ flex: 1 }}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escribe tu pregunta"
            aria-label="Tu pregunta"
            maxLength={2000}
          />
          <button className="btn btn-primary" disabled={busy || !text.trim()}>
            Enviar
          </button>
        </form>
        {messages.length > 0 && (
          <button className="btn btn-ghost" style={{ alignSelf: 'start' }} onClick={() => setMessages([])} disabled={busy}>
            Empezar otra conversación
          </button>
        )}
      </div>
    </main>
  )
}
