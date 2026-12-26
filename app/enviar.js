// Mandar las cartas a PrintCard, ya en CMYK (⇩ Exportar → PrintCard).
//  - En la web las convierte el navegador (tintas.js), con el perfil FOGRA39.
//  - En la versión descargable, si están las librerías de Python, las hace exportar_cmyk.py: así usa tus TIFF y tu perfil.
// Las cartas pasan de una ventana a otra sin salir del ordenador: PrintCard las pide y aquí se le contesta. ENVIO = lo último preparado.
let ENVIO = null, PYTHON = false; // PYTHON: main.js lo pone al leer las carpetas

// Las copias que salen iguales van una sola vez, con su número de copias → [{ c, ci, r, n }]
function paraEnviar(cards) {
  const m = new Map();
  for (const [c, ci] of copyList(cards)) { const r = resolveCard(c, ci), k = c.id + r.faces.map((x, f) => x.nodes.length ? cardHTML(r, f) : '').join('\n'); m.has(k) ? m.get(k).n++ : m.set(k, { c, ci, r, n: 1 }); }
  return [...m.values()];
}
// Una cara, en capas ya dibujadas: las de una sola tinta, aparte, para que salgan con esa tinta exacta
async function capasTinta(r, f, escala) {
  const d = faceDataOf(r, f), grupos = [];
  for (const n of r.faces[f].nodes) {
    if (!n.visible || n.type === 'image' && !assetByName(fill(n.src, d))) continue;
    const m = layerMode(n, d), modo = m === 'image' || m === 'icons' ? 'rgb' : m, g = grupos.at(-1);
    if (g?.modo === modo) g.nodos.push(n); else grupos.push({ modo, nodos: [n] });
  }
  return Promise.all(grupos.map(async ({ modo, nodos }) => {
    const cv = await faceCanvas(r, f, escala, { nodos }), rgba = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    return { rgba, tipo: modo.startsWith('mask') ? 'mask' : 'rgb', negro: modo === 'rgbtexto', hex: modo.startsWith('maskhex:') ? modo.slice(8) : '', cmyk: modo.startsWith('mask:') ? modo.slice(5).split(',').map(Number) : null };
  }));
}
// La resolución más baja de las ilustraciones de una carta, por cara: { a, b } (ppp_capa en exportar_cmyk.py). De un TIFF aquí solo se conoce la vista previa: no cuenta
function pppDe(r) {
  const res = {}; r.faces.forEach((x, f) => {
    const d = faceDataOf(r, f), ps = x.nodes.filter(n => n.visible && (n.type === 'image' || layerMode(n, d) === 'icons')).map(n => {
      const s = fill(n.src, d), u = assetByName(s), i = P.library[s] || ASSET_INFO[s]; if (!u || !i?.w || esVector(s) || /\.tiff?$/i.test(i.archivo || '')) return Infinity;
      const a = n.w / i.w, b = n.h / i.h; return 300 / ((n.type !== 'image' ? Math.min(a, b) : n.fit === 'stretch' || !n.fit || n.fit === 'cover' ? Math.max(a, b) : Math.min(a, b)) * (n.type === 'image' && n.scale || 1)); });
    res[f ? 'b' : 'a'] = Math.min(9999, ...ps);
  }); return res;
}
async function caraEnCMYK(hilo, r, f, escala) {
  const S = sizeOf(r), capas = await capasTinta(r, f, escala), datos = { capas, w: Math.round(S.w * escala), h: Math.round(S.h * escala), ppp: 300 * escala };
  return new Promise((ok, ko) => {
    hilo.onmessage = e => e.data.error ? ko(new Error(e.data.error)) : ok(new Blob([e.data.r], { type: 'image/tiff' })); hilo.onerror = e => ko(new Error(e.message || 'Falta memoria para convertir las cartas.'));
    hilo.postMessage(datos, capas.map(c => c.rgba.buffer));
  });
}
async function convierteAqui(lista, escala, avance) {
  const hilos = Array.from({ length: Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)) }, () => new Worker('app/tintas.js')), hechas = new Map(), res = lista.map(() => ({})), caras = lista.flatMap((x, i) => x.r.faces.map((c, f) => [x, i, f]).filter(([, , f]) => x.r.faces[f].nodes.length)); let sig = 0, n = 0;
  const cara = (h, r, f) => { const S = sizeOf(r), k = [S.w, S.h, cardHTML(r, f)].join(); if (!hechas.has(k)) hechas.set(k, caraEnCMYK(h, r, f, escala)); return hechas.get(k); }; // los reversos iguales se hacen una vez
  try {
    await Promise.all(hilos.map(async h => { while (sig < caras.length) { const [x, i, f] = caras[sig++]; res[i][f ? 'reverso' : 'anverso'] = await cara(h, x.r, f); avance(`Pasando las cartas a CMYK… ${++n} de ${caras.length}`); } }));
  } finally { sig = caras.length; hilos.forEach(h => h.terminate()); }
  return res;
}
async function convierteEnPython(lista, escala, avance) {
  const zip = await printPackage(null, { lista: lista.map(x => [x.c, x.ci]), escala, avance: (i, n) => avance(`Preparando las cartas… ${i} de ${n}`) }); avance('Pasando las cartas a CMYK…');
  const e = await (await pide('api/exportar?' + new URLSearchParams({ pdf: 0, nombre: 'PrintCard' }), { method: 'POST', body: zip })).json(); if (!e.ok) throw new Error(e.error);
  const baja = async a => { const r = await fetch(`salida/${encodeURIComponent(e.nombre)}/${encodeURIComponent(a)}.tif`); if (!r.ok) throw new Error('No se pueden leer los TIFF de la carpeta salida/.'); return r.blob(); }, res = [], comun = new Map(), hechas = new Map();
  // las traseras comunes están una sola vez: traseras.json dice cuál lleva cada carta
  const t = await fetch(`salida/${encodeURIComponent(e.nombre)}/traseras.json`); if (t.ok) for (const [f, ns] of Object.entries((await t.json()).traseras)) for (const n of ns) comun.set(n, f.replace(/\.tif$/, ''));
  const unaVez = a => { if (!hechas.has(a)) hechas.set(a, baja(a)); return hechas.get(a); };
  for (const { c, ci, r } of lista) { const b = fileBase(c, ci), x = {}; for (const f of r.faces.keys()) if (r.faces[f].nodes.length) x[f ? 'reverso' : 'anverso'] = await (f && comun.has(b) ? unaVez(comun.get(b)) : baja(`${b}-${f ? 'b' : 'a'}`)); res.push(x); }
  return res;
}
async function enviarAPrintCard(cards, { escala, avance }) {
  await temaPrepara(cards); const lista = paraEnviar(cards), nombres = lista.map(x => fileBase(x.c, x.ci)), A = ajustesControl();
  const caras = await (PYTHON && new Set(nombres).size === nombres.length ? convierteEnPython : convierteAqui)(lista, escala, avance); // con dos cartas del mismo nombre, un TIFF pisaría al otro
  ENVIO = { id: Date.now().toString(36), titulo: P.nombre || '', tinta: A.bajar ? A.tinta : 0, cartas: lista.map((x, i) => ({ nombre: nombres[i], copias: x.n, ppp: pppDe(x.r), ...caras[i] })) };
  const n = lista.reduce((s, x) => s + x.n, 0); status('Cartas listas para PrintCard');
  // Se abre con un clic: si no, el navegador lo tomaría por una ventana emergente
  const m = modal('Cartas listas para PrintCard', `<p>${n} carta${n === 1 ? '' : 's'} en CMYK. En PrintCard puedes retocar el color y crear el PDF con las hojas A4.</p><p class="suave">Deja abierta esta ventana hasta que PrintCard las tenga.</p><div class="row"><button class="primary" data-abre>Abrir en PrintCard ↗</button></div>`);
  m.querySelector('[data-abre]').onclick = () => { m.style.display = 'none'; abrePrintCard(); };
}
function abrePrintCard() {
  const w = window.open('printcard.html?envio=' + ENVIO.id, 'printcard'), id = ENVIO.id; if (!w) return modal('No se puede abrir', '<p>El navegador no ha dejado abrir PrintCard. Permite las ventanas emergentes de esta página y vuelve a exportar.</p>');
  let veces = 0; const llama = setInterval(() => { if (++veces > 60 || w.closed || ENVIO.id !== id || ENVIO.entregado) return clearInterval(llama); w.postMessage({ envio: id }, location.origin); }, 500); // por si PrintCard no sabe quién la ha abierto
}
addEventListener('message', e => { if (e.origin !== location.origin || !ENVIO || e.data?.pideEnvio !== ENVIO.id) return; ENVIO.entregado = true; e.source.postMessage({ cartasEnvio: ENVIO }, location.origin); });
