import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useApi } from '../lib/useApi'

/** El asistente en la app y el MCP para usar el programa desde Claude (claude.ai o Claude Code). */
export default function ClaudeConnect() {
  const config = useApi<{ assistant?: boolean }>('/auth/config')
  const status = useApi<{ active: boolean; created_at: string | null; last_used_at: string | null }>('/me/mcp')
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  async function create() {
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ url: string }>('/me/mcp', { method: 'POST' })
      setUrl(res.url)
      setCopied(false)
      void status.reload()
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  async function revoke() {
    setBusy(true)
    try {
      await api('/me/mcp', { method: 'DELETE' })
      setUrl(null)
      void status.reload()
    } catch (err) {
      setError((err as Error).message)
    }
    setBusy(false)
  }

  return (
    <div className="panel stack">
      <h2>Claude</h2>
      {config.data?.assistant && (
        <Link className="btn btn-primary btn-block" to="/panel/asistente">
          Pregúntale al asistente
        </Link>
      )}
      <div className="stack" style={{ gap: 6 }}>
        <strong>Usa tu programa desde Claude</strong>
        <p className="muted small" style={{ margin: 0 }}>
          Genera tu enlace y agrégalo en Claude como conector (Configuración → Conectores → Agregar conector personalizado). Claude podrá
          consultar tus clientes, visitas y promociones, y publicar promociones con tu permiso. No lo compartas: da acceso a tus datos.
        </p>
      </div>
      {url && (
        <div className="stack" style={{ gap: 8 }}>
          <code className="input" style={{ overflowWrap: 'anywhere', fontSize: 13 }}>
            {url}
          </code>
          <p className="muted small" style={{ margin: 0 }}>
            Cópialo ahora: por seguridad no se vuelve a mostrar.
          </p>
          <button className="btn" onClick={() => void navigator.clipboard?.writeText(url).then(() => setCopied(true))}>
            {copied ? 'Copiado' : 'Copiar enlace'}
          </button>
        </div>
      )}
      {error && <p className="notice notice-error">{error}</p>}
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => void create()}>
          {status.data?.active ? 'Generar otro enlace' : 'Generar mi enlace para Claude'}
        </button>
        {status.data?.active && (
          <button className="btn btn-ghost" disabled={busy} onClick={() => void revoke()}>
            Desconectar
          </button>
        )}
      </div>
      {status.data?.active && !url && (
        <p className="muted small" style={{ margin: 0 }}>
          Tienes un enlace activo{status.data.last_used_at ? `; Claude lo usó el ${new Date(status.data.last_used_at).toLocaleDateString('es-HN')}` : ''}. Si
          generas otro, el anterior deja de servir.
        </p>
      )}
    </div>
  )
}
