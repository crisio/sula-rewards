import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Marca de la web (brands/<id>/): logo, colores y textos. VITE_BRAND=clinpays arma ClinPays Rewards; sin ella, Sula Rewards.
function brandDir(id: string) {
  const dir = resolve(__dirname, 'brands', id)
  if (!existsSync(resolve(dir, 'brand.json'))) throw new Error(`No existe la marca «${id}» (brands/${id}/brand.json)`)
  return dir
}

/** Llena %BRAND_TITLE%, %BRAND_DESCRIPTION%… de index.html con los datos de la marca. */
function brandHtml(id: string): Plugin {
  const brand = JSON.parse(readFileSync(resolve(brandDir(id), 'brand.json'), 'utf8'))
  const values: Record<string, string> = { ...brand.html, ID: id }
  return {
    name: 'brand-html',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace(/%BRAND_([A-Z_]+)%/g, (_, key: string) => values[key] ?? ''),
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const brand = env.VITE_BRAND || 'sula'
  return {
    // GitHub Pages publica el repo en https://crisio.github.io/sula-rewards/. En local o con dominio propio: VITE_BASE=/
    base: env.VITE_BASE || '/sula-rewards/',
    plugins: [react(), brandHtml(brand)],
    resolve: { alias: { '@brand': brandDir(brand) } },
  }
})
