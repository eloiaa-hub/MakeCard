// PrintCard · la ventana. El montaje y el retoque están en montaje.js, el color en pantalla en icc.js y los PDF ya montados en pdfmontado.js.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const el = (t, props = {}, ...hijos) => { const e = Object.assign(document.createElement(t), props); e.append(...hijos); return e; };
const MANDOS = [['claridad', 'Claridad', 'Izquierda: más oscuro. Derecha: más claro.'], ['intensidad', 'Intensidad del color', 'Izquierda: más apagado. Derecha: más vivo.'], ['cian', 'Cian', 'Izquierda: menos cian (más rojizo). Derecha: más cian.'],
  ['magenta', 'Magenta', 'Izquierda: menos magenta (más verdoso). Derecha: más magenta.'], ['amarillo', 'Amarillo', 'Izquierda: menos amarillo (más azulado). Derecha: más amarillo.'], ['negro', 'Negro', 'Izquierda: menos negro en las sombras. Derecha: más. El texto negro no cambia.']];
const signo = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n), decimal = n => n.toLocaleString(INTERFAZ, { maximumFractionDigits: 1 });
const textoRetoque = r => MANDOS.filter(([k]) => r[k]).map(([k]) => `${TR(k[0].toUpperCase() + k.slice(1))} ${signo(r[k])}`).join(', ') || TR('Sin retoque'); // lo que hay que poner en el programa para repetirlo
const s_ = n => n === 1 ? '' : 's'; // plural
const status = t => { $('#status').textContent = t; };
const espera = t => { $('#espera').hidden = !t; $('#espera').textContent = t || ''; };

// ---------- hilos: el trabajo pesado se reparte y la ventana sigue respondiendo ----------
const HILOS = {
  libres: [], n: 0, cola: [], max: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)),
  // prepara() da la tarea y se llama cuando hay un hilo libre: así no se leen todos los archivos a la vez
  haz(prepara) { return new Promise((ok, ko) => { this.cola.push([prepara, ok, ko]); this.sigue(); }); },
  async sigue() {
    if (!this.cola.length || !this.libres.length && this.n >= this.max) return;
    const [prepara, ok, ko] = this.cola.shift(), w = this.libres.pop() || (this.n++, new Worker('app/montaje.js')); let roto = false;
    try {
      const t = await prepara(), pasa = [t.datos || t.p?.datos].filter(Boolean).map(d => d.buffer || d);
      ok(await new Promise((si, no) => { w.onmessage = e => e.data.error ? no(new Error(e.data.error)) : si(e.data.r); w.onerror = e => { roto = true; no(new Error(e.message || 'Falta memoria para abrir ese archivo.')); }; w.postMessage(t, pasa); }));
    } catch (e) { ko(e); }
    if (roto) { w.terminate(); this.n--; } else this.libres.push(w); this.sigue();
  },
};

// ---------- estado ----------
const CLAVE = 'makecard.printcard'; let guardado = {}; try { guardado = JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) {}
let cartas = [], sel = new Set(), actual = 0, reverso = false, pdf = null, paginas = new Set(), exportaciones = [], ocupado = false, turnoAbrir = 0;
const retoque = Object.fromEntries(RETOQUES.map(k => [k, Math.max(-50, Math.min(50, Math.round(+guardado.retoque?.[k] || 0)))]));
let casillas = (Array.isArray(guardado.casillas) ? guardado.casillas : []).filter(r => r && typeof r === 'object').slice(0, 9);
const medidas = () => MEDIDAS.find(m => m.id === $('#medidas').value) || MEDIDAS[0];
const limite = () => { if (!$('#limita').checked) return 0; const n = +$('#tinta').value; return n >= 200 && n <= 400 ? n : null; };
const guarda = () => { try { localStorage.setItem(CLAVE, JSON.stringify({ retoque, casillas, medidas: $('#medidas').value, calidad: $('#calidad').value, guardados, apartes: anotaApartes(), limita: $('#limita').checked, tinta: limite() || 300 })); } catch (e) {} pintaGuardados(); };

function modal(titulo, clase = '') {
  const m = $('#modal'), caja = el('div', { className: 'mbox ' + clase }), cierra = () => { m.style.display = 'none'; m.replaceChildren(); };
  const x = el('button', { textContent: 'Cerrar', onclick: cierra }); caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-modal', 'true');
  caja.append(el('div', { className: 'row', style: 'justify-content:space-between;align-items:center' }, el('h2', { textContent: titulo, style: 'margin:0;font-size:17px' }), x)); m.replaceChildren(caja); m.style.display = 'flex'; m.onclick = e => { if (e.target === m) cierra(); }; x.focus(); return { caja, cierra };
}
function aviso(titulo, texto) { modal(titulo).caja.append(el('p', { textContent: texto })); }

// ---------- abrir ----------
const TIFF_CARTA = /^(.+)-([ab])\.(tiff?|jpe?g)$/i; let numArchivo = 0;
const suelto = (blob, nombre) => { blob.idCara = `c${numArchivo++}`; blob.nombreCara = nombre; return blob; };
const numerico = new Intl.Collator('es', { numeric: true });
// Los archivos NOMBRE-a y NOMBRE-b, por carpetas. Si se abre «salida» entera, hay una carpeta por exportación: se enseña la última
function abreArchivos(archivos) {
  const p = archivos.find(a => /\.pdf$/i.test(a.name)), dirs = new Map(); let otros = 0;
  for (const a of archivos) {
    const m = TIFF_CARTA.exec(a.name); if (!m) { if (/\.(tiff?|png|jpe?g)$/i.test(a.name)) otros++; continue; }
    const d = (a.ruta || a.webkitRelativePath || '').split('/').slice(0, -1).join('/'), c = dirs.get(d) || dirs.set(d, new Map()).get(d); (c.get(m[1]) || c.set(m[1], { nombre: m[1], copias: 1 }).get(m[1]))[m[2].toLowerCase() === 'a' ? 'anverso' : 'reverso'] = suelto(a, a.name);
  }
  if (!dirs.size) return p ? abrePDF(p) : aviso('No hay cartas', otros ? 'Las cartas tienen que ser TIFF en CMYK y acabar en «-a» (anverso) y «-b» (reverso): Lugar-a.tif y Lugar-b.tif. Son los que crea «Exportar» en la versión descargable de MakeCard.' : 'Aquí no hay archivos …-a.tif y …-b.tif. Son los que crea «Exportar» en la versión descargable de MakeCard, dentro de la carpeta salida/.');
  exportaciones = [...dirs].sort((a, b) => numerico.compare(b[0], a[0])).map(([d, c]) => ({ nombre: d.split('/').pop() || d, cartas: [...c.values()].sort((a, b) => numerico.compare(a.nombre, b.nombre)) }));
  $('#carpetas').hidden = exportaciones.length < 2; $('#carpetas').replaceChildren(...exportaciones.map((e, i) => el('option', { value: i, textContent: e.nombre }))); abreCartas(exportaciones[0]);
}
function abreCartas(e) {
  turnoAbrir++; cierraPDF(); cartas = e.cartas; vistas.clear(); const una = cartas.find(c => c.nombre.startsWith('1-')); $('#titulo').value = e.titulo ?? (una ? una.nombre.slice(2).replace(/_/g, ' ') : '');
  for (const c of cartas) c.aparte = apartes.get(c.nombre) || null; const n = conAparte(cartas).length; entra('cartas'); if (n) resultado([['', `Cartas que conservan su retoque aparte de la última vez: ${n}.`]]);
}
async function abrePDF(archivo) {
  const turno = ++turnoAbrir; $('#pc').classList.contains('vacio') || espera('Abriendo el PDF…'); status('Abriendo el PDF…');
  try {
    const p = await PDFMontado.abrir(archivo, HILOS); if (turno !== turnoAbrir) return p.cerrar();
    if (!p.paginas.some(q => q.lista.length)) { p.cerrar(); return aviso('No hay cartas en CMYK', 'Las imágenes de ese PDF no están en CMYK, y este retoque trabaja sobre las tintas. No se puede retocar aquí.'); }
    cierraPDF(); pdf = p; cartas = []; vistas.clear(); paginas = new Set([...p.paginas.keys()].filter(i => p.paginas[i].lista.length)); $('#carpetas').hidden = true; entra('pdf');
    const otras = p.paginas.filter(q => q.otras).length; if (otras) resultado([['aviso', `Hay imágenes que no están en CMYK (páginas con alguna: ${otras}). Esas se quedarán como están.`]]);
  } catch (e) { aviso('No se puede abrir', e.message); } finally { if (turno === turnoAbrir) { espera(); status(''); } }
}
function cierraPDF() { pdf?.cerrar(); pdf = null; }
function entra(modo) {
  const p = modo === 'pdf'; $('#pc').classList.remove('vacio'); document.body.classList.toggle('sinCartas', p); $('#fCopias').hidden = p; $('#fPaginas').hidden = !p; $('#caras').hidden = p; $('#prueba').disabled = $('#revisa').disabled = p; $('#tLista').textContent = p ? 'Páginas' : 'Cartas'; $('#crear').textContent = p ? 'Guardar el PDF retocado' : 'Crear el PDF'; $('#crear').disabled = false;
  resultado([]); sel = new Set(); actual = p ? Math.max(0, pdf.paginas.findIndex(q => q.lista.length)) : 0; sel.add(actual); zoom = 0; fijo = false; lugar = null; medidaVista = ''; donde = base = null; lienzos.forEach(c => { c.width = c.width; }); pintaLista(); pintaMandos(); pinta();
}
async function abreEjemplo() {
  status('Abriendo el ejemplo…');
  try {
    const E = await (await fetch('ejemplos/printcard/cartas.json')).json(), hechos = new Map(), baja = n => { if (!hechos.has(n)) hechos.set(n, fetch(`ejemplos/printcard/${n}`).then(async r => { if (!r.ok) throw new Error(); return suelto(await r.blob(), n); })); return hechos.get(n); };
    const lista = await Promise.all(E.cartas.map(async c => ({ nombre: INTERFAZ === 'en' ? c.en : c.es, copias: c.copias, anverso: await baja(c.anverso), reverso: await baja(c.reverso) })));
    exportaciones = []; $('#carpetas').hidden = true; abreCartas({ cartas: lista, titulo: TR('Ejemplo') }); status('');
  } catch (e) { status(''); aviso('No se puede abrir', 'No se ha podido cargar el ejemplo. Comprueba tu conexión.'); }
}

// Las cartas que mandan EscCard y HeroCard (enviar.js), ya en CMYK. La dirección lleva ?envio=…: al recargar se vuelven a pedir
let esperado = new URLSearchParams(location.search).get('envio');
function recibe(E) {
  if (E.id !== esperado) return; esperado = null; espera(); status('');
  for (const c of E.cartas) for (const k of ['anverso', 'reverso']) if (c[k] && !c[k].idCara) suelto(c[k], `${c.nombre}-${k === 'anverso' ? 'a' : 'b'}.tif`);
  $('#limita').checked = !!E.tinta; if (E.tinta) $('#tinta').value = E.tinta; exportaciones = []; $('#carpetas').hidden = true; abreCartas({ cartas: E.cartas, titulo: E.titulo });
}
addEventListener('message', e => {
  if (e.origin !== location.origin || !esperado) return;
  if (e.data?.envio === esperado) e.source.postMessage({ pideEnvio: esperado }, location.origin); else if (e.data?.cartasEnvio) recibe(e.data.cartasEnvio);
});
function pideEnvio() {
  if (!esperado) return; status('Recibiendo las cartas…'); try { opener?.postMessage({ pideEnvio: esperado }, location.origin); } catch (e) {}
  setTimeout(() => { if (!esperado) return; esperado = null; status(''); aviso('No han llegado las cartas', 'La ventana desde la que se mandaron ya no las tiene. Vuelve a ella y pulsa otra vez ⇩ Exportar → PrintCard.'); }, 15000);
}

// ---------- lista ----------
const bonito = n => n.replace(/_/g, ' ');
function pintaLista() {
  const L = $('#lista'), sube = L.scrollTop;
  if (pdf) L.replaceChildren(...pdf.paginas.map((q, i) => { const hay = q.lista.length > 0, ch = el('input', { type: 'checkbox', checked: paginas.has(i), disabled: !hay, title: 'Retocar esta página', tabIndex: -1, onclick: e => { e.stopPropagation(); paginas.has(i) ? paginas.delete(i) : paginas.add(i); pintaLista(); pinta(); } }); return fila(i, [el('span', { textContent: `Página ${i + 1}` + (hay ? '' : ' (sin cartas en CMYK)') }), ch], !paginas.has(i)); }));
  else L.replaceChildren(...cartas.map((c, i) => { const n = el('span', { textContent: bonito(c.nombre), title: bonito(c.nombre) }); n.setAttribute('translate', 'no'); return fila(i, [n, ...(c.aparte ? [el('i', { textContent: '●', title: 'Tiene un retoque aparte' })] : []), el('b', { textContent: '×' + c.copias })], !c.copias); }));
  L.scrollTop = sube;
  if (pdf) { $('#total').textContent = `Páginas que se retocan: ${paginas.size} de ${pdf.paginas.length}`; return; }
  const n = cartas.reduce((s, c) => s + c.copias, 0), h = Math.ceil(n / POR_HOJA), libres = h * POR_HOJA - n;
  $('#total').textContent = !n ? 'Ninguna carta' : `${n} carta${s_(n)} en ${h} hoja${s_(h)} A4 a doble cara.` + (libres ? ` Huecos libres en la última: ${libres}.` : '');
}
function fila(i, hijos, fuera) { const d = el('div', { className: (sel.has(i) ? 'sel' : '') + (fuera ? ' fuera' : ''), onclick: e => elige(i, e) }, ...hijos); d.setAttribute('role', 'option'); d.setAttribute('aria-selected', sel.has(i)); return d; }
function elige(i, e = {}) {
  if (e.shiftKey && !pdf) { const [a, b] = [Math.min(i, actual), Math.max(i, actual)]; for (let k = a; k <= b; k++) sel.add(k); }
  else if ((e.ctrlKey || e.metaKey) && !pdf) { if (sel.has(i) && sel.size > 1) { sel.delete(i); i = [...sel].at(-1); } else sel.add(i); }
  else sel = new Set([i]);
  actual = i; pintaLista(); $('#lista').children[i]?.scrollIntoView({ block: 'nearest' }); pintaMandos(); pinta();
}
const ponCara = r => { reverso = r; $$('#caras button').forEach(b => b.classList.toggle('on', (b.dataset.r === '1') === r)); pintaMandos(); };
const cuantas = () => pdf ? pdf.paginas.length : cartas.length, otra = d => { const n = cuantas(); if (n) elige((actual + d + n) % n); };

// ---------- vista: una cara o una página, con zoom ----------
const vistas = new Map(); let zoom = 0, cx = 0, cy = 0, donde = null, medidaVista = '', base = null, turno = 0, pedida = 0, lugar = null, fijo = false, arrastre = null, TABLA0 = null; const TABLAS = new Map();
const lados = $$('.lienzo'), lienzos = $$('.lienzo canvas'), dpr = () => Math.min(2, window.devicePixelRatio || 1);
// La tabla de color del perfil de las cartas; si no llevan ninguno, FOGRA39 (papel estucado)
async function tablaDe(icc) {
  const libre = () => TABLA0 ||= fetch('app/libs/FOGRA39L.icc').then(async r => tablaICC(new Uint8Array(await r.arrayBuffer()))); if (!icc) return libre();
  const k = `${icc.length}-${icc.slice(0, 400).join()}`; if (!TABLAS.has(k)) { let t; try { t = tablaICC(icc); } catch (e) { t = await libre(); } TABLAS.set(k, t); } return TABLAS.get(k);
}
function leeVista(a) { // las últimas caras abiertas se quedan leídas
  if (!vistas.has(a)) { if (vistas.size > 14) vistas.delete(vistas.keys().next().value); const p = HILOS.haz(async () => ({ tarea: 'leer', datos: await a.arrayBuffer() })).then(async c => ({ ...c, T: await tablaDe(c.icc) })); p.catch(() => vistas.delete(a)); vistas.set(a, p); }
  return vistas.get(a);
}
const pinta = () => { if (!pedida) pedida = requestAnimationFrame(() => { pedida = 0; dibuja().catch(e => fallaVista(e)); }); };
function fallaVista(e) { donde = base = null; lugar = null; lienzos.forEach(c => { c.width = c.width; }); espera(e.message); miraPunto(); }
// El retoque, como saldrá: en un PDF, solo en lo que es carta y en las páginas elegidas
const aplica = u8 => pdf && !paginas.has(actual) ? u8 : limitarTinta(retocar(u8, puesto()), limite() || 0)[0];
async function dibuja() {
  if (!cuantas()) return; const mio = ++turno; let f, tapa;
  const c = cartas[actual], cara = c && (reverso ? c.reverso : c.anverso);
  $('#nombre').textContent = pdf ? '' : bonito(c.nombre); $('#nota').textContent = pdf ? `Página ${actual + 1}` + (paginas.has(actual) ? '' : ' (no se retoca)') : '';
  if (pdf) { const q = pdf.paginas[actual]; f = { w: q.w, h: q.h, T: await tablaDe(pdf.icc), id: actual }; }
  else { if (!cara) throw new Error('A esta carta le falta esa cara.'); tapa = setTimeout(() => mio === turno && espera('Abriendo la carta…'), 250); try { f = await leeVista(cara); } catch (e) { if (mio !== turno) return; throw new Error(`${cara.nombreCara}: ${TR(e.message)}`); } finally { clearTimeout(tapa); } f = { ...f, id: cara.idCara }; }
  if (mio !== turno) return; const r = dpr(), w = lados[0].clientWidth, h = lados[0].clientHeight; if (w < 20 || h < 20) return;
  if (medidaVista !== `${f.w}x${f.h}`) { medidaVista = `${f.w}x${f.h}`; zoom = 0; lugar = null; fijo = false; }
  const cabe = Math.min(w / f.w, h / f.h), esc = Math.max(cabe, zoom); if (esc === cabe) zoom = 0;
  const centro = (v, lado, hueco) => lado * esc <= hueco ? lado / 2 : Math.min(Math.max(v, hueco / 2 / esc), lado - hueco / 2 / esc); cx = centro(cx, f.w, w); cy = centro(cy, f.h, h);
  const x0 = Math.max(0, cx - w / 2 / esc), y0 = Math.max(0, cy - h / 2 / esc), x1 = Math.min(f.w, cx + w / 2 / esc), y1 = Math.min(f.h, cy + h / 2 / esc), W = Math.max(1, Math.round((x1 - x0) * esc * r)), H = Math.max(1, Math.round((y1 - y0) * esc * r));
  const clave = [pdf ? 'p' : 'c', f.id, x0, y0, x1, y1, esc, W, H].join();
  if (base?.clave !== clave || base.f.T !== f.T) {
    let b; if (pdf) { tapa = setTimeout(() => mio === turno && espera('Abriendo la página…'), 250); try { b = await pdf.trozo(actual, x0, y0, W, H, esc * r); } finally { clearTimeout(tapa); } if (mio !== turno) return; b.foto = mezcla(b.u8, b, f.T); }
    else { const a = Math.max(0, Math.floor(x0) - 3), d = Math.max(0, Math.floor(y0) - 3), e = Math.min(f.w, Math.ceil(x1) + 3), g = Math.min(f.h, Math.ceil(y1) + 3), t = new Uint8Array((e - a) * (g - d) * 4); for (let y = d; y < g; y++) t.set(f.u8.subarray((y * f.w + a) * 4, (y * f.w + e) * 4), (y - d) * (e - a) * 4); // se retoca a tamaño real y después se reduce: el texto se ve como saldrá
      b = { u8: t, caja: [e - a, g - d, x0 - a, y0 - d, x1 - a, y1 - d] }; b.foto = aPantalla(escalar(t, ...b.caja, W, H), f.T); }
    base = { ...b, clave, f };
  }
  espera();
  const v = aplica(base.u8), fotos = [base.foto, v === base.u8 ? base.foto : base.caja ? aPantalla(escalar(v, ...base.caja, W, H), f.T) : mezcla(v, base, f.T)]; donde = { ox: w / 2 - cx * esc, oy: h / 2 - cy * esc, esc };
  lienzos.forEach((k, i) => { k.width = Math.round(w * r); k.height = Math.round(h * r); k.getContext('2d').putImageData(new ImageData(fotos[i], W, H), Math.round((donde.ox + x0 * esc) * r), Math.round((donde.oy + y0 * esc) * r)); });
  $('#zoom').textContent = `${Math.round(esc * 100)} %`; miraPunto();
}
function mezcla(u8, { parte, fondo }, T) { const c = aPantalla(u8, T); for (let o = 0, i = 0; o < parte.length; o++, i += 4) { const p = parte[o] / 255; if (p === 1) continue; c[i] = fondo[i] + c[i] * p; c[i + 1] = fondo[i + 1] + c[i + 1] * p; c[i + 2] = fondo[i + 2] + c[i + 2] * p; c[i + 3] = 255; } return c; }
function acerca(por, e) {
  if (!donde) return; const w = lados[0].clientWidth, h = lados[0].clientHeight, [fw, fh] = medidaVista.split('x').map(Number), cabe = Math.min(w / fw, h / fh), x = e ? e.offsetX : w / 2, y = e ? e.offsetY : h / 2, ux = (x - donde.ox) / donde.esc, uy = (y - donde.oy) / donde.esc;
  const z = Math.max(cabe, Math.min(12, donde.esc * por)); zoom = z; cx = ux - (x - w / 2) / z; cy = uy - (y - h / 2) / z; donde = { ox: w / 2 - cx * z, oy: h / 2 - cy * z, esc: z }; pinta(); // el punto que está bajo el ratón no se mueve
}

// ---------- lupa: el mismo punto en las dos imágenes, ampliado y con el porcentaje de cada tinta ----------
const bajo = e => { const [fw, fh] = medidaVista.split('x').map(Number), x = Math.floor((e.offsetX - donde.ox) / donde.esc), y = Math.floor((e.offsetY - donde.oy) / donde.esc); return x >= 0 && y >= 0 && x < fw && y < fh ? [x, y] : null; };
const marcasPunto = lados.map(l => { const m = el('div'); m.style.cssText = 'position:absolute;width:15px;height:15px;margin:-7.5px;border:1.5px solid #fff;border-radius:50%;box-shadow:0 0 0 1.5px #000,inset 0 0 0 1px #000;pointer-events:none;display:none'; l.append(m); return m; });
let turnoLupa = 0, lupaPend = false;
function miraPunto() { if (lupaPend) return; lupaPend = true; requestAnimationFrame(async () => { lupaPend = false; try { await pintaLupa(); } catch (e) {} }); }
async function pintaLupa() {
  const mio = ++turnoLupa, R = 6, lu = $$('.lupas canvas'), filas = $$('#lupa tbody tr'), vacia = () => { lu.forEach(c => { c.width = 117; }); filas.forEach(f => [1, 2, 3].forEach(i => { f.cells[i].textContent = i < 3 ? '–' : ''; })); };
  marcasPunto.forEach(m => { m.style.display = lugar && donde ? 'block' : 'none'; if (lugar && donde) { m.style.left = donde.ox + (lugar[0] + .5) * donde.esc + 'px'; m.style.top = donde.oy + (lugar[1] + .5) * donde.esc + 'px'; } });
  $('#tLupa').textContent = fijo ? 'Punto fijado: sigue ahí al mover los mandos. Púlsalo para soltarlo.' : 'Pasa el ratón por la carta. Pulsa para dejar fijo un punto.';
  if (!lugar || !base || !donde) return vacia(); const n = 2 * R + 1, [px, py] = lugar, f = base.f; let u8 = new Uint8Array(n * n * 4), b = null;
  if (pdf) { const id = actual; b = await pdf.trozo(actual, px - R, py - R, n, n, 1); if (mio !== turnoLupa || id !== actual) return; u8 = b.u8; }
  else for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (Math.max(0, Math.min(f.h - 1, py - R + y)) * f.w + Math.max(0, Math.min(f.w - 1, px - R + x))) * 4; u8.set(f.u8.subarray(i, i + 4), (y * n + x) * 4); }
  const v = aplica(u8), m = (R * n + R) * 4, carta = !b || b.parte[R * n + R] > 127;
  [u8, v].forEach((z, k) => { const t = el('canvas', { width: n, height: n }); t.getContext('2d').putImageData(new ImageData(b ? mezcla(z, b, f.T) : aPantalla(z, f.T), n, n), 0, 0); const g = lu[k].getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, 117, 117); g.strokeStyle = '#000'; g.strokeRect(R * 9 - .5, R * 9 - .5, 10, 10); g.strokeStyle = '#fff'; g.strokeRect(R * 9 + .5, R * 9 + .5, 8, 8); });
  if (!carta) { filas.forEach(q => [1, 2, 3].forEach(i => { q.cells[i].textContent = i < 3 ? '–' : ''; })); return; }
  const pc = z => [...z.subarray(m, m + 4), z[m] + z[m + 1] + z[m + 2] + z[m + 3]].map(x => Math.round(x * 100 / 255)), A = pc(u8), D = pc(v);
  filas.forEach((q, i) => { q.cells[1].textContent = A[i] + ' %'; q.cells[2].textContent = D[i] + ' %'; q.cells[3].textContent = D[i] === A[i] ? '=' : signo(D[i] - A[i]); });
}

const retoqueLimpio = r => ({ nombre: String(r?.nombre ?? '').trim().slice(0, 60), ...Object.fromEntries(RETOQUES.map(k => [k, Math.max(-50, Math.min(50, Math.round(+r?.[k] || 0)))])) });

// ---------- retoque aparte: algunas cartas llevan el suyo y las demás, el de todas ----------
// carta.aparte = { claridad, …, reverso: si también va en el reverso }. No se cambia por dentro: se pone uno nuevo. Se recuerda por el nombre de la carta
const conAparte = l => l.filter(c => c.aparte), elegidas = () => [...sel].map(i => cartas[i]).filter(Boolean);
const apartes = new Map((Array.isArray(guardado.apartes) ? guardado.apartes : []).filter(x => Array.isArray(x) && typeof x[0] === 'string' && x[1]).map(([n, r]) => { const { nombre, ...v } = retoqueLimpio(r); return [n, { ...v, reverso: !!r.reverso }]; }));
function anotaApartes() { for (const c of cartas) { apartes.delete(c.nombre); if (c.aparte) apartes.set(c.nombre, c.aparte); } return [...apartes].slice(-500); }
const puesto = () => pdf ? retoque : retoqueDe(cartas[actual], reverso, retoque), suyo = () => puesto() !== retoque; // el de la cara que se está viendo
// Los mandos cambian el de todas o, si la carta que se ve tiene el suyo, el de las elegidas que lo tengan
function cambia(r) {
  if (!suyo()) Object.assign(retoque, r); else for (const c of elegidas()) if (retoqueDe(c, reverso, null)) c.aparte = { ...c.aparte, ...r };
  guarda(); pinta();
}
function ponAparte() { const de = cartas[actual].aparte || { ...retoque, reverso }; for (const c of elegidas()) c.aparte ||= { ...de }; guarda(); pintaLista(); pintaMandos(); pinta(); }
function quitaAparte() { for (const c of elegidas()) c.aparte = null; guarda(); pintaLista(); pintaMandos(); pinta(); }
function pintaMandos() {
  const r = puesto(), el_ = pdf ? [] : elegidas(), con = conAparte(el_), n = el_.length, total = conAparte(cartas).length, mio = suyo(), k = el_.filter(c => retoqueDe(c, reverso, null)).length;
  for (const t of RETOQUES) $('#r_' + t).value = $('#n_' + t).value = r[t] || 0; pintaGuardados();
  $('#tColor').textContent = !mio ? 'Color de todas las cartas' : k === 1 ? 'Color aparte de esta carta' : `Color aparte de ${k} cartas`; $('#tColor').classList.toggle('mio', mio);
  $('#alcance').hidden = !n; $('#aparte').hidden = con.length === n; $('#aparte').textContent = n === 1 ? 'Retoque aparte para esta carta' : `Retoque aparte para las ${n} elegidas`;
  $('#quitaAparte').hidden = $('#fAparteRev').hidden = !con.length; $('#aparteRev').checked = !!(cartas[actual]?.aparte || con[0]?.aparte)?.reverso;
  $('#tAparte').textContent = mio ? 'Las demás cartas no cambian.' : cartas[actual]?.aparte ? 'Este reverso lleva el retoque de todas las cartas.' : total ? `Cartas con retoque aparte, que aquí no cambian: ${total}.` : 'Para cambiar solo algunas, elígelas en la lista (con Ctrl, varias).';
}

// ---------- mandos ----------
function montaMandos() {
  $('#mandos').append(...MANDOS.map(([k, t, ayuda]) => {
    const r = el('input', { type: 'range', min: -50, max: 50, step: 1, value: retoque[k], id: 'r_' + k }), n = el('input', { type: 'number', min: -50, max: 50, value: retoque[k], id: 'n_' + k }), l = el('label', { textContent: t }), d = el('div', { className: 'mando', title: ayuda }, el('i', { className: k }), l, r, n); l.htmlFor = r.id; n.setAttribute('aria-label', t);
    const pon = v => cambia({ [k]: Math.max(-50, Math.min(50, Math.round(+v || 0))) }); r.oninput = () => { n.value = r.value; pon(r.value); }; n.oninput = () => { pon(n.value); r.value = puesto()[k]; }; n.onblur = () => { n.value = puesto()[k]; }; r.ondblclick = () => { r.value = n.value = 0; pon(0); }; return d;
  }));
  $('#lupa tbody').append(...[...RETOQUES.slice(2), 'total'].map(k => el('tr', {}, el('td', {}, ...(k === 'total' ? ['Total'] : [el('i', { className: k }), k[0].toUpperCase() + k.slice(1)])), el('td'), el('td'), el('td'))));
}
function ponRetoque(r) { cambia(Object.fromEntries(RETOQUES.map(k => [k, r[k] || 0]))); pintaMandos(); }

// ---------- retoques guardados con nombre ----------
// Van y vienen en un archivo que también lee el Montador A4 del PC: { app: 'montador-a4', retoques: [{ nombre, claridad, … }] }
const mismoRetoque = (a, b) => RETOQUES.every(k => (a[k] || 0) === (b[k] || 0));
let guardados = (Array.isArray(guardado.guardados) ? guardado.guardados : []).map(retoqueLimpio).filter(r => r.nombre);
function pintaGuardados() {
  const s = $('#guardados'), i = guardados.findIndex(r => mismoRetoque(r, puesto())); s.hidden = !guardados.length;
  s.replaceChildren(el('option', { value: '', textContent: 'Usar un retoque guardado…' }), ...guardados.map((r, i) => { const o = el('option', { value: i, textContent: r.nombre }); o.setAttribute('translate', 'no'); return o; })); s.value = i < 0 ? '' : i; // el que está puesto, si es uno de ellos
}
const cambiaGuardados = l => { guardados = l.sort((a, b) => numerico.compare(a.nombre, b.nombre)); guarda(); };
// Los de un archivo se añaden. Si ya hay otro distinto con ese nombre, entra como «Nombre (2)»
function juntaRetoques(lista, nuevos) {
  const r = [...lista]; let n = 0;
  for (const x of nuevos.map(retoqueLimpio).filter(q => q.nombre)) { let nombre = x.nombre, k = 1; while (r.some(q => q.nombre === nombre && !mismoRetoque(q, x))) nombre = `${x.nombre} (${++k})`; if (!r.some(q => q.nombre === nombre)) { r.push({ ...x, nombre }); n++; } }
  return [r, n];
}
function ventanaGuardados() {
  const { caja, cierra } = modal('Retoques guardados', 'guardados'), lista = el('div', { className: 'lguardados' }), nombre = el('input', { type: 'text', maxLength: 60, placeholder: 'Por ejemplo: papel mate', spellcheck: false }), av = el('p', { className: 'suave' }), arch = el('input', { type: 'file', accept: '.json,application/json', hidden: true }), baja = el('button', { textContent: '⇩ Pasarlos a un archivo' }), di = t => { av.textContent = t; };
  const ve = () => {
    baja.disabled = !guardados.length;
    lista.replaceChildren(...guardados.length ? guardados.map(r => { const n = el('b', { textContent: r.nombre }), v = el('small', { textContent: textoRetoque(r) }); for (const x of [n, v]) x.setAttribute('translate', 'no'); return el('div', {}, el('span', {}, n, v), el('button', { textContent: 'Usar', onclick: () => { ponRetoque(r); cierra(); } }), el('button', { textContent: 'Borrar', onclick: () => { if (confirm(`¿Borrar el retoque «${r.nombre}»?`)) { cambiaGuardados(guardados.filter(q => q !== r)); di(''); ve(); } } })); }) : [el('p', { className: 'suave', textContent: 'Aún no hay ninguno.' })]);
  };
  const pon = () => {
    const n = nombre.value.trim(); if (!n) { di('Escribe un nombre.'); return nombre.focus(); } const ya = guardados.find(r => r.nombre === n);
    if (ya && !mismoRetoque(ya, puesto()) && !confirm(`Ya hay un retoque «${n}». ¿Cambiarlo por el de ahora?`)) return; cambiaGuardados([...guardados.filter(r => r !== ya), retoqueLimpio({ ...puesto(), nombre: n })]); nombre.value = ''; di('Guardado en este navegador.'); ve();
  };
  nombre.onkeydown = e => { if (e.key === 'Enter') pon(); }; baja.onclick = () => { const u = URL.createObjectURL(new Blob([JSON.stringify({ app: 'montador-a4', retoques: guardados }, null, 1)], { type: 'application/json' })); el('a', { href: u, download: TR('Retoques de imprenta') + '.json' }).click(); setTimeout(() => URL.revokeObjectURL(u), 4000); };
  arch.onchange = async () => { const f = arch.files[0]; arch.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.retoques)) throw new Error(); const [l, n] = juntaRetoques(guardados, d.retoques); cambiaGuardados(l); di(n ? `Retoques añadidos: ${n}.` : 'Ya tenías todos los retoques de ese archivo.'); ve(); } catch (e) { di('Ese archivo no tiene retoques guardados.'); } };
  const actual = el('small', { textContent: textoRetoque(puesto()) }); actual.setAttribute('translate', 'no');
  caja.append(el('h3', { textContent: 'Guardar el que hay puesto ahora' }), el('p', { className: 'suave' }, actual), el('div', { className: 'row' }, nombre, el('button', { className: 'primario', textContent: 'Guardar', onclick: pon })), av, el('h3', { textContent: 'Guardados' }), lista,
    el('p', { className: 'suave', textContent: 'Se guardan en este navegador. Con un archivo los pasas a otro ordenador o al Montador A4 del PC.' }), el('div', { className: 'row' }, baja, el('button', { textContent: '⇪ Añadir los de un archivo', onclick: () => arch.click() }), arch)); ve(); nombre.focus();
}

function pintaCasillas() { const s = $('#casillas'); s.hidden = !casillas.length; s.replaceChildren(el('option', { value: '', textContent: 'Usar una casilla de la prueba…' }), ...casillas.map((r, i) => { const o = el('option', { value: i, textContent: `${i + 1} · ${textoRetoque(r)}` }); o.setAttribute('translate', 'no'); return o; })); s.value = ''; }

// ---------- PDF ----------
// Un rótulo dibujado a 1 bit, para que el PDF no necesite tipografías
function rotulo(texto, alto = 80) {
  const c = el('canvas'), g = c.getContext('2d', { willReadFrequently: true }), letra = `${alto * .75}px Arial, "Liberation Sans", Helvetica, sans-serif`; g.font = letra; const w = Math.ceil(g.measureText(texto).width) + 8; c.width = w; c.height = alto;
  g.font = letra; g.fillText(texto, 4, alto * .75); const d = g.getImageData(0, 0, w, alto).data, linea = w + 7 >> 3, bits = new Uint8Array(linea * alto); for (let y = 0; y < alto; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 127) bits[y * linea + (x >> 3)] |= 128 >> (x & 7); return { w, h: alto, bits };
}
const huella = async b => { try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].join(); } catch (e) { return null; } }; // para guardar una sola vez las traseras repetidas
// Una cara retocada y comprimida, lista para el PDF
function hazCara(tinta, jpeg) {
  return async (a, r) => { let clave; const p = await HILOS.haz(async () => { const b = await a.arrayBuffer(); clave = await huella(b) || a.idCara; return { tarea: 'cara', datos: b, retoque: { ...r }, tinta, jpeg }; }).catch(e => { throw new Error(`${a.nombreCara}: ${TR(e.message)}`); }); return { ...p, clave }; };
}
const hoy = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`; };
const limpio = s => s.replace(/[^\p{L}\p{N}_\- ]/gu, '').trim(), megas = b => b.size < 1e6 ? decimal(b.size / 1e6) : String(Math.round(b.size / 1e6));
let ultimo = null;
function descarga(b, nombre) { if (ultimo) URL.revokeObjectURL(ultimo.url); ultimo = { url: URL.createObjectURL(b), nombre }; el('a', { href: ultimo.url, download: nombre }).click(); }
function resultado(lineas) {
  $('#resultado').replaceChildren(...lineas.map(([clase, t]) => el('p', { className: clase, textContent: t })));
  if (lineas[0]?.[0] === 'listo') { const n = el('p', { className: 'suave', textContent: ultimo.nombre }); n.setAttribute('translate', 'no'); $('#resultado').append(n, el('a', { href: ultimo.url, target: '_blank', textContent: 'Abrir el PDF' }), ' · ', el('a', { href: ultimo.url, download: ultimo.nombre, textContent: 'Descargarlo otra vez' })); }
}
function trabaja(si) { ocupado = si; $('#revisa').disabled = si || !!pdf; for (const s of ['#crear', '#btnCarpeta', '#btnSueltas', '#btnPDF', '#btnEjemplo', '#carpetas']) $(s).disabled = si; $('#prueba').disabled = si || !!pdf; $('#avance').hidden = !si; $('#avance').value = 0; }
// ---------- revisión: avisa antes de crear el PDF, pero no lo impide ----------
let revision = null; // la última: { clave, R, vista }
const limiteRevision = () => limite() || Math.max(200, Math.min(400, +$('#tinta').value || 300)); // con el límite quitado se mide igual
const claveRevision = () => JSON.stringify([retoque, limiteRevision(), limite(), medidas().id, cartas.map(c => [c.nombre, !!c.copias, c.anverso?.idCara, c.reverso?.idCara, c.aparte])]);
const GRUPOS = [['error', () => 'No se pueden leer:', x => TR(x.texto)], ['falta', () => 'Les falta una cara, que saldrá en blanco:', x => ''], ['corta', () => 'No llegan al sangrado elegido: quedará un borde blanco fuera del corte.', x => ''], ['ppp', () => `Tienen poca resolución (menos de ${PPP_MIN} ppp) y pueden verse borrosas:`, x => x.ppp + ' ppp'],
  ['tinta', () => limite() ? `Pasan del ${limite()} % de tinta. Se bajará sola al crear el PDF:` : `Pasan del ${limiteRevision()} % de tinta y pueden manchar el papel. Para bajarla, marca «No pasar del»:`, x => x.max + ' %']];
const hayAvisos = R => R.error.length + R.falta.length + R.corta.length + R.ppp.length + (limite() ? 0 : R.tinta.length); // la tinta que se baja sola no hace parar
async function revisa() {
  const clave = claveRevision(); if (revision?.clave === clave) return revision; const r = { ...retoque }, t = limiteRevision(), hechas = new Map(); status('Revisando las cartas…');
  const medida = (a, c, rev) => { const suyo = retoqueDe(c, rev, r), k = `${a.idCara} ${firmaRetoque(suyo)}`; if (!hechas.has(k)) hechas.set(k, HILOS.haz(async () => ({ tarea: 'medir', datos: await a.arrayBuffer(), retoque: { ...suyo }, tinta: t })).catch(e => ({ error: e.message }))); return hechas.get(k); };
  const R = await revisar({ cartas: cartas.map(c => ({ ...c })), medidas: medidas(), medida, avance: v => { $('#avance').value = v; } }); return revision = { clave, R, vista: false };
}
function ventanaRevision({ R }, seguir) {
  revision.vista = true; const { caja, cierra } = modal('Revisión de las cartas', 'revision'), hay = GRUPOS.filter(([k]) => R[k].length);
  for (const [k, titulo, dato] of hay) {
    const suave = k === 'tinta' && limite(), l = el('div', { className: 'rgrupo' + (suave ? ' suave' : '') }, el('p', { textContent: titulo() }));
    l.append(el('div', {}, ...R[k].map(x => { const n = el('b', { textContent: bonito(cartas[x.i].nombre) }), d = dato(x); n.setAttribute('translate', 'no'); return el('button', { title: 'Ver esta carta', onclick: () => { cierra(); if (k !== 'falta') ponCara(x.cara === 'b'); else ponCara(x.cara === 'a'); elige(x.i); } }, n, ' ', el('span', { textContent: x.cara === 'a' ? 'anverso' : 'reverso' }), d ? ' · ' + d : ''); }))); caja.append(l);
  }
  if (!hayAvisos(R)) caja.append(el('p', { textContent: '✔ Todo bien: ninguna carta sin reverso, sin sangrado ni con poca resolución.' }));
  if (cartas.some(c => c.copias && !c.ppp)) caja.append(el('p', { className: 'suave', textContent: 'La resolución es la del archivo. Si una ilustración se agrandó dentro de la carta, aquí no se nota.' }));
  if (seguir) caja.append(el('div', { className: 'row' }, el('button', { className: 'primario', textContent: 'Crear el PDF igualmente', onclick: () => { cierra(); seguir(); } }), el('button', { textContent: 'Volver a las cartas', onclick: cierra })));
}
async function soloRevisar() {
  if (pdf || ocupado) return; if (limite() === null) return resultado([['error', 'La tinta máxima tiene que estar entre 200 y 400 %.']]); if (!cartas.some(c => c.copias)) return resultado([['error', 'No hay ninguna carta para montar.']]);
  trabaja(true); try { ventanaRevision(await revisa()); } catch (e) { console.error(e); aviso('Revisión de las cartas', e.message); } trabaja(false); status('');
}
async function crear(seguro) {
  const tinta = limite(), jpeg = +$('#calidad').value, avance = v => { $('#avance').value = v; }; if (tinta === null) return resultado([['error', 'La tinta máxima tiene que estar entre 200 y 400 %.']]);
  if (pdf && !paginas.size) return resultado([['error', 'Elige al menos una página para retocar.']]); if (pdf && !hayRetoque(retoque)) return resultado([['error', 'No hay ningún retoque puesto. Mueve primero algún mando.']]);
  if (!pdf && seguro !== true && cartas.some(c => c.copias)) {
    trabaja(true); resultado([]); let v; try { v = await revisa(); } catch (e) { console.error(e); } trabaja(false); status('');
    if (v && hayAvisos(v.R) && !v.vista) return ventanaRevision(v, () => crear(true)); // si ya la ha visto y no ha cambiado nada, no se repite
  }
  const r = { ...retoque }, m = medidas(), titulo = $('#titulo').value.trim(); trabaja(true); resultado([]); status(pdf ? 'Retocando las páginas…' : 'Montando las hojas…');
  try {
    if (pdf) {
      const x = await pdf.guardar(new Set(paginas), r, tinta, jpeg, avance); descarga(x.pdf, `${pdf.nombre.replace(/\.pdf$/i, '').replace(/ (retocado|adjusted) \d{4}-\d\d-\d\d [\d.]+$/, '')} ${TR('retocado')} ${hoy()}.pdf`);
      resultado([['listo', `Listo: ${paginas.size} página${s_(paginas.size)} de ${pdf.paginas.length} con el retoque, ${megas(x.pdf)} MB. El PDF original no ha cambiado.`], ...(x.bajadas ? [['', `Imágenes en las que se ha bajado la tinta al ${tinta} %: ${x.bajadas}.`]] : [])]);
    } else {
      const usa = cartas.filter(c => c.copias).map(c => ({ ...c })), propias = conAparte(usa), cara = hazCara(tinta, jpeg), nombres = l => l.slice(0, 6).join(', ') + (l.length > 6 ? '…' : '');
      const x = await montar({ cartas: usa, medidas: m, retoque: r, cara, rotulo, avance, textos: { hoja: (n, t, rev) => [titulo.slice(0, 40), TR(`Hoja ${n} de ${t}`), TR(rev ? 'Reverso' : 'Anverso')].filter(Boolean).join(' · ') } });
      descarga(x.pdf, `${TR('Imprenta A4')} ${limpio(titulo) ? limpio(titulo) + ' ' : ''}${hoy()}.pdf`);
      const sin = usa.filter(c => !c.anverso || !c.reverso).map(c => bonito(c.nombre)), cortas = [...x.tam].filter(([, t]) => Math.min(...t) < m.ancho + 2 * m.sangre - .1 || Math.max(...t) < m.alto + 2 * m.sangre - .1).map(([a]) => a.nombreCara);
      resultado([['listo', `Listo: ${x.cartas} carta${s_(x.cartas)} en ${x.hojas} hoja${s_(x.hojas)}, ${megas(x.pdf)} MB.`], ...(hayRetoque(r) || propias.some(c => hayRetoque(c.aparte)) ? [['', 'Lleva el retoque de color. Tus archivos no han cambiado.']] : []), ...(propias.length ? [['', `Cartas con su retoque aparte: ${propias.length}.`]] : []), ...(x.bajadas ? [['', `Caras en las que se ha bajado la tinta al ${tinta} %: ${x.bajadas}.`]] : []),
        ...(sin.length ? [['aviso', `Les falta una cara, que saldrá en blanco: ${nombres(sin)}.`]] : []), ...(cortas.length ? [['aviso', `No llegan al sangrado elegido y quedará un borde blanco fuera del corte: ${nombres(cortas)}.`]] : [])]);
    }
  } catch (e) { console.error(e); resultado([['error', `No se ha podido crear el PDF. ${e.message}`]]); }
  trabaja(false); status('');
}

// ---------- hoja de prueba ----------
const MODOS = [['retoques', 'La misma carta con 9 retoques', 'Para elegir sobre el papel. La carta es la que estás viendo. Pulsa una casilla para usar su retoque.'], ['cartas', '9 cartas con el retoque actual', 'Para ver cómo le sienta el retoque a cartas distintas.'], ['medias', '18 medias cartas: antes y después', 'De cada carta, la misma mitad dos veces: a la izquierda sin retoque y a la derecha con él.']];
function hojaPrueba() {
  if (pdf || !cartas.length) return; const { caja, cierra } = modal('Hoja de prueba', 'prueba'), cv = el('canvas'), nota = el('p', { className: 'hint' }), paso = el('input', { type: 'number', min: 5, max: 25, step: 5, value: 10 }), bot = el('button', { className: 'primario', textContent: 'Crear la hoja de prueba' }), av = el('p'); let modo = 'retoques', lista = [], turno = 0;
  const radios = MODOS.map(([k, t]) => el('label', {}, el('input', { type: 'radio', name: 'modo', value: k, checked: k === modo, onchange: () => { modo = k; ve(); } }), ' ', t)), filaPaso = el('label', {}, 'Diferencia entre casillas', ' ', paso); paso.oninput = () => ve();
  caja.append(el('div', { className: 'hprueba' }, el('div', {}, ...radios, filaPaso, nota, el('p', { textContent: 'Sale una hoja A4 por una cara, a tamaño real, con el número y los valores debajo de cada carta.' }), bot, av), cv));
  const cara = c => (reverso ? c.reverso : c.anverso) || c.anverso || c.reverso, corto = c => bonito(c.nombre.replace(/^\d+-/, '')).slice(0, 40);
  const prepara = () => {
    const de = c => retoqueDe(c, reverso && !!c.reverso, retoque); if (modo === 'retoques') return variantes(de(cartas[actual]), Math.max(1, Math.min(25, Math.round(+paso.value || 10)))).map(x => ({ archivo: cara(cartas[actual]), retoques: [x], texto: textoRetoque(x) }));
    let q = [...sel].sort((a, b) => a - b).map(i => cartas[i]); // sin elegir varias: nueve repartidas por todo el pedido, sin repetir carta
    if (q.length < 2) { q = [...new Map(cartas.filter(c => c.copias && !c.nombre.startsWith('00-')).map(c => [corto(c), c])).values()]; if (!q.length) q = cartas; if (q.length > 9) q = Array.from({ length: 9 }, (_, i) => q[Math.round(i * (q.length - 1) / 8)]); }
    return q.slice(0, 9).map(c => ({ archivo: cara(c), retoques: modo === 'cartas' ? [{ ...de(c) }] : [{}, { ...de(c) }], texto: corto(c) + (de(c) === retoque ? '' : ': ' + textoRetoque(de(c))) + (modo === 'cartas' ? '' : ` (${TR('antes | después')})`) }));
  };
  const K = 1240 / A4[0]; // la vista previa, a 150 ppp
  async function ve() {
    const mio = ++turno, m = medidas(), lim = limite() || 0; lista = prepara(); filaPaso.hidden = modo !== 'retoques'; cv.classList.toggle('pulsa', modo === 'retoques');
    nota.replaceChildren(...[MODOS.find(q => q[0] === modo)[2], modo !== 'retoques' && 'Para elegirlas tú, marca hasta 9 en la lista (con Ctrl) antes de abrir esta ventana.', modo === 'medias' && !lista.some(c => hayRetoque(c.retoques[1])) && 'Ahora no hay ningún retoque puesto: las dos mitades saldrán iguales.'].filter(Boolean).flatMap(t => [el('span', { textContent: t }), ' ']));
    const h = el('canvas', { width: Math.round(A4[0] * K), height: Math.round(A4[1] * K) }), g = h.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, h.width, h.height); g.fillStyle = '#222'; g.textAlign = 'center'; g.font = `${2.1 * K}px Arial, sans-serif`;
    try {
      for (const [i, c] of lista.entries()) {
        const f = await leeVista(c.archivo); if (mio !== turno) return; const [x, y] = sitioPrueba(i, m).map(v => v * K), tum = f.w > f.h, [a, b] = tum ? [m.alto, m.ancho] : [m.ancho, m.alto], ma = Math.max(0, (f.w - a / 25.4 * f.ppp) / 2), mb = Math.max(0, (f.h - b / 25.4 * f.ppp) / 2), W = Math.round(a * K), H = Math.round(b * K), chica = escalar(f.u8, f.w, f.h, ma, mb, f.w - ma, f.h - mb, W, H);
        c.retoques.forEach((r, j) => { const t = el('canvas', { width: W, height: H }), parte = m.ancho * K / c.retoques.length; t.getContext('2d').putImageData(new ImageData(aPantalla(limitarTinta(retocar(chica, r), lim)[0], f.T), W, H), 0, 0); g.save(); g.beginPath(); g.rect(x + j * parte, y, parte, m.alto * K); g.clip(); g.translate(x + j * parte, y); if (tum) { g.translate(m.ancho * K, 0); g.rotate(Math.PI / 2); } g.drawImage(t, 0, 0); g.restore(); });
        enLineas(`${i + 1} · ${c.texto}`).forEach((t, k) => g.fillText(t, x + m.ancho / 2 * K, y + (m.alto + 2.6 + 2.5 * k) * K, m.ancho * K));
      }
      cv.width = h.width; cv.height = h.height; cv.getContext('2d').drawImage(h, 0, 0); av.textContent = '';
    } catch (e) { if (mio === turno) av.textContent = e.message; }
  }
  cv.onclick = e => { if (modo !== 'retoques') return; const m = medidas(), k = A4[0] / cv.clientWidth, i = lista.findIndex((_, i) => { const [x, y] = sitioPrueba(i, m); return e.offsetX * k >= x && e.offsetX * k < x + m.ancho && e.offsetY * k >= y && e.offsetY * k < y + m.alto; }); if (i >= 0) { ponRetoque(lista[i].retoques[0]); cierra(); } };
  bot.onclick = async () => {
    const tinta = limite(), titulo = $('#titulo').value.trim(); if (tinta === null) { av.textContent = 'La tinta máxima tiene que estar entre 200 y 400 %.'; return; } bot.disabled = true; av.textContent = 'Creando la hoja…';
    try {
      lista = prepara(); const b = await montarPrueba({ casillas: lista, medidas: medidas(), cara: hazCara(tinta, +$('#calidad').value), rotulo, titulo: [TR('Hoja de prueba'), titulo.slice(0, 40), modo === 'retoques' ? '' : textoRetoque(retoque)].filter(Boolean).join(' · ') });
      if (modo === 'retoques') { casillas = lista.map(c => c.retoques[0]); pintaCasillas(); guarda(); } descarga(b, `${TR('Hoja de prueba')} ${limpio(titulo) ? limpio(titulo) + ' ' : ''}${hoy()}.pdf`); cierra(); resultado([['listo', 'Hoja de prueba lista. Imprímela al 100 %, sin ajustar a la página.']]);
    } catch (e) { console.error(e); av.textContent = `No se ha podido crear el PDF. ${e.message}`; } bot.disabled = false;
  };
  ve();
}

// ---------- pantalla completa ----------
function completa(si) { document.body.classList.toggle('completa', si); $('#completa').textContent = si ? 'Volver' : '⛶ Pantalla completa'; if (si) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); pinta(); }
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('completa')) completa(false); });

// ---------- arrancar ----------
montaMandos(); pintaCasillas(); pintaGuardados(); miraPunto();
$('#medidas').append(...MEDIDAS.map(m => el('option', { value: m.id, textContent: m.nombre }))); if (MEDIDAS.some(m => m.id === guardado.medidas)) $('#medidas').value = guardado.medidas; if (guardado.calidad === '0') $('#calidad').value = '0'; $('#limita').checked = guardado.limita !== false; if (guardado.tinta >= 200 && guardado.tinta <= 400) $('#tinta').value = guardado.tinta;
for (const [b, f] of [['#btnCarpeta', '#fCarpeta'], ['#b1', '#fCarpeta'], ['#btnSueltas', '#fSueltas'], ['#btnPDF', '#fPDF'], ['#b2', '#fPDF']]) $(b).onclick = () => $(f).click();
for (const f of ['#fCarpeta', '#fSueltas', '#fPDF']) $(f).onchange = e => { const l = [...e.target.files]; e.target.value = ''; if (l.length) f === '#fPDF' ? abrePDF(l[0]) : abreArchivos(l); };
$('#btnEjemplo').onclick = $('#b3').onclick = abreEjemplo; $('#carpetas').onchange = e => abreCartas(exportaciones[+e.target.value]);
$('#fCopias').onclick = e => { const d = e.target.dataset.c; if (d === undefined) return; for (const i of sel) cartas[i].copias = d === '0' ? 0 : Math.max(0, Math.min(99, cartas[i].copias + +d)); pintaLista(); }; $('#todas').onclick = () => { sel = new Set(cartas.keys()); pintaLista(); pintaMandos(); };
$('#aparte').onclick = ponAparte; $('#quitaAparte').onclick = quitaAparte; $('#aparteRev').onchange = e => { for (const c of conAparte(elegidas())) c.aparte = { ...c.aparte, reverso: e.target.checked }; guarda(); pintaMandos(); pinta(); };
$('#fPaginas').onclick = e => { const k = e.target.dataset.p; if (k) ponPaginas(i => k === 'todas' || k !== 'ninguna' && i % 2 === (k === 'pares' ? 1 : 0)); };
const ponPaginas = f => { paginas = new Set([...pdf.paginas.keys()].filter(i => pdf.paginas[i].lista.length && f(i))); pintaLista(); pinta(); }, solo = () => { try { const s = intervalo($('#solo').value, pdf.paginas.length); ponPaginas(i => s.has(i)); } catch (e) { aviso('Páginas', e.message); } }; $('#aplicaSolo').onclick = solo; $('#solo').onkeydown = e => { if (e.key === 'Enter') solo(); };
$('#ant').onclick = () => otra(-1); $('#sig').onclick = () => otra(1); $('#caras').onclick = e => { const r = e.target.dataset.r; if (r !== undefined) { ponCara(r === '1'); pinta(); } };
$('#menos').onclick = () => acerca(.8); $('#mas').onclick = () => acerca(1.25); $('#entera').onclick = () => { zoom = 0; pinta(); }; $('#completa').onclick = () => completa(!document.body.classList.contains('completa'));
$('#sinRetoque').onclick = () => ponRetoque({}); $('#casillas').onchange = e => { if (e.target.value !== '') ponRetoque(casillas[+e.target.value]); e.target.value = ''; }; $('#prueba').onclick = hojaPrueba; $('#crear').onclick = () => crear(); $('#revisa').onclick = soloRevisar; $('#bGuardados').onclick = ventanaGuardados; $('#guardados').onchange = e => { if (e.target.value !== '') ponRetoque(guardados[+e.target.value]); };
for (const s of ['#medidas', '#calidad', '#limita', '#tinta']) $(s).addEventListener('input', () => { guarda(); pinta(); });
lados.forEach(l => {
  l.addEventListener('wheel', e => { e.preventDefault(); acerca(e.deltaY < 0 ? 1.25 : .8, e); }, { passive: false });
  l.onpointerdown = e => { if (!donde || e.button) return; l.setPointerCapture(e.pointerId); arrastre = { x: e.offsetX, y: e.offsetY, cx, cy, ya: false }; };
  l.onpointermove = e => { if (!donde) return; const a = arrastre; if (a) { if (a.ya || Math.abs(e.offsetX - a.x) + Math.abs(e.offsetY - a.y) > 4) { a.ya = true; cx = a.cx - (e.offsetX - a.x) / donde.esc; cy = a.cy - (e.offsetY - a.y) / donde.esc; pinta(); } } else if (!fijo) { lugar = bajo(e); miraPunto(); } };
  l.onpointerup = e => { const a = arrastre; arrastre = null; if (!a || a.ya || !donde) return; if (fijo && lugar && Math.abs((lugar[0] + .5) * donde.esc + donde.ox - e.offsetX) < 8 && Math.abs((lugar[1] + .5) * donde.esc + donde.oy - e.offsetY) < 8) fijo = false; else { lugar = bajo(e); fijo = !!lugar; } miraPunto(); };
  l.onpointercancel = () => { arrastre = null; }; l.onpointerleave = () => { if (!fijo) { lugar = null; miraPunto(); } };
});
new ResizeObserver(pinta).observe(lados[0]);
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('#modal').style.display === 'flex') return $('#modal').onclick({ target: $('#modal') }); if (document.body.classList.contains('completa')) completa(false); return; }
  if ($('#modal').style.display === 'flex' || !cuantas() || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) && !e.key.startsWith('Page')) return;
  const d = { PageDown: 1, PageUp: -1, ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); otra(d); }
});
// arrastrar archivos o carpetas a la ventana
async function deArrastre(dt) {
  const es = [...dt.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean), res = []; if (!es.length) return [...dt.files];
  const entra = async e => { if (e.isFile) { const f = await new Promise((ok, ko) => e.file(ok, ko)); f.ruta = e.fullPath.slice(1); res.push(f); } else { const r = e.createReader(); for (;;) { const l = await new Promise((ok, ko) => r.readEntries(ok, ko)); if (!l.length) break; for (const x of l) await entra(x); } } }; for (const e of es) await entra(e); return res;
}
let encima = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files') && !ocupado) { encima++; $('#suelta').hidden = false; } }); addEventListener('dragleave', () => { if (encima && !--encima) $('#suelta').hidden = true; }); addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); encima = 0; $('#suelta').hidden = true; if (ocupado) return; const l = await deArrastre(e.dataTransfer); if (l.length) abreArchivos(l); });
addEventListener('beforeunload', e => { if (ocupado) e.preventDefault(); });
const ponIdioma = i => { if (i) setInterfaz(i); $$('#idioma button').forEach(b => b.classList.toggle('on', b.dataset.i === INTERFAZ)); pintaCasillas(); pintaGuardados(); if (cuantas()) pinta(); }; $('#idioma').onclick = e => { if (e.target.dataset.i) ponIdioma(e.target.dataset.i); }; ponIdioma();
pideEnvio();
$('#btnTheme').onclick = () => { const r = document.documentElement, t = r.dataset.theme === 'dark' ? 'light' : 'dark'; r.dataset.theme = t; try { localStorage.setItem('makecard.tema', t); } catch (e) {} };
$('#aFallo').onclick = e => { e.currentTarget.href = `https://github.com/eloiaa-hub/MakeCard/issues/new?template=${INTERFAZ === 'en' ? 'bug' : 'fallo'}.yml&equipo=${encodeURIComponent(`PrintCard · ${navigator.userAgent}`)}`; };
$('#btnManual').onclick = () => window.open(enPagina('manual.html') + '#imprenta', '_blank');
