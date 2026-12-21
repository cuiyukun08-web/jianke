const { version, shell, extras } = {"version":"d6087b43291f4337","shell":["app.webmanifest","assets/barlow-condensed-latin-600-normal-DepVgxBB.woff2","assets/barlow-condensed-latin-700-italic-DjyOzRJ7.woff2","assets/index-CBJQVZof.js","assets/index-DiTYSgk_.css","icon-180.png","icon-192.png","icon-512.png","index.html","mark.svg","media/bench0.webp","media/bench1.webp","media/bench2.webp","media/chin0.webp","media/chin1.webp","media/chin2.webp","media/curl0.webp","media/curl1.webp","media/curl2.webp","media/map.webp","media/plank0.webp","media/plank1.webp","media/plank2.webp","media/squat0.webp","media/squat1.webp","media/squat2.webp","media/strength.webp","media/strong.ttf"],"extras":["assets/rig-DgaY5XRx.js","media/athlete.glb","media/bench.mp4","media/chin.mp4","media/curl.mp4","media/plank.mp4","media/squat.mp4"]}
const scope = self.registration.scope
const prefix = 'jianke:' + scope + ':'
const store = prefix + version
const url = path => new URL(path, scope).href
const allowed = new Set([...shell, ...extras].map(url))

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(store)
    const previous = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== store)
    try {
      await cache.addAll(shell.map(path => new Request(url(path), { cache: previous.length ? 'reload' : 'default' })))
      // A partial download should not block a later shell upgrade on a weak connection.
      for (const name of previous) {
        if (await caches.match(url('.lessons-ready'), { cacheName: name })) {
          await download(cache)
          break
        }
      }
    } catch (error) {
      await caches.delete(store)
      throw error
    }
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(k => k.startsWith(prefix) && k !== store).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

async function download(cache) {
  for (const path of extras) {
    const key = url(path)
    if (await cache.match(key)) continue
    const response = await fetch(key, { cache: 'reload' })
    if (response.status !== 200 || response.headers.get('Content-Type')?.includes('text/html'))
      throw Error('Lesson unavailable')
    await cache.put(key, response)
  }
  await cache.put(url('.lessons-ready'), new Response('1'))
}

self.addEventListener('message', event => {
  if (event.data === 'activate') return event.waitUntil(self.skipWaiting())
  if (!['check', 'download'].includes(event.data)) return
  const port = event.ports[0]
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(store)
      if (event.data === 'download') await download(cache)
      const files = await Promise.all(extras.map(path => cache.match(url(path))))
      port.postMessage(files.every(Boolean) ? 'complete' : 'basic')
    } catch {
      port.postMessage('failed')
    }
  })())
})

// Mobile video players issue byte range requests even for short local clips.
async function sliceVideo(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  if (!match || !(match[1] || match[2])) return response
  const blob = await response.blob()
  const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } })
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': 'video/mp4', 'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
    'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes',
  } })
}

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return
  const key = req.mode === 'navigate' ? url('index.html') : req.url
  if (!allowed.has(key)) return
  event.respondWith((async () => {
    const cached = await caches.match(key, { cacheName: store })
    if (!cached) return fetch(req)
    const range = req.headers.get('range')
    return range && key.endsWith('.mp4') ? sliceVideo(cached, range) : cached
  })())
})
