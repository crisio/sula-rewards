// Avisos push de Apple Wallet (src/apns.ts): sube el certificado del pase a Cloudflare como certificado de cliente
// (mTLS) y escribe wrangler.apns.json, igual que wrangler.jsonc pero con el enlace APNS_CERT en la API y en cada marca.
// Lo usan los workflows de despliegue: `config=$(node scripts/wallet-push-config.mjs)` y luego
// `wrangler deploy ${config:+--config "$config"}`. Si algo falta o Cloudflare no deja subirlo (el token necesita
// «SSL and Certificates: Edit» en la cuenta), no imprime nada y se publica sin el enlace: los avisos quedan con la
// llave de APNs (APNS_KEY) o apagados.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, APPLE_PASS_CERT: cert, APPLE_PASS_KEY: key, APPLE_WWDR_CERT: wwdr } = process.env
const note = (message) => console.error(`::notice::Avisos de Apple Wallet: ${message}`)

if (!token || !account || !cert || !key) {
  note('sin certificado del pase o sin credenciales de Cloudflare; se publica sin el certificado de cliente.')
  process.exit(0)
}

const api = async (path, init = {}) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/mtls_certificates${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || !body.success) throw new Error(`${res.status} ${JSON.stringify(body.errors ?? body).slice(0, 300)}`)
  return body.result
}

try {
  // El nombre lleva la huella del certificado: al renovarlo (cada año) se sube el nuevo.
  const name = `apple-wallet-pass-${createHash('sha256').update(cert.trim()).digest('hex').slice(0, 12)}`
  const existing = (await api('?per_page=50')).find((c) => c.name === name)
  const id =
    existing?.id ??
    (
      await api('', {
        method: 'POST',
        // La cadena: el certificado del pase y el intermedio de Apple (WWDR).
        body: JSON.stringify({ name, ca: false, certificates: [cert.trim(), wwdr?.trim()].filter(Boolean).join('\n'), private_key: key.trim() }),
      })
    ).id
  console.error(existing ? `Certificado de cliente ya subido: ${name}` : `Certificado de cliente subido: ${name}`)

  // wrangler.jsonc solo tiene comentarios de línea completa (como lo lee deploy-brands.yml).
  const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  const binding = [{ binding: 'APNS_CERT', certificate_id: id }]
  config.mtls_certificates = binding
  // Los enlaces no se heredan: cada marca (env) lleva el suyo.
  for (const env of Object.values(config.env ?? {})) env.mtls_certificates = binding
  writeFileSync('wrangler.apns.json', JSON.stringify(config, null, 2))
  console.log('wrangler.apns.json')
} catch (err) {
  note(`no se pudo subir el certificado a Cloudflare (${err.message}). Revisa que CLOUDFLARE_API_TOKEN tenga «SSL and Certificates: Edit» o usa la llave de APNs (docs/wallet.md).`)
}
