import { Hono } from 'hono'
import type { AppEnv, User } from './env'
import { USER_COLUMNS } from './env'
import { randomToken, sha256 } from './crypto'
import { instructions, runTool, TOOLS, type ToolContext } from './tools'

// MCP del programa: cada persona genera en el panel su URL secreta (/mcp/<llave>) y la agrega en Claude como conector.
// Claude ve las mismas herramientas que el asistente de la app (src/tools.ts), con los permisos de esa persona.
// Transporte «Streamable HTTP» sin estado: cada POST trae un mensaje JSON-RPC (o un lote) y se contesta en JSON.

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

type RpcRequest = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> }

const rpcError = (id: RpcRequest['id'], code: number, message: string) => ({ jsonrpc: '2.0' as const, id: id ?? null, error: { code, message } })

/** La URL del MCP de la persona: se crea una nueva (la anterior deja de servir) o se borra. */
export const mcpKeyRoutes = new Hono<AppEnv>()

mcpKeyRoutes.get('/', async (c) => {
  const row = await c.env.DB.prepare('SELECT created_at, last_used_at FROM mcp_keys WHERE user_id = ?').bind(c.var.user.id).first()
  return c.json({ active: Boolean(row), created_at: row?.created_at ?? null, last_used_at: row?.last_used_at ?? null })
})

mcpKeyRoutes.post('/', async (c) => {
  const key = randomToken()
  await c.env.DB.prepare(
    `INSERT INTO mcp_keys (key_hash, user_id) VALUES (?, ?)
     ON CONFLICT (user_id) DO UPDATE SET key_hash = excluded.key_hash, created_at = excluded.created_at, last_used_at = NULL`,
  )
    .bind(await sha256(key), c.var.user.id)
    .run()
  return c.json({ url: `${new URL(c.req.url).origin}/mcp/${key}` }, 201)
})

mcpKeyRoutes.delete('/', async (c) => {
  await c.env.DB.prepare('DELETE FROM mcp_keys WHERE user_id = ?').bind(c.var.user.id).run()
  return c.json({ ok: true })
})

export const mcpRoutes = new Hono<AppEnv>()

// Sin flujo SSE: el servidor no manda mensajes por su cuenta.
mcpRoutes.get('/:key', (c) => c.body(null, 405, { Allow: 'POST' }))
mcpRoutes.delete('/:key', (c) => c.body(null, 405, { Allow: 'POST' }))

mcpRoutes.post('/:key', async (c) => {
  const user = await c.env.DB.prepare(
    `SELECT ${USER_COLUMNS.split(', ').map((col) => `u.${col}`).join(', ')}
     FROM mcp_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = ?`,
  )
    .bind(await sha256(c.req.param('key')))
    .first<User>()
  if (!user) return c.json(rpcError(null, -32001, 'Esta URL del MCP ya no sirve. Genera otra en el panel.'), 401)
  c.executionCtx.waitUntil(
    c.env.DB.prepare('UPDATE mcp_keys SET last_used_at = ? WHERE user_id = ?').bind(new Date().toISOString(), user.id).run(),
  )

  const body = await c.req.json().catch(() => undefined)
  if (body === undefined) return c.json(rpcError(null, -32700, 'JSON inválido'), 400)
  const ctx: ToolContext = { env: c.env, user, origin: new URL(c.req.url).origin }
  const batch = Array.isArray(body)
  const replies = (await Promise.all((batch ? body : [body]).map((msg) => handle(ctx, msg as RpcRequest)))).filter((r) => r !== null)
  // Solo notificaciones o respuestas: no hay nada que contestar.
  if (!replies.length) return c.body(null, 202)
  return c.json(batch ? replies : replies[0])
})

async function handle(ctx: ToolContext, msg: RpcRequest) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return msg && 'id' in msg ? rpcError(msg.id, -32600, 'Petición inválida') : null
  const isNotification = msg.id === undefined
  const reply = (result: unknown) => (isNotification ? null : { jsonrpc: '2.0' as const, id: msg.id, result })

  switch (msg.method) {
    case 'initialize': {
      const asked = typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : ''
      return reply({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: ctx.env.APP_NAME || 'Sula Rewards', version: '1.0.0' },
        instructions: instructions(ctx.env),
      })
    }
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({
        tools: TOOLS.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: { readOnlyHint: !tool.writes, destructiveHint: false, openWorldHint: false },
        })),
      })
    case 'tools/call': {
      const name = typeof msg.params?.name === 'string' ? msg.params.name : ''
      if (!TOOLS.some((t) => t.name === name)) return isNotification ? null : rpcError(msg.id, -32602, `No existe la herramienta «${name}»`)
      const result = await runTool(ctx, name, msg.params?.arguments ?? {})
      return reply({ content: [{ type: 'text', text: result.text }], isError: result.isError })
    }
    default:
      // notifications/initialized y otras notificaciones: no se contestan.
      if (isNotification) return null
      return rpcError(msg.id, -32601, `Método no soportado: ${msg.method}`)
  }
}
