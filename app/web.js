// Dónde se guardan las cosas. El mismo programa funciona de dos maneras:
//  - Descargado y abierto con Iniciar: iniciar.py lee y guarda en las carpetas del ordenador (peticiones api/…).
//  - En la página web: no hay servidor. Las mismas peticiones se contestan aquí, con recursos.json (lo que trae el programa)
//    y con IndexedDB (lo que hace cada persona, que se queda en su navegador).
// Todo pasa por pide(url, opciones), que se usa como fetch.
let WEB = true, RECURSOS = null;
const VERSION = '1.13'; document.querySelector('.vers').textContent = VERSION; // la que se ve arriba

// ---------- almacén del navegador: clave → valor ----------
const alm = (() => {
  let db;
  const abre = () => db ||= new Promise((ok, ko) => { const r = indexedDB.open('makecard', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; ko(r.error); }; });
  const usa = async (modo, f) => { const t = (await abre()).transaction('kv', modo), q = f(t.objectStore('kv')); return new Promise((ok, ko) => { t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => ko(t.error || new Error('No queda sitio en el navegador')); }); };
  return {
    lee: k => usa('readonly', s => s.get(k)), pon: (k, v) => usa('readwrite', s => s.put(v, k)), quita: k => usa('readwrite', s => s.delete(k)),
    claves: async pre => (await usa('readonly', s => s.getAllKeys(IDBKeyRange.bound(pre, pre + '\uffff')))),
    todo: async pre => { const ks = await alm.claves(pre), vs = await usa('readonly', s => s.getAll(IDBKeyRange.bound(pre, pre + '\uffff'))); return ks.map((k, i) => [k.slice(pre.length), vs[i]]); },
  };
})();

// ---------- respuestas ----------
const respJSON = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const fecha = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return { a: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`, l: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` }; };
const texto = async b => typeof b === 'string' ? b : b instanceof Blob ? b.text() : String(b ?? '');
const deBase64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

const WEB_GET = {
  async recursos() {
    const propias = (await alm.todo('pieza/')).map(([n, p]) => ({ nombre: n, archivo: `piezas/${p.carpeta}/${n}`, carpeta: p.carpeta, previa: p.src, propia: true }));
    const mias = new Set(propias.map(p => p.nombre));
    const tys = (await alm.todo('tipografia/')).map(([n, t]) => ({ familia: t.familia, archivo: n + '.otf', url: 'fuentes/propias/' + encodeURIComponent(n) + '.otf', peso: t.peso, estilo: t.estilo, propia: true }));
    return { ok: true, librerias: true, fuentes: [...RECURSOS.fuentes.map(f => ({ ...f, url: 'fuentes/' + f.archivo })), ...tys],
      piezas: [...RECURSOS.piezas.filter(p => !mias.has(p.nombre)).map(p => ({ ...p, previa: p.svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.svg) : p.archivo.split('/').map(encodeURIComponent).join('/') })), ...propias] };
  },
  async plantillas() {
    const tocadas = Object.fromEntries(await alm.todo('plantilla/'));
    return { ok: true, plantillas: [...RECURSOS.plantillas.map(p => tocadas[p.id] || p), ...Object.values(tocadas).filter(p => !p.oficial)] };
  },
  'plantilla-versiones': async q => ({ ok: true, versiones: (await alm.todo(`version/${q.get('id')}/`)).reverse().map(([a, v]) => ({ archivo: a, fecha: v.fecha })) }),
  async tipografias() {
    const ts = await alm.todo('tipografia/');
    return { ok: true, lista: ts.map(([n]) => n), simbolos: ts.flatMap(([, t]) => Object.values(t.fuente.glifos || {}).filter(g => g.nombre && g.c).map(g => ({ nombre: g.nombre, u: g.u, familia: t.familia }))) };
  },
  async terminos() { return { ok: true, texto: await alm.lee('terminos') ?? null }; },
  async 'proyecto-info'(q) { const n = q.get('archivo'); return { ok: true, archivo: n, fecha: (await alm.lee('proyecto/' + n))?.t || null }; },
  async proyectos(q) { const copias = q.get('copias'), ks = await alm.todo(copias ? 'copia/' : 'proyecto/'); return { ok: true, proyectos: ks.sort((a, b) => b[1].t - a[1].t).map(([n]) => n), heroes: ks.filter(([, p]) => p.json.includes('"prog":"herocard"')).map(([n]) => n) }; },
};
const WEB_POST = {
  // «de» y «fecha»: el proyecto guardado del que sale lo que se guarda. Si con ese nombre hay otro, o ha cambiado, no se toca y se pregunta
  async proyecto(q, b) {
    const n = (q.get('nombre') || 'proyecto').trim(), json = await texto(b), k = 'proyecto/' + n, antes = await alm.lee(k), sinVista = s => JSON.stringify({ ...JSON.parse(s), view: 0 });
    if (antes && (q.get('de') !== n || +q.get('fecha') !== antes.t) && sinVista(antes.json) !== sinVista(json)) {
      if (!q.get('encima')) return { ok: false, conflicto: true, archivo: n, fecha: antes.t };
      await WEB_POST.copia(new URLSearchParams({ nombre: n }), antes.json);
    }
    const t = Date.now(); await alm.pon(k, { t, json }); return { ok: true, nombre: n, fecha: t, archivo: `este navegador («${n}»)` };
  },
  async copia(q, b) {
    const base = q.get('nombre') || 'proyecto', n = `${base}-${fecha().a}`; await alm.pon('copia/' + n, { t: Date.now(), json: await texto(b) });
    const viejas = (await alm.claves(`copia/${base}-`)).filter(k => /-\d{8}-\d{6}$/.test(k) && k.length === ('copia/' + n).length).sort(); for (const k of viejas.slice(0, -10)) await alm.quita(k);
    return { ok: true, archivo: n };
  },
  async terminos(q, b) { await alm.pon('terminos', await texto(b)); return { ok: true }; },
  async plantilla(q, b) {
    const d = JSON.parse(await texto(b)), k = 'plantilla/' + d.id, base = RECURSOS.plantillas.find(p => p.id === d.id), antes = await alm.lee(k) || base;
    if (base && !d.oficial) return { ok: false, error: 'Ese nombre es el de una plantilla oficial.' };
    if (d.oficial && !d.desbloqueada) return { ok: false, error: 'La plantilla oficial está bloqueada.' };
    if (antes && 'base' in d && (antes.modificada ?? null) !== d.base) return { ok: false, error: 'Esta plantilla se ha guardado desde otra ventana. Cierra esta y ábrela de nuevo para no perder esos cambios.' };
    if (antes) await versionWeb(antes);
    const nueva = { app: 'makecard', formato: 1, id: d.id, tipo: d.tipo, oficial: !!d.oficial, modificada: new Date().toISOString(), plantilla: d.plantilla };
    await alm.pon(k, nueva); return { ok: true, plantilla: nueva };
  },
  async 'plantilla-borrar'(q, b) { const { id } = JSON.parse(await texto(b)), p = await alm.lee('plantilla/' + id); if (p) { await versionWeb(p); await alm.quita('plantilla/' + id); } return { ok: true }; },
  async tipografia(q, b) { const d = JSON.parse(await texto(b)), n = q.get('nombre'), antes = q.get('antes'); await alm.pon('tipografia/' + n, d); if (antes && antes !== n) await alm.quita('tipografia/' + antes); return { ok: true, archivo: `este navegador («${n}»)` }; },
  async pieza(q, b) { await alm.pon('pieza/' + q.get('nombre'), { carpeta: q.get('carpeta') || 'Imagenes', src: await texto(b) }); return { ok: true }; },
  async 'pieza-borrar'(q) { await alm.quita('pieza/' + q.get('nombre')); return { ok: true }; },
};
async function versionWeb(p) { const f = fecha(); await alm.pon(`version/${p.id}/${f.a}`, { fecha: f.l, ...p }); }
async function pide(url, op = {}) {
  if (!WEB || /^(data|blob|https?):/.test(url)) return fetch(url, op);
  const [ruta, qs = ''] = url.split('?'), q = new URLSearchParams(qs), partes = ruta.split('/').map(decodeURIComponent);
  try {
    if (partes[0] === 'api') { const f = (op.method === 'POST' ? WEB_POST : WEB_GET)[partes[1]]; return f ? respJSON(await f(q, op.body)) : respJSON({ ok: false, error: 'Esto necesita la versión descargable.' }, 404); }
    if (partes[0] === 'proyectos') { const copia = partes[1] === 'copias', p = await alm.lee(copia ? 'copia/' + partes.slice(2).join('/') : 'proyecto/' + partes.slice(1).join('/')); return p ? new Response(p.json) : respJSON({ ok: false }, 404); }
    if (ruta.startsWith('plantillas/versiones/')) return respJSON(await alm.lee(`version/${partes[2]}/${partes[3]}`));
    if (ruta.startsWith('fuentes/propias/')) { const t = await alm.lee('tipografia/' + partes[2].replace(/\.tipografia\.json$|\.otf$/, '')); return /\.otf$/.test(partes[2]) ? new Response(deBase64(t.otf)) : respJSON(t.fuente); }
  } catch (e) { return respJSON({ ok: false, error: e.message || String(e) }, 500); }
  return fetch(url, op);
}
// ¿Hay servidor propio? Solo se pregunta en este ordenador. Devuelve la respuesta de api/recursos
async function conecta() {
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) try { const h = await (await fetch('api/hola', { cache: 'no-store' })).json(); WEB = h.app !== 'makecard'; } catch (e) { WEB = true; }
  document.body.classList.toggle('web', WEB);
  if (WEB && !RECURSOS) RECURSOS = await (await fetch('recursos.json', { cache: 'no-cache' })).json();
  if (!CARD_CSS) CARD_CSS = await (await fetch('app/carta.css', { cache: 'no-cache' })).text();
  return (await pide('api/recursos', { cache: 'no-store' })).json();
}
const guardadoEn = carpeta => WEB ? 'este navegador' : `la carpeta ${carpeta}/`;

// ---------- recordatorio: el trabajo solo está en este navegador hasta que se descarga ----------
// { huella: lo último descargado, desde: primer cambio sin descargar, luego: no avisar hasta }
const COPIA = { clave: HERO ? 'makecard.copia.heroes' : 'makecard.copia', espera: 30 * 60e3, pausa: 24 * 3600e3 };
const copiaLee = () => { try { return JSON.parse(localStorage.getItem(COPIA.clave)) || {}; } catch (e) { return {}; } };
const copiaPon = o => { try { localStorage.setItem(COPIA.clave, JSON.stringify(o)); } catch (e) {} };
const copiaHuella = () => { const { view, abierto, exportes, ...o } = sinCopia(P); return huellaTxt(JSON.stringify(o)); };
function copiaHecha() { if (!WEB) return; copiaPon({ huella: copiaHuella() }); $('#avisoCopia')?.remove(); }
function miraCopia() {
  if (!WEB || MAQ || LECTOR || document.hidden) return;
  const c = copiaLee(), h = copiaHuella(), hay = P.nodes.some(n => CARD_TYPES[n.kind] && n.kind !== 'referencia');
  if (!hay || c.huella === h) { if (c.desde) copiaPon({ huella: c.huella }); $('#avisoCopia')?.remove(); return; }
  if (!c.desde) return copiaPon({ ...c, desde: Date.now() });
  if (Date.now() - c.desde < COPIA.espera || Date.now() < (c.luego || 0) || $('#avisoCopia') || $('#modal').style.display === 'flex') return;
  const d = document.createElement('div'); d.id = 'avisoCopia'; d.setAttribute('role', 'status');
  d.innerHTML = '<div><b>Guarda una copia de tu trabajo</b><p>Tus últimos cambios solo están en este navegador. Si se borran sus datos, se pierden.</p></div><button class="primario" data-si>⇩ Descargar ahora</button><button data-no>Mañana</button>';
  d.onclick = e => { if (e.target.dataset.si != null) bajarProyecto(); else if (e.target.dataset.no != null) { copiaPon({ ...copiaLee(), luego: Date.now() + COPIA.pausa }); d.remove(); } };
  document.body.append(d);
}
setInterval(miraCopia, 60e3);
