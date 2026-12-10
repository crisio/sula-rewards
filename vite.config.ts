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

/**
 * El lector de tarjetas (Tesseract, src/components/CardScanner.tsx) servido desde la misma web, sin CDN: su worker, el
 * motor en WebAssembly y el idioma, en /ocr/. Así la foto de la tarjeta y el lector nunca dependen de otro sitio.
 */
function ocrAssets(): Plugin {
  const files: Record<string, string> = {
    'worker.min.js': 'node_modules/tesseract.js/dist/worker.min.js',
    'tesseract-core-simd-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
    'tesseract-core-lstm.wasm.js': 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
    'eng.traineddata.gz': 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  }
  return {
    name: 'ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].split('/ocr/')[1]
        if (!name || !files[name]) return next()
        res.setHeader('content-type', name.endsWith('.js') ? 'text/javascript' : 'application/gzip')
        res.end(readFileSync(resolve(__dirname, files[name])))
      })
    },
    generateBundle() {
      for (const [name, from] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(resolve(__dirname, from)) })
      }
    },
  }
}

/**
 * La web como app instalable (PWA): el manifest con el nombre, los colores y los íconos de la marca
 * (brands/<id>/icons/), y las etiquetas de index.html. El service worker es public/sw.js.
 */
function brandPwa(id: string, base: string): Plugin {
  const dir = brandDir(id)
  const brand = JSON.parse(readFileSync(resolve(dir, 'brand.json'), 'utf8'))
  const icons = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']
  const manifest = {
    id: `${base}panel`,
    name: brand.name,
    short_name: brand.name.length <= 12 ? brand.name : brand.name.replace(/\s*Rewards$/i, ''),
    description: brand.html.DESCRIPTION,
    lang: 'es-HN',
    start_url: `${base}panel`,
    scope: base,
    display: 'standalone',
    orientation: 'any',
    background_color: brand.html.THEME_LIGHT,
    theme_color: brand.html.THEME_LIGHT,
    icons: [
      { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${base}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Escanear tarjeta', url: `${base}panel/escanear` },
      { name: 'Tablero', url: `${base}panel/tablero` },
    ],
  }
  return {
    name: 'brand-pwa',
    transformIndexHtml: () => [
      { tag: 'link', attrs: { rel: 'manifest', href: `${base}manifest.webmanifest` }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${base}icons/apple-touch-icon.png` }, injectTo: 'head' },
      { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
      { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
      { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: manifest.short_name }, injectTo: 'head' },
    ],
    // En desarrollo se sirven desde aquí; al compilar, se escriben junto a index.html.
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0].replace(base, '/')
        if (path === '/manifest.webmanifest') {
          res.setHeader('Content-Type', 'application/manifest+json')
          return res.end(JSON.stringify(manifest))
        }
        const icon = path.match(/^\/icons\/([\w.-]+\.png)$/)?.[1]
        if (icon && icons.includes(icon)) {
          res.setHeader('Content-Type', 'image/png')
          return res.end(readFileSync(resolve(dir, 'icons', icon)))
        }
        next()
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifest, null, 2) })
      for (const icon of icons) this.emitFile({ type: 'asset', fileName: `icons/${icon}`, source: readFileSync(resolve(dir, 'icons', icon)) })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const brand = env.VITE_BRAND || 'sula'
  // GitHub Pages publica el repo en https://crisio.github.io/sula-rewards/. En local o con dominio propio: VITE_BASE=/
  const base = env.VITE_BASE || '/sula-rewards/'
  return {
    base,
    plugins: [react(), brandHtml(brand), brandPwa(brand, base), ocrAssets()],
    resolve: { alias: { '@brand': brandDir(brand) } },
  }
})
