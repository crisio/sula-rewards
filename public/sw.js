// La web como app instalable (PWA). Guarda los archivos de la web para abrir rápido y sin señal; los datos (la API,
// que está en otro dominio) siempre se piden al servidor y nunca se guardan aquí.
const CACHE = 'web-v1'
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
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Las páginas: primero la red (siempre la versión nueva); sin señal, la última que se abrió.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.status < 500) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put(INDEX, copy))
          }
          return response
        })
        .catch(() => caches.match(INDEX).then((hit) => hit || Response.error())),
    )
    return
  }

  // Los archivos con huella en el nombre (/assets/…) y los íconos no cambian: se sirven guardados.
  if (url.pathname.includes('/assets/') || url.pathname.includes('/icons/')) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone()
              caches.open(CACHE).then((cache) => cache.put(request, copy))
            }
            return response
          }),
      ),
    )
  }
})
