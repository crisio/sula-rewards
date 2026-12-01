#!/usr/bin/env node
// Arma y publica la web de una marca (brands/<id>/) como Worker de Cloudflare con sus archivos estáticos.
//   node scripts/deploy-brand.mjs clinpays            → compila y publica en <worker>.<cuenta>.workers.dev
//   node scripts/deploy-brand.mjs clinpays --domain   → además conecta el dominio propio (deploy.webDomain)
//   node scripts/deploy-brand.mjs clinpays --build    → solo compila (dist-<id>/), sin publicar
// Necesita CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID para publicar. La API de la marca se publica aparte, con
// `wrangler deploy --env <deploy.apiEnv>` (ver .github/workflows/deploy-brands.yml y docs/marcas.md).
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const [id, ...flags] = process.argv.slice(2)
if (!id || !/^[a-z0-9-]+$/.test(id)) {
  console.error('Uso: node scripts/deploy-brand.mjs <marca> [--domain] [--build]')
  process.exit(2)
}
const file = resolve(root, 'brands', id, 'brand.json')
if (!existsSync(file)) {
  console.error(`No existe brands/${id}/brand.json`)
  process.exit(2)
}
const brand = JSON.parse(readFileSync(file, 'utf8'))
const deploy = brand.deploy
if (!deploy?.webWorker || !deploy?.apiUrl) {
  console.error(`brands/${id}/brand.json no tiene "deploy" (webWorker y apiUrl): esa marca se publica de otra forma.`)
  process.exit(2)
}

const outDir = `dist-${id}`
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })

console.log(`→ Compilando ${brand.name} (API ${deploy.apiUrl})`)
run('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], { VITE_BRAND: id, VITE_BASE: '/', VITE_API_URL: deploy.apiUrl })

// Una demo no aparece en buscadores.
if (brand.demo) writeFileSync(resolve(root, outDir, '_headers'), '/*\n  X-Robots-Tag: noindex\n')

if (flags.includes('--build')) process.exit(0)

const config = {
  name: deploy.webWorker,
  compatibility_date: '2026-10-01',
  workers_dev: true,
  // Las rutas de la app (/panel, /tarjeta/…) las resuelve la app: cualquier ruta sin archivo regresa index.html.
  assets: { directory: `./${outDir}`, not_found_handling: 'single-page-application' },
  ...(flags.includes('--domain') && deploy.webDomain ? { routes: [{ pattern: deploy.webDomain, custom_domain: true }] } : {}),
}
const configFile = resolve(root, `${outDir}.wrangler.json`)
writeFileSync(configFile, JSON.stringify(config, null, 2))
const wrangler = resolve(root, 'api', 'node_modules', '.bin', 'wrangler')
if (!existsSync(wrangler)) {
  console.error('Falta wrangler: corre `npm ci` dentro de api/')
  process.exit(1)
}
console.log(`→ Publicando ${deploy.webWorker}${config.routes ? ` en ${deploy.webDomain}` : ''}`)
run(wrangler, ['deploy', '--config', configFile])
