import Anthropic from '@anthropic-ai/sdk'
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema'
import { Hono } from 'hono'
import type { AppEnv } from './env'
import { fail } from './errors'
import { instructions, runTool, today, TOOLS, type ToolContext } from './tools'

// El asistente de la app: el dueño le pregunta por sus clientes, visitas y promociones, y el cliente por sus tarjetas.
// Claude contesta con las herramientas de src/tools.ts (las mismas rutas de la API, con los permisos de la persona).
// El ciclo de herramientas corre aquí, en el Worker, con el tool runner del SDK de Anthropic.

export const ASSISTANT_MODEL = 'claude-opus-5-5'
const MAX_TURNS = 30
const MAX_CHARS = 4000

type ChatMessage = { role: 'user' | 'assistant'; content: string }

function parseMessages(body: unknown): ChatMessage[] {
  const list = (body as { messages?: unknown })?.messages
  if (!Array.isArray(list) || list.length === 0) fail(400, 'Escribe tu pregunta')
  const messages = list.slice(-MAX_TURNS).map((m) => {
    const role = (m as ChatMessage)?.role
    const content = (m as ChatMessage)?.content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || !content.trim()) fail(400, 'Mensaje inválido')
    return { role, content: content.slice(0, MAX_CHARS) }
  })
  // La conversación empieza y termina con la persona.
  while (messages.length && messages[0].role !== 'user') messages.shift()
  if (!messages.length || messages[messages.length - 1].role !== 'user') fail(400, 'Escribe tu pregunta')
  return messages
}

export const assistantRoutes = new Hono<AppEnv>()

assistantRoutes.post('/', async (c) => {
  if (!c.env.ANTHROPIC_API_KEY) fail(503, 'El asistente todavía no está configurado.')
  const messages = parseMessages(await c.req.json().catch(() => null))
  const ctx: ToolContext = { env: c.env, user: c.var.user, origin: new URL(c.req.url).origin }
  const used: string[] = []

  const tools = TOOLS.map((tool) =>
    betaTool({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
      run: async (input) => {
        used.push(tool.name)
        const result = await runTool(ctx, tool.name, input)
        // El error va como texto: Claude se lo explica a la persona en vez de cortar la conversación.
        return result.isError ? `Error: ${result.text}` : result.text
      },
    }),
  )

  const client = new Anthropic({ apiKey: c.env.ANTHROPIC_API_KEY })
  try {
    const final = await client.beta.messages.toolRunner({
      model: ASSISTANT_MODEL,
      max_tokens: 16000,
      max_iterations: 8,
      thread: false,
      // Respuestas de chat: esfuerzo bajo para que conteste rápido.
      output_config: { effort: 'low' },
      // Si el modelo declina por sus filtros de seguridad, la API reintenta con el modelo de respaldo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [
        { type: 'text', text: instructions(c.env), cache_control: { type: 'ephemeral' } },
        { type: 'text', text: `Hoy es ${today()} (Honduras). Te escribe ${c.var.user.full_name || 'la persona'}.` },
      ],
      tools,
      messages,
    })
    if (final.stop_reason === 'refusal') return c.json({ reply: 'No puedo ayudarte con eso. Pregúntame por tus clientes, tarjetas o promociones.', tools: used })
    const reply = final.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim()
    return c.json({ reply: reply || 'Listo.', tools: used })
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) fail(429, 'El asistente está muy ocupado. Intenta en un minuto.')
    if (err instanceof Anthropic.APIError) {
      console.error('Asistente', err.status, err.message)
      fail(502, 'El asistente no está disponible ahora. Intenta de nuevo.')
    }
    throw err
  }
})
