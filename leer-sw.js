// Para que leer.html funcione sin conexión durante la partida. Solo atiende a esa página (ver scope en app/lector.js).
// El código se pide siempre y, si no llega en 4 segundos, sale el guardado. Ilustraciones, texturas y fuentes salen del guardado y se ponen al día por detrás.
const CAJA = 'makecard-lector';
const pide = async (c, r, clave) => { const x = await fetch(r); if (x.ok && x.status === 200) await c.put(clave, x.clone()); return x; };
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin) return;
  const clave = u.origin + u.pathname; // leer.html?en es la misma página
  e.respondWith((async () => {
    const c = await caches.open(CAJA), guardado = await c.match(clave), red = pide(c, r, clave); e.waitUntil(red.catch(() => {}));
    if (!guardado) return red;
    if (/\/(piezas|fuentes|texturas)\//.test(u.pathname)) return guardado;
    return Promise.race([red.then(x => x.ok ? x : guardado), new Promise(ok => setTimeout(ok, 4000, guardado))]).catch(() => guardado);
  })());
});
