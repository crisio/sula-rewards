import type { Hono } from 'hono'
import type { AppEnv, Env, User } from './env'

// Llamadas internas a la propia API «como» un usuario: el asistente y el MCP usan las mismas rutas que la app, con
// los mismos permisos (solo ven y cambian lo que ese usuario podría). INTERNAL_USER va en el env de la llamada interna,
// nunca en una petición de afuera (ver requireUser).
let app: Hono<AppEnv> | null = null

export function registerApp(instance: Hono<AppEnv>) {
  app = instance
}

/** Error de una herramienta: el mensaje (en español) se le muestra a Claude, que se lo explica a la persona. */
export class ToolError extends Error {}

export async function asUser<T = unknown>(env: Env, user: User, origin: string, method: string, path: string, body?: unknown): Promise<T> {
  if (!app) throw new Error('La API no está registrada')
  const res = await app.request(
    origin + path,
    { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) },
    { ...env, INTERNAL_USER: user },
  )
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok) throw new ToolError(data?.error ?? `Error ${res.status}`)
  return data as T
}
