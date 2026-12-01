import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from './api'

/**
 * Carga `path` de la API (null = todavía no). `reload` vuelve a pedirlo; `setData` para actualizar al instante.
 * Al cambiar `path` se conservan los datos anteriores hasta que llegan los nuevos (`loading` dice si está pidiendo).
 * `status` es el código HTTP del último error (403, 404…), o null.
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<number | null>(null)
  const [loading, setLoading] = useState(Boolean(path))

  const reload = useCallback(async () => {
    if (!path) return
    setLoading(true)
    try {
      setData(await api<T>(path))
      setError(null)
      setStatus(null)
    } catch (err) {
      setError((err as Error).message)
      setStatus(err instanceof ApiError ? err.status : null)
    }
    setLoading(false)
  }, [path])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, error, status, loading, reload, setData }
}
