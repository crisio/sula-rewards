import { env } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportDer, pkcs8Pem, rsaKeys, selfSigned, toPem } from './certs'
import { act, call, newCard, setupProgram } from './helpers'

// Avisos push de Apple Wallet (src/apns.ts): al cambiar una tarjeta se avisa a los iPhone que guardaron su pase. Apple
// nunca se llama de verdad: fetch (o el certificado de Cloudflare) va simulado.

const SELLOS = { type: 'sellos', name: 'Café de la casa', stamps_goal: 8, reward: 'Café gratis' }
const PASS_TYPE = 'pass.hn.sularewards.test'

async function appleVars() {
  const keys = await rsaKeys()
  return {
    APPLE_PASS_TYPE_ID: PASS_TYPE,
    APPLE_TEAM_ID: 'ABCDE12345',
    APPLE_PASS_CERT: await selfSigned(`Pass Type ID: ${PASS_TYPE}`, keys),
    APPLE_PASS_KEY: toPem('PRIVATE KEY', await exportDer('pkcs8', keys.privateKey)),
    APPLE_WWDR_CERT: await selfSigned('WWDR de prueba', await rsaKeys()),
  }
}

/** Una tarjeta con su pase guardado en un iPhone (registrado con ese push token). */
async function savedPass(email: string, vars: Record<string, unknown>, pushToken: string) {
  const { token, program, business } = await setupProgram(email, SELLOS)
  const cardId = await newCard(token, program.id)
  const card = await env.DB.prepare('SELECT apple_token FROM cards WHERE id = ?').bind(cardId).first<{ apple_token: string }>()
  const reg = await call(`/apple/v1/devices/iphone-${pushToken}/registrations/${PASS_TYPE}/${cardId}`, {
    method: 'POST',
    json: { pushToken },
    env: vars,
    headers: { Authorization: `ApplePass ${card!.apple_token}` },
  })
  expect(reg.status).toBe(201)
  return { token, program, business, cardId }
}

const apnsCalls = (mock: ReturnType<typeof vi.fn>) => mock.mock.calls.filter(([input]) => String(input).startsWith('https://api.push.apple.com/'))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('avisos push de Apple Wallet', () => {
  it('con la llave de APNs: manda {} con un JWT ES256 y el Pass Type ID como tema', async () => {
    const ec = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const vars = { ...(await appleVars()), APNS_KEY: await pkcs8Pem(ec.privateKey), APNS_KEY_ID: 'KEY1234567' }
    const { token, cardId } = await savedPass('apns-jwt@sps.hn', vars, 'tok-jwt')

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))
    expect((await call(`/cards/${cardId}/actions`, { method: 'POST', token, json: { action: 'sello' }, env: vars })).status).toBe(200)

    const calls = apnsCalls(fetchMock as unknown as ReturnType<typeof vi.fn>)
    expect(calls).toHaveLength(1)
    const [url, init] = calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.push.apple.com/3/device/tok-jwt')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{}')
    const headers = new Headers(init.headers)
    expect(headers.get('apns-topic')).toBe(PASS_TYPE)
    const jwt = headers.get('authorization')!.replace(/^bearer /, '')
    const [h, p, s] = jwt.split('.')
    const decode = (part: string) => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0))
    expect(JSON.parse(new TextDecoder().decode(decode(h)))).toEqual({ alg: 'ES256', kid: 'KEY1234567' })
    expect(JSON.parse(new TextDecoder().decode(decode(p)))).toMatchObject({ iss: 'ABCDE12345' })
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, ec.publicKey, decode(s), new TextEncoder().encode(`${h}.${p}`))).toBe(true)
  })

  it('con el certificado del pase (enlazado en Cloudflare): sin JWT ni tema', async () => {
    const certFetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 200 }))
    const vars = { ...(await appleVars()), APNS_CERT: { fetch: certFetch } as unknown as Fetcher }
    const { token, cardId } = await savedPass('apns-cert@sps.hn', vars, 'tok-cert')
    const fetchMock = vi.spyOn(globalThis, 'fetch')

    await call(`/cards/${cardId}/actions`, { method: 'POST', token, json: { action: 'sello', count: 2 }, env: vars })
    expect(certFetch).toHaveBeenCalledTimes(1)
    const [url, init] = certFetch.mock.calls[0]
    expect(String(url)).toBe('https://api.push.apple.com/3/device/tok-cert')
    expect(init?.body).toBe('{}')
    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBeNull()
    expect(headers.get('apns-topic')).toBeNull()
    expect(apnsCalls(fetchMock as unknown as ReturnType<typeof vi.fn>)).toHaveLength(0)
    // Lo que respondió Apple queda en apple_logs
    const logged = await env.DB.prepare("SELECT message FROM apple_logs WHERE message LIKE 'APNs %' ORDER BY id DESC LIMIT 1").first<string>('message')
    expect(logged).toBe(`APNs 200 enviado · ${cardId} · tok-cert`)
  })

  it('si el iPhone ya no tiene el pase (410), se borra su registro', async () => {
    const certFetch = vi.fn(async () => Response.json({ reason: 'Unregistered' }, { status: 410 }))
    const vars = { ...(await appleVars()), APNS_CERT: { fetch: certFetch } as unknown as Fetcher }
    const { token, cardId } = await savedPass('apns-410@sps.hn', vars, 'tok-gone')
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await act(token, cardId, { action: 'sello' }) // sin APNs configurado en esta llamada: nada
    expect(certFetch).not.toHaveBeenCalled()
    await call(`/cards/${cardId}/actions`, { method: 'POST', token, json: { action: 'sello' }, env: vars })
    expect(certFetch).toHaveBeenCalledTimes(1)
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM apple_registrations WHERE card_id = ?').bind(cardId).first<number>('n')
    expect(left).toBe(0)
  })

  it('al cambiar el diseño del programa se avisa a todos sus pases', async () => {
    const certFetch = vi.fn(async () => new Response(null, { status: 200 }))
    const vars = { ...(await appleVars()), APNS_CERT: { fetch: certFetch } as unknown as Fetcher }
    const { token, program } = await savedPass('apns-diseno@sps.hn', vars, 'tok-diseno')

    await call(`/programs/${program.id}`, { method: 'PATCH', token, json: { stamp_icon: 'cafe' }, env: vars })
    expect(certFetch).toHaveBeenCalledTimes(1)
    // Guardar lo mismo no avisa
    await call(`/programs/${program.id}`, { method: 'PATCH', token, json: { stamp_icon: 'cafe' }, env: vars })
    expect(certFetch).toHaveBeenCalledTimes(1)
    expect(String((certFetch.mock.calls[0] as unknown[])[0])).toBe('https://api.push.apple.com/3/device/tok-diseno')
  })
})
