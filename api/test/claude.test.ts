import { afterEach, describe, expect, it, vi } from 'vitest'
import { call, login, setupProgram } from './helpers'

const KEY = { ANTHROPIC_API_KEY: 'sk-ant-prueba' }

/** Respuesta de la API de mensajes de Anthropic (lo mínimo que lee el SDK). */
const message = (content: unknown[], stop_reason: string) =>
  new Response(
    JSON.stringify({
      id: `msg_${Math.random()}`,
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content,
      stop_reason,
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 5 },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json', 'request-id': 'req_prueba' } },
  )

afterEach(() => vi.unstubAllGlobals())

describe('asistente de Claude (POST /assistant)', () => {
  it('sin ANTHROPIC_API_KEY no está disponible y /auth/config lo dice', async () => {
    const token = await login('asistente-off@test.hn')
    expect((await call('/assistant', { method: 'POST', token, json: { messages: [{ role: 'user', content: 'Hola' }] } })).status).toBe(503)
    expect((await call('/auth/config', { env: KEY })).data.assistant).toBe(true)
  })

  it('usa las herramientas con los datos de la persona y contesta', async () => {
    const { token, business } = await setupProgram('asistente@test.hn', { type: 'sellos', name: 'Sellos', stamps_goal: 8, reward: 'Café gratis' })
    const requests: any[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const req = new Request(input, init)
        expect(req.url).toContain('api.anthropic.com/v1/messages')
        const body = await req.json<any>()
        requests.push(body)
        if (requests.length === 1) return message([{ type: 'tool_use', id: 'toolu_1', name: 'mis_negocios', input: {} }], 'tool_use')
        return message([{ type: 'text', text: 'Tienes un negocio: Negocio de asistente@test.hn.' }], 'end_turn')
      }),
    )

    const res = await call('/assistant', { method: 'POST', token, env: KEY, json: { messages: [{ role: 'user', content: '¿Cuántos negocios tengo?' }] } })
    expect(res.status).toBe(200)
    expect(res.data).toEqual({ reply: 'Tienes un negocio: Negocio de asistente@test.hn.', tools: ['mis_negocios'] })

    // La primera petición lleva el modelo, las herramientas y las instrucciones; la segunda, el resultado de la herramienta.
    expect(requests[0].model).toBe('claude-opus-5-5')
    expect(requests[0].tools.map((t: { name: string }) => t.name)).toContain('crear_promocion')
    const toolResult = requests[1].messages.at(-1).content[0]
    expect(toolResult.type).toBe('tool_result')
    expect(JSON.stringify(toolResult.content)).toContain(business.id)
  })

  it('valida la conversación', async () => {
    const token = await login('asistente-mal@test.hn')
    expect((await call('/assistant', { method: 'POST', token, env: KEY, json: { messages: [] } })).status).toBe(400)
    expect((await call('/assistant', { method: 'POST', token, env: KEY, json: { messages: [{ role: 'assistant', content: 'Hola' }] } })).status).toBe(400)
    expect((await call('/assistant', { method: 'POST', env: KEY, json: { messages: [{ role: 'user', content: 'Hola' }] } })).status).toBe(401)
  })
})

describe('MCP (POST /mcp/<llave>)', () => {
  const rpc = (url: string, body: unknown) => call(new URL(url).pathname, { method: 'POST', json: body })

  it('se conecta, lista y usa las herramientas con los permisos de la persona', async () => {
    const { token, business } = await setupProgram('mcp@test.hn', { type: 'puntos', name: 'Puntos', points_per_100: 10, reward_points: 100, reward: 'Postre' })
    expect((await call('/me/mcp', { token })).data.active).toBe(false)
    const created = await call('/me/mcp', { method: 'POST', token })
    expect(created.status).toBe(201)
    const url = created.data.url as string
    expect(url).toMatch(/\/mcp\/[\w-]+$/)

    const init = await rpc(url, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prueba', version: '1' } } })
    expect(init.data.result.protocolVersion).toBe('2025-06-18')
    expect(init.data.result.capabilities.tools).toBeDefined()
    expect((await rpc(url, { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202)

    const list = await rpc(url, { jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const names = list.data.result.tools.map((t: { name: string }) => t.name)
    expect(names).toEqual(expect.arrayContaining(['mis_negocios', 'buscar_clientes', 'crear_promocion']))

    const mine = await rpc(url, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mis_negocios', arguments: {} } })
    expect(mine.data.result.isError).toBe(false)
    expect(JSON.parse(mine.data.result.content[0].text)[0].id).toBe(business.id)

    const promo = await rpc(url, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'crear_promocion', arguments: { business_id: business.id, titulo: 'Postre gratis los lunes' } },
    })
    expect(promo.data.result.isError).toBe(false)
    expect((await call(`/businesses/${business.id}/promotions`, { token })).data[0].title).toBe('Postre gratis los lunes')

    // Otro negocio no: la herramienta responde con el error de la API.
    const other = await setupProgram('mcp-otro@test.hn', { type: 'sellos', name: 'Sellos', stamps_goal: 5, reward: 'Café' })
    const denied = await rpc(url, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'programas_del_negocio', arguments: { business_id: other.business.id } } })
    expect(denied.data.result.isError).toBe(true)

    // Al borrarla, la URL deja de servir.
    expect((await call('/me/mcp', { method: 'DELETE', token })).status).toBe(200)
    expect((await rpc(url, { jsonrpc: '2.0', id: 6, method: 'tools/list' })).status).toBe(401)
  })

  it('una llave inventada no entra', async () => {
    expect((await call('/mcp/inventada', { method: 'POST', json: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })).status).toBe(401)
  })
})
