import type { Env } from './env'
import { pemToDer } from './der'

// Avisos push de Apple Wallet: cuando cambia una tarjeta, se le avisa a cada iPhone que guardó su pase y el iPhone
// baja la versión nueva (pregunta en /apple/v1/…). El aviso va vacío ({}) a api.push.apple.com (Apple no manda estos
// avisos desde el entorno de pruebas). Dos formas de entrar a APNs:
// - El certificado del pase (el mismo con el que se firma), como certificado de cliente: el despliegue lo sube a
//   Cloudflare y lo enlaza como APNS_CERT. Sin «apns-topic» (el certificado es solo para Wallet).
// - Una llave de APNs (.p8, secretos APNS_KEY y APNS_KEY_ID): un JWT ES256 del equipo, con el Pass Type ID como tema.

const APNS_HOST = 'https://api.push.apple.com'
const encoder = new TextEncoder()
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const apnsConfigured = (env: Env) =>
  Boolean(env.APPLE_PASS_TYPE_ID && (env.APNS_CERT || (env.APNS_KEY && env.APNS_KEY_ID && env.APPLE_TEAM_ID)))

// Apple pide renovar el token cada 20 a 60 minutos (y no más seguido).
let cachedToken: { value: string; keyId: string; at: number } | null = null

async function providerToken(env: Env) {
  if (cachedToken && cachedToken.keyId === env.APNS_KEY_ID && Date.now() - cachedToken.at < 40 * 60_000) return cachedToken.value
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(env.APNS_KEY!), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const encode = (obj: unknown) => b64url(encoder.encode(JSON.stringify(obj)))
  const data = `${encode({ alg: 'ES256', kid: env.APNS_KEY_ID })}.${encode({ iss: env.APPLE_TEAM_ID, iat: Math.floor(Date.now() / 1000) })}`
  // WebCrypto entrega la firma ECDSA como r‖s (64 bytes), que es justo lo que pide JWS.
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(data)))
  cachedToken = { value: `${data}.${b64url(signature)}`, keyId: env.APNS_KEY_ID!, at: Date.now() }
  return cachedToken.value
}

/** Un aviso a un iPhone. Regresa el código de APNs (200 = recibido; 410 o BadDeviceToken = ese iPhone ya no lo tiene). */
async function push(env: Env, pushToken: string) {
  const url = `${APNS_HOST}/3/device/${encodeURIComponent(pushToken)}`
  const init: RequestInit = { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }
  if (env.APNS_CERT) return env.APNS_CERT.fetch(url, init)
  return fetch(url, {
    ...init,
    headers: { ...init.headers, authorization: `bearer ${await providerToken(env)}`, 'apns-topic': env.APPLE_PASS_TYPE_ID! },
  })
}

/**
 * Avisa a los iPhone que guardaron estas tarjetas que su pase cambió. Los registros que APNs ya no reconoce se
 * borran. Nunca lanza: un aviso que falla no debe romper el sello que ya se dio.
 */
export async function notifyPasses(env: Env, cardIds: string[]) {
  if (!apnsConfigured(env) || !cardIds.length) return
  try {
    // D1 acepta hasta 100 parámetros por consulta: se pregunta en grupos.
    const results: { device_id: string; card_id: string; push_token: string }[] = []
    for (let i = 0; i < cardIds.length; i += 90) {
      const ids = cardIds.slice(i, i + 90)
      const page = await env.DB.prepare(`SELECT device_id, card_id, push_token FROM apple_registrations WHERE card_id IN (${ids.map(() => '?').join(', ')})`)
        .bind(...ids)
        .all<{ device_id: string; card_id: string; push_token: string }>()
      results.push(...page.results)
    }
    // Un iPhone con varias tarjetas recibe un solo aviso por token: al preguntar, baja todas las que cambiaron.
    const tokens = new Map<string, { device_id: string; card_id: string }[]>()
    for (const r of results) tokens.set(r.push_token, [...(tokens.get(r.push_token) ?? []), r])
    await Promise.all(
      [...tokens].map(async ([token, regs]) => {
        // Lo que responde Apple queda en apple_logs (como los errores de Wallet) para revisarlo desde la base.
        const log = (message: string) =>
          env.DB.prepare('INSERT INTO apple_logs (message) VALUES (?)').bind(`APNs ${message} · ${regs.map((r) => r.card_id).join(',')} · ${token.slice(0, 8)}`).run()
        try {
          const res = await push(env, token)
          if (res.ok) {
            await log(`${res.status} enviado`)
            return
          }
          const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? ''
          console.error('APNs', res.status, reason)
          await log(`${res.status} ${reason}`)
          if (res.status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered') {
            await env.DB.batch(
              regs.map((r) => env.DB.prepare('DELETE FROM apple_registrations WHERE device_id = ? AND card_id = ?').bind(r.device_id, r.card_id)),
            )
          }
        } catch (err) {
          console.error('APNs', String(err))
          await log(`error ${String(err).slice(0, 300)}`).catch(() => {})
        }
      }),
    )
  } catch (err) {
    console.error('APNs', String(err))
  }
}
