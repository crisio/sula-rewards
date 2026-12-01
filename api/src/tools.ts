import type { Env, User } from './env'
import { asUser, ToolError } from './internal'
import { todayInHonduras } from './promotions'

// Las herramientas que Claude puede usar sobre los datos de una persona: las usa el asistente de la app
// (src/assistant.ts) y el MCP (src/mcp.ts). Cada una llama a la misma ruta de la API que usa la app, «como» esa
// persona, así que solo ve y cambia lo que ella podría. Los montos van en centavos de lempira (_cents).

export interface ToolContext {
  env: Env
  user: User
  /** Origen público de la API (para los enlaces de logos y tarjetas). */
  origin: string
}

type JsonSchema = {
  type: 'object'
  properties: Record<string, { type: 'string' | 'integer'; description: string; minimum?: number; maximum?: number }>
  required: string[]
  additionalProperties: false
}

export interface ToolSpec {
  name: string
  description: string
  inputSchema: JsonSchema
  /** Cambia datos (crear una promoción): el asistente confirma con la persona antes de usarla. */
  writes?: boolean
  run: (ctx: ToolContext, input: Record<string, unknown>) => Promise<unknown>
}

const str = (input: Record<string, unknown>, key: string) => {
  const value = input[key]
  if (typeof value !== 'string' || !value.trim()) throw new ToolError(`Falta «${key}»`)
  return value.trim()
}
const optStr = (input: Record<string, unknown>, key: string) => (typeof input[key] === 'string' && (input[key] as string).trim() ? (input[key] as string).trim() : undefined)
const get = (ctx: ToolContext, path: string) => asUser(ctx.env, ctx.user, ctx.origin, 'GET', path)
const id = (description: string) => ({ type: 'string' as const, description })

export const TOOLS: ToolSpec[] = [
  {
    name: 'mis_negocios',
    description: 'Los negocios de la persona (dueña), con su id, nombre, giro, ciudad, enlace para unirse y cuántos programas tienen.',
    inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
    run: (ctx) => get(ctx, '/businesses'),
  },
  {
    name: 'programas_del_negocio',
    description:
      'Los programas de lealtad de un negocio (sellos, puntos, cashback o gift card) con sus reglas, si están activos y cuántos clientes tiene cada uno.',
    inputSchema: { type: 'object', properties: { business_id: id('El id del negocio (de mis_negocios)') }, required: ['business_id'], additionalProperties: false },
    run: (ctx, input) => get(ctx, `/businesses/${encodeURIComponent(str(input, 'business_id'))}/programs`),
  },
  {
    name: 'resumen_programa',
    description: 'Los números de un programa: clientes, premios por canjear (sellos) y saldo total de los clientes en centavos (cashback y gift card).',
    inputSchema: { type: 'object', properties: { program_id: id('El id del programa (de programas_del_negocio)') }, required: ['program_id'], additionalProperties: false },
    run: (ctx, input) => get(ctx, `/programs/${encodeURIComponent(str(input, 'program_id'))}`),
  },
  {
    name: 'buscar_clientes',
    description:
      'Los clientes de un programa: los 50 más recientes, o los que coinciden con un nombre, un celular o un código de tarjeta. Trae lo que lleva cada uno (headline) y sus premios por canjear.',
    inputSchema: {
      type: 'object',
      properties: { program_id: id('El id del programa'), buscar: { type: 'string', description: 'Nombre, celular o código (opcional)' } },
      required: ['program_id'],
      additionalProperties: false,
    },
    run: (ctx, input) => {
      const q = optStr(input, 'buscar')
      return get(ctx, `/programs/${encodeURIComponent(str(input, 'program_id'))}/cards${q ? `?q=${encodeURIComponent(q)}` : ''}`)
    },
  },
  {
    name: 'ver_tarjeta',
    description: 'Una tarjeta de cliente vista desde caja: su nombre, celular, saldo, estado y su historial de movimientos (sellos, compras, canjes, cobros).',
    inputSchema: { type: 'object', properties: { card_id: id('El id o el código de la tarjeta (12 caracteres)') }, required: ['card_id'], additionalProperties: false },
    run: (ctx, input) => get(ctx, `/cards/${encodeURIComponent(str(input, 'card_id'))}`),
  },
  {
    name: 'actividad_reciente',
    description:
      'Lo que pasó en un negocio en los últimos días: cuántos clientes nuevos, sellos, compras (y su monto en centavos), canjes, cobros y recargas, y los clientes que más vinieron.',
    inputSchema: {
      type: 'object',
      properties: { business_id: id('El id del negocio'), dias: { type: 'integer', description: 'Cuántos días hacia atrás (1 a 90; por defecto 30)', minimum: 1, maximum: 90 } },
      required: ['business_id'],
      additionalProperties: false,
    },
    run: async (ctx, input) => {
      const businessId = str(input, 'business_id')
      const days = Math.min(90, Math.max(1, Number(input.dias) || 30))
      const business = await ctx.env.DB.prepare('SELECT id, name FROM businesses WHERE id = ? AND owner_id = ?').bind(businessId, ctx.user.id).first<{ id: string; name: string }>()
      if (!business) throw new ToolError('Ese negocio no existe o no es tuyo')
      const since = new Date(Date.now() - days * 24 * 60 * 60_000).toISOString()
      const scope = `FROM movements m JOIN cards k ON k.id = m.card_id JOIN programs p ON p.id = k.program_id
                     WHERE p.business_id = ? AND m.created_at >= ?`
      const [byKind, top] = await Promise.all([
        ctx.env.DB.prepare(`SELECT m.kind, COUNT(*) AS veces, SUM(COALESCE(m.purchase_cents, 0)) AS compras_cents ${scope} GROUP BY m.kind`)
          .bind(businessId, since)
          .all(),
        ctx.env.DB.prepare(
          `SELECT k.customer_name AS cliente, p.name AS programa, COUNT(*) AS visitas ${scope} AND m.kind IN ('sello', 'compra')
           GROUP BY k.id ORDER BY visitas DESC LIMIT 5`,
        )
          .bind(businessId, since)
          .all(),
      ])
      return { negocio: business.name, dias: days, por_tipo: byKind.results, clientes_que_mas_vinieron: top.results }
    },
  },
  {
    name: 'promociones_del_negocio',
    description: 'Las promociones de un negocio: activas, pausadas y vencidas, con su fecha de fin.',
    inputSchema: { type: 'object', properties: { business_id: id('El id del negocio') }, required: ['business_id'], additionalProperties: false },
    run: (ctx, input) => get(ctx, `/businesses/${encodeURIComponent(str(input, 'business_id'))}/promotions`),
  },
  {
    name: 'crear_promocion',
    description:
      'Publica una promoción de un negocio: la ven todos los clientes en Explorar. Úsala solo después de que la persona confirmó el título, el detalle y la fecha de fin. Máximo 5 activas por negocio.',
    writes: true,
    inputSchema: {
      type: 'object',
      properties: {
        business_id: id('El id del negocio'),
        titulo: { type: 'string', description: 'Título corto, por ejemplo «2×1 en lattes los martes» (3 a 60 letras)' },
        detalle: { type: 'string', description: 'Detalle opcional (horario, condiciones)' },
        termina_el: { type: 'string', description: 'Fecha de fin opcional, AAAA-MM-DD (hora de Honduras)' },
      },
      required: ['business_id', 'titulo'],
      additionalProperties: false,
    },
    run: (ctx, input) =>
      asUser(ctx.env, ctx.user, ctx.origin, 'POST', `/businesses/${encodeURIComponent(str(input, 'business_id'))}/promotions`, {
        title: str(input, 'titulo'),
        body: optStr(input, 'detalle'),
        ends_on: optStr(input, 'termina_el'),
      }),
  },
  {
    name: 'mis_tarjetas',
    description: 'Las tarjetas de lealtad de la persona como cliente, en todos los negocios: cuánto lleva en cada una, su estado y su código.',
    inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
    run: (ctx) => get(ctx, '/wallet'),
  },
  {
    name: 'promociones_vigentes',
    description: 'Las promociones vigentes de todos los negocios (lo que se ve en Explorar).',
    inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
    run: (ctx) => get(ctx, '/public/promotions'),
  },
]

/** Corre una herramienta y regresa el texto para Claude (JSON, o el error en español). */
export async function runTool(ctx: ToolContext, name: string, input: unknown): Promise<{ text: string; isError: boolean }> {
  const tool = TOOLS.find((t) => t.name === name)
  if (!tool) return { text: `No existe la herramienta «${name}»`, isError: true }
  try {
    const result = await tool.run(ctx, (input && typeof input === 'object' ? input : {}) as Record<string, unknown>)
    return { text: JSON.stringify(result), isError: false }
  } catch (err) {
    if (err instanceof ToolError) return { text: err.message, isError: true }
    console.error('Herramienta', name, err)
    return { text: 'No se pudo completar. Intenta de nuevo.', isError: true }
  }
}

/** Lo que el asistente y el MCP le dicen a Claude sobre la marca y los datos. */
export function instructions(env: Env) {
  const brand = env.APP_NAME || 'Sula Rewards'
  return `Eres el asistente de ${brand}, una plataforma de tarjetas de lealtad (sellos, puntos, cashback y gift cards) para comercios de Honduras y Centroamérica.
Ayudas a la persona con sus datos: si tiene negocios, a entender su programa (clientes, visitas, premios, saldos, promociones); como cliente, a ver sus tarjetas.
Reglas:
- Usa las herramientas para cada dato. Nunca inventes clientes, cifras ni fechas; si una herramienta no lo trae, dilo.
- Los montos vienen en centavos de lempira (campos _cents): divide entre 100 y escríbelos como L 1,234.50.
- Los celulares son de Honduras (+504). Las fechas, en hora de Honduras, con el mes escrito (3 de diciembre).
- No puedes sumar sellos, registrar compras, canjear ni cobrar: eso se hace en caja escaneando la tarjeta del cliente.
- Antes de crear una promoción, muestra el título, el detalle y la fecha de fin que vas a publicar y espera a que la persona confirme.
- Responde corto y claro, en español de Honduras, tratando de tú.`
}

export const today = () => todayInHonduras()
