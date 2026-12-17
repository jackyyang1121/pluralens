const key = 'pluralens-__VERSION__'
const shell = __SHELL__
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(key).then((cache) => cache.addAll(shell)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith('pluralens-') && k !== key) await caches.delete(k)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const r = event.request,
    url = new URL(r.url)
  if (
    r.method !== 'GET' ||
    url.origin !== location.origin ||
    url.pathname.startsWith('/api/') ||
    r.headers.has('authorization')
  )
    return
  if (r.mode === 'navigate') {
    event.respondWith(
      caches
        .open(key)
        .then((cache) => cache.match('/index.html', { ignoreVary: true }))
        .then((res) => res || fetch(r)),
    )
  } else if (shell.includes(url.pathname) || url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(key)
        // Module/CSS requests carry Origin while install-time fetches may omit it.
        // Only same-origin public build assets reach this branch.
        const cached = await cache.match(r, { ignoreVary: true })
        if (cached) return cached
        const res = await fetch(r)
        if (res.ok) await cache.put(r, res.clone())
        return res
      })(),
    )
  }
})
