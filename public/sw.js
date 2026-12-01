// La web como app instalable (PWA). Solo ayuda cuando no hay señal: si una página no carga, abre la última que se vio.
// Los archivos de la web y los datos (la API) siempre van directo al servidor, sin pasar por aquí guardados.
const CACHE = 'web-v2'
const INDEX = new URL('./', self.location).href

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.mode !== 'navigate') return
  if (new URL(request.url).origin !== self.location.origin) return
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(INDEX, copy))
        }
        return response
      })
      .catch(() => caches.match(INDEX).then((hit) => hit || Response.error())),
  )
})
