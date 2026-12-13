import { readFileSync, existsSync, readdirSync, copyFileSync } from 'node:fs'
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
 * El lector de tarjetas (PaddleOCR con ONNX Runtime, src/lib/cardOcr.ts) servido desde la misma web, sin CDN: los dos
 * modelos y su lista de caracteres, en /ocr/ (el motor en WebAssembly lo pone Vite en assets/). Así la foto de la
 * tarjeta y el lector nunca dependen de otro sitio.
 */
function ocrAssets(): Plugin {
  const files: Record<string, string> = {
    'det.onnx': 'node_modules/@gutenye/ocr-models/assets/ch_PP-OCRv4_det_infer.onnx',
    'rec.onnx': 'node_modules/@gutenye/ocr-models/assets/ch_PP-OCRv4_rec_infer.onnx',
    'keys.txt': 'node_modules/@gutenye/ocr-models/assets/ppocr_keys_v1.txt',
  }
  return {
    name: 'ocr-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].split('/ocr/')[1]
        if (!name || !files[name]) return next()
        const types: Record<string, string> = { mjs: 'text/javascript', wasm: 'application/wasm', txt: 'text/plain; charset=utf-8' }
        res.setHeader('content-type', types[name.split('.').pop()!] ?? 'application/octet-stream')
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

/**
 * Las páginas propias de una marca (brands/<id>/public/: privacidad, soporte, borrar cuenta) en lugar de las de Sula
 * Rewards (public/). En desarrollo se sirven desde ahí; al compilar, se copian encima de las de public/.
 */
function brandPublic(id: string): Plugin {
  const dir = resolve(brandDir(id), 'public')
  const files = existsSync(dir) ? readdirSync(dir) : []
  let outDir = 'dist'
  return {
    name: 'brand-public',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].split('/').pop()
        if (!name || !files.includes(name)) return next()
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end(readFileSync(resolve(dir, name)))
      })
    },
    writeBundle() {
      for (const name of files) copyFileSync(resolve(dir, name), resolve(outDir, name))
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
    plugins: [react(), brandHtml(brand), brandPwa(brand, base), ocrAssets(), brandPublic(brand)],
    resolve: { alias: { '@brand': brandDir(brand) } },
  }
})
