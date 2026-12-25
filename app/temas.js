// Temas visuales: el mismo juego de cartas con otro aspecto, cambiado todo de una vez.
// No hay marcos dibujados para cada tema. Las piezas del programa son SVG en los que cada relleno dice de qué está hecha cada parte
// (url(#fondo), url(#papel), url(#cinta), dorado, crema o un color). El tema vuelve a pintar esas partes con texturas, relieve y sombras.
// Las medidas no cambian, así que valen las mismas plantillas, y las piezas de cada persona se quedan como están.
// P.tema = tema del proyecto. Sin él (los proyectos de antes de los temas), «clasico»: las piezas tal cual.
const TEMAS = {
  clasico: { nombre: 'Clásico', nota: 'Dibujo limpio, con colores planos.' },
  madera: { nombre: 'Madera y pergamino', nota: 'Madera teñida, pergamino y latón envejecido. Va bien con la fantasía y las aventuras.',
    fondo: { textura: 'madera', fuerza: 1.5, luz: 1.02, tinte: [1, 1, 1], hacia: [104, 66, 38], mezcla: .3, relieve: .55, brillo: .10 },
    papel: { textura: 'pergamino', color: [240, 223, 186], fuerza: .95, relieve: .3, quemado: 1 },
    cinta: { textura: 'pergamino', color: [246, 232, 200], fuerza: 1.1, relieve: .3, quemado: .55 },
    metal: { textura: 'metal', rampa: [[42, 24, 8], [139, 95, 38], [214, 169, 88], [255, 240, 190]], fuerza: .9, brillo: .7 },
    esmalte: { textura: 'metal', fuerza: .35, brillo: .5 }, hueso: [247, 236, 210], sombra: .85 },
  cuero: { nombre: 'Cuero y hierro', nota: 'Cuero oscuro, papel viejo y hierro. Va bien con el terror y el misterio.',
    fondo: { textura: 'cuero', fuerza: 1.25, luz: .74, tinte: [1, .95, .9], relieve: 1.1, brillo: .22 },
    papel: { textura: 'pergamino', color: [220, 206, 176], fuerza: 1.9, relieve: .4, quemado: 1.05 },
    cinta: { textura: 'pergamino', color: [230, 218, 190], fuerza: 1.5, relieve: .35, quemado: .8 },
    metal: { textura: 'metal', rampa: [[18, 17, 18], [74, 70, 68], [142, 136, 128], [232, 228, 216]], fuerza: 1.3, brillo: .55 },
    esmalte: { textura: 'metal', fuerza: .7, brillo: .3, luz: .88 }, hueso: [232, 222, 198], sombra: 1 },
  piedra: { nombre: 'Piedra y bronce', nota: 'Piedra agrietada, papel claro y bronce. Va bien con las ruinas y las leyendas.',
    fondo: { textura: 'piedra', fuerza: 1.55, luz: 1.12, tinte: [1, 1, .97], hacia: [128, 124, 116], mezcla: .5, relieve: 1.3, brillo: .05 },
    papel: { textura: 'pergamino', color: [240, 232, 212], fuerza: 1.1, relieve: .3, quemado: .45 },
    cinta: { textura: 'pergamino', color: [247, 240, 222], fuerza: 1, relieve: .3, quemado: .35 },
    metal: { textura: 'metal', rampa: [[30, 20, 14], [110, 66, 40], [186, 124, 78], [250, 218, 178]], fuerza: 1.2, brillo: .5 },
    esmalte: { textura: 'metal', fuerza: .5, brillo: .4 }, hueso: [244, 236, 216], sombra: .9 },
  acero: { nombre: 'Acero y luz', nota: 'Acero cepillado, paneles claros y luz azul. Va bien con la ciencia ficción.',
    fondo: { textura: 'metal', fuerza: 1.1, luz: .95, hacia: [58, 70, 84], mezcla: .5, relieve: .7, brillo: .3 },
    papel: { textura: 'metal', color: [222, 231, 238], fuerza: .32, relieve: .12, quemado: .12 },
    cinta: { textura: 'metal', color: [236, 243, 248], fuerza: .3, relieve: .12, quemado: .1 },
    metal: { textura: 'metal', rampa: [[6, 38, 58], [20, 122, 158], [92, 214, 238], [228, 253, 255]], fuerza: .4, brillo: .9 },
    esmalte: { textura: 'metal', fuerza: .2, brillo: .8, luz: 1.1 }, hueso: [230, 238, 243], sombra: .8 },
};
const TEMA_NUEVO = 'madera'; // el de los proyectos nuevos y el del ejemplo
const TEMA_CARPETAS = /^(Marcos|Simbolos|Fichas|Lugares)$/; // los iconos de escenario y los ejemplos no cambian
const TEMA_MOTOR = 1; // súbelo si cambia pintaTema o una textura: las piezas guardadas se vuelven a hacer
const TM = { hechas: new Map(), cola: new Map(), texturas: {}, v: 0 };
// En MakeCard no hay proyecto: el tema solo es la manera de ver las plantillas, y se recuerda en el navegador
let TEMA_MAQ = TEMA_NUEVO; try { TEMA_MAQ = localStorage.getItem('makecard.aspecto') || TEMA_NUEVO; } catch (e) {}
const temaDe = () => { const t = MAQ ? TEMA_MAQ : P.tema; return TEMAS[t] ? t : 'clasico'; };
const temaClave = () => temaDe() + TM.v; // para las miniaturas guardadas: cambian con el tema y al terminar de hacer sus piezas

const temaInfo = n => ASSET_INFO[n] || (n.startsWith('propio_') ? { carpeta: 'Marcos' } : null); // los marcos de los tipos propios no son archivos
// La pieza con el aspecto del tema. Si aún no está hecha, la pide y mientras tanto devuelve la de siempre
function conTema(nombre, src) {
  const t = temaDe(), i = temaInfo(nombre);
  if (TP_CLARO || t === 'clasico' || !i || i.propia || !TEMA_CARPETAS.test(i.carpeta) || !src.startsWith('data:image/svg')) return src;
  const k = t + '/' + nombre + (ajustable(nombre) && src !== ASSETS[nombre] ? '/' + ajClave() : ''); // con los colores de este proyecto (clases.js)
  if (TM.hechas.has(k)) return TM.hechas.get(k);
  if (!TM.cola.has(k)) { TM.cola.set(k, { t, nombre, src }); temaTrabaja(); }
  return src;
}
// Espera a que estén hechas todas las piezas pedidas. Antes de exportar o imprimir hay que dibujar una vez y llamar aquí
const temaListo = () => TM.trabajo || Promise.resolve();
function temaTrabaja() {
  TM.trabajo ||= (async () => {
    let visto = performance.now();
    while (TM.cola.size) {
      const [k, { t, nombre, src }] = TM.cola.entries().next().value;
      try { 
        // las ya hechas se guardan en el navegador; la clave lleva una huella del dibujo y del tema, por si cambian
        const clave = `tema/${k}/${crc32(new TextEncoder().encode(src + JSON.stringify(TEMAS[t]) + TEMA_MOTOR))}`;
        let u = await alm.lee(clave).catch(() => null);
        if (!u) { u = await pintaTema(src, TEMAS[t], temaInfo(nombre).carpeta === 'Marcos'); alm.pon(clave, u).catch(() => {}); }
        TM.hechas.set(k, await direccionDe(await (await fetch(u)).blob()));
      } catch (e) { console.warn('tema', nombre, e); TM.hechas.set(k, src); }
      TM.cola.delete(k);
      if (TM.cola.size) status(`Preparando el tema «${TEMAS[t].nombre}»… faltan ${TM.cola.size} piezas`);
      if (TM.cola.size && performance.now() - visto > 1500) { visto = performance.now(); TM.v++; temaRefresca(); }
      await new Promise(r => setTimeout(r));
    }
    TM.trabajo = null; TM.v++; temaRefresca(); status('Tema preparado');
  })();
}
// Vuelve a dibujar lo que se ve, sin interrumpir a quien está escribiendo
function temaRefresca() {
  if (LECTOR) return lectorRefresca();
  if (isTyping()) { clearTimeout(TM.espera); TM.espera = setTimeout(temaRefresca, 600); return; }
  refresh(); if ($('#hoja').style.display === 'flex') renderHoja();
}
// Deja hechas todas las piezas de esas cartas. Hay que llamarla antes de imprimir o de preparar el paquete CMYK
async function temaPrepara(cards) {
  cards.forEach(c => { const r = resolveCard(c); r.faces.forEach((fc, f) => { if (fc.nodes.length) cardHTML(r, f); }); });
  await temaListo();
}

// ---------- elegir el tema ----------
function elegirTema() {
  const m = modal('Tema de las cartas', `<p class="suave">${MAQ ? 'Cambia cómo ves aquí las plantillas. Cada escenario tiene su propio tema, que se elige en EscCard.' : `Cambia el aspecto de todas las cartas de este ${HERO ? 'proyecto' : 'escenario'}. Los textos, las medidas y tus piezas se quedan igual, y puedes volver cuando quieras.`}</p>
    <div class="temas">${Object.entries(TEMAS).map(([k, t]) => `<button data-tema="${k}" class="${k === temaDe() ? 'on' : ''}" aria-pressed="${k === temaDe()}"><img src="img/tema-${k}.jpg" alt="" width="300" height="420"><b>${esc(t.nombre)}</b><small>${esc(t.nota)}</small></button>`).join('')}</div>`);
  m.querySelector('.mbox').classList.add('ancha');
  m.querySelector('.temas').onclick = e => { const k = e.target.closest('[data-tema]')?.dataset.tema; if (k) { m.style.display = 'none'; ponTema(k); } };
}
function ponTema(k) {
  if (k === temaDe()) return;
  if (MAQ) { TEMA_MAQ = k; try { localStorage.setItem('makecard.aspecto', k); } catch (e) {} } else { P.tema = k; commit(); }
  status(`Tema: ${TEMAS[k].nombre}`); refresh();
}
function bindTema() { $('#btnTema').onclick = elegirTema; }

// ---------- pintar una pieza ----------
const cargaImagen = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('imagen')); i.src = src; });
async function temaTextura(n) { // gris 0..1 con el medio en 0, y su lado
  return TM.texturas[n] ||= (async () => {
    const im = await cargaImagen(`texturas/${n}.jpg`), d = temaPixeles(im, im.width, im.height), a = new Float32Array(im.width * im.height);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255 - .5;
    return { a, n: im.width };
  })();
}
function temaPixeles(im, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; }

// De qué está hecho cada relleno o trazo del SVG
const T_METAL = /^#(cda961|d9c08a|f3e8cf|f3e2c8)$/i, T_HUESO = /^#(f7efdc|efe3c8)$/i;
function temaMaterial(e, p) {
  const v = e.getAttribute(p); if (!v || v === 'none') return null;
  const m = /^url\(#(\w+)\)$/.exec(v); if (m) return m[1] === 'trama' ? 'nada' : m[1];
  if (p === 'stroke' && T_METAL.test(v) || /^#cda961$/i.test(v)) return 'metal';
  if (+(e.getAttribute(p + '-opacity') ?? 1) < .9 || v.length === 9 || p === 'stroke') return /^#fff/i.test(v) ? 'nada' : 'tinta';
  return T_HUESO.test(v) ? 'hueso' : 'esmalte';
}
// El mismo dibujo con otros colores. que(material, color) → color nuevo, o null para no pintarlo
function temaCapa(doc, que) {
  const d = doc.cloneNode(true);
  d.querySelectorAll('svg > *:not(defs):not(clipPath), g > *').forEach(e => ['fill', 'stroke'].forEach(p => {
    const m = temaMaterial(e, p); if (!m) return;
    const c = m === 'nada' ? null : que(m, e.getAttribute(p));
    if (m === 'metal') { e.setAttribute(p + '-opacity', 1); if (p === 'stroke') { const w = +e.getAttribute('stroke-width') || 1; e.setAttribute('stroke-width', w * 1.7 + (d.documentElement.viewBox.baseVal.width > 500 ? 1.4 : 0)); } }
    e.setAttribute(p, c || 'none');
  }));
  return cargaImagen('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(d)));
}
// Desenfoque: tres medias móviles por lado, casi igual que uno gaussiano
function temaDesenfoca(a, w, h, r) {
  r = Math.max(1, Math.round(r)); let o = Float32Array.from(a), t = new Float32Array(a.length); const k = 1 / (2 * r + 1);
  const pasa = (n, m, paso, salto) => {
    for (let j = 0; j < m; j++) {
      const b = j * salto, fin = b + (n - 1) * paso; let s = o[b] * (r + 1); for (let i = 1; i <= r; i++) s += o[b + Math.min(i, n - 1) * paso];
      for (let i = 0, q = b; i < n; i++, q += paso) { t[q] = s * k; s += o[i + r + 1 < n ? q + (r + 1) * paso : fin] - o[i - r >= 0 ? q - r * paso : b]; }
    }
    [o, t] = [t, o];
  };
  for (let v = 0; v < 2; v++) { pasa(w, h, 1, w); pasa(h, w, w, 1); }
  return o;
}
async function pintaTema(src, T, marco) {
  const doc = new DOMParser().parseFromString(await (await fetch(src)).text(), 'image/svg+xml'), raiz = doc.documentElement;
  const w = +raiz.getAttribute('width'), h = +raiz.getAttribute('height'), s = marco ? 1 : w / raiz.viewBox.baseVal.width * .8, N = w * h;
  const [A, B, C] = (await Promise.all([
    temaCapa(doc, m => ({ fondo: '#f00', papel: '#0f0', cinta: '#00f', tinta: null })[m] ?? (m === 'tinta' ? null : '#000')),
    temaCapa(doc, m => ({ metal: '#f00', esmalte: '#0f0', hueso: '#00f' })[m] ?? (m === 'tinta' ? null : '#000')),
    temaCapa(doc, (m, c) => m === 'fondo' || m === 'esmalte' || m === 'tinta' ? c : '#fff'),
  ])).map(im => temaPixeles(im, w, h));
  const tx = {}; for (const k of ['fondo', 'papel', 'metal']) tx[k] = await temaTextura(T[k].textura);
  // alturas: cada material está por encima del anterior; el borde se redondea al desenfocar
  const alto = new Float32Array(N), hoja = new Float32Array(N), gema = new Float32Array(N), alfa = new Float32Array(N);
  for (let i = 0, q = 0; i < N; i++, q += 4) {
    const a = A[q + 3] / 255; alfa[i] = a; hoja[i] = (A[q + 1] + A[q + 2]) / 255; gema[i] = B[q + 1] / 255;
    alto[i] = a * (A[q + 1] + A[q + 2] * 1.7 + B[q] * 2.5 + B[q + 1] * 2.1 + B[q + 2] * 2) / 255;
  }
  const bisel = temaDesenfoca(alto, w, h, 1.3 * s), sombra = temaDesenfoca(alto, w, h, 5 * s), borde = temaDesenfoca(hoja, w, h, (marco ? 13 : 5) * s), cupula = temaDesenfoca(gema, w, h, 9 * s), hueco = marco ? temaDesenfoca(alfa, w, h, 8) : alfa;
  const out = new ImageData(w, h), D = out.data, dx = Math.round(4 * s), dy = Math.round(6 * s), F = { tinte: [1, 1, 1], ...T.fondo }, Pp = T.papel, Ci = T.cinta, M = T.metal, E = T.esmalte, K = T.hueso, zoom = 1 / s;
  const lee = (t, x, y) => t.a[((y * zoom | 0) % t.n) * t.n + (x * zoom | 0) % t.n];
  const LX = -.46, LY = -.62, LZ = .64;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const q = i * 4, a = alfa[i], sx = Math.max(0, x - dx), sy = Math.max(0, y - dy), si = sy * w + sx;
    if (a < .004) { if (marco) { const z = Math.min(.8, Math.max(hueco[si], hueco[i] * .7) * 1.15 * T.sombra); D[q + 3] = z * 255; } continue; }
    const i1 = x < w - 1 ? i + 1 : i, i0 = x ? i - 1 : i, j1 = y < h - 1 ? i + w : i, j0 = y ? i - w : i;
    const wf = A[q] / 255, wp = A[q + 1] / 255, wc = A[q + 2] / 255, wm = B[q] / 255, we = B[q + 1] / 255, wk = B[q + 2] / 255;
    const tf = tx.fondo, tp = tx.papel, tm = tx.metal, vf = wf > 0 ? lee(tf, x, y) : 0, vp = wp + wc > 0 ? lee(tp, x + (wc > wp ? 311 : 0), y) : 0, vm = wm + we + wk > 0 ? lee(tm, x, y) : 0;
    // normal: bisel de los bordes más el grano de la textura
    let gx = (bisel[i1] - bisel[i0]) * 1.5 * s, gy = (bisel[j1] - bisel[j0]) * 1.5 * s;
    if (wf > 0) { gx += wf * F.relieve * 2.2 * (lee(tf, x + 1, y) - vf); gy += wf * F.relieve * 2.2 * (lee(tf, x, y + 1) - vf); }
    if (wp + wc > 0) { const r = (wp * Pp.relieve + wc * Ci.relieve) * 2; gx += r * (lee(tp, x + 1 + (wc > wp ? 311 : 0), y) - vp); gy += r * (lee(tp, x + (wc > wp ? 311 : 0), y + 1) - vp); }
    if (wm > 0) { gx += wm * .8 * (lee(tm, x + 1, y) - vm); gy += wm * .8 * (lee(tm, x, y + 1) - vm); }
    if (we > 0) { gx += we * (cupula[i1] - cupula[i0]) * 7 * s; gy += we * (cupula[j1] - cupula[j0]) * 7 * s; } // los esmaltes, abombados
    const nz = 1 / Math.sqrt(1 + gx * gx + gy * gy), luz = (-gx * LX - gy * LY + LZ) * nz, dif = luz / LZ;
    const osc = Math.max(0, Math.min(1, (sombra[si] - bisel[i]) * .75)) * T.sombra, som = 1 - osc * .72;
    const esp = Math.max(0, luz - .72) / .28, esp2 = esp * esp * esp;
    const cr = C[q], cg = C[q + 1], cb = C[q + 2];
    let r = 0, g = 0, b = 0;
    if (wf > 0) {
      const vin = 1 - .3 * Math.pow(Math.max(Math.abs(x / w - .5), Math.abs(y / h - .5)) * 2, 6), k = (1 + vf * 2 * F.fuerza) * F.luz * (.35 + .65 * dif) * vin, gr = F.mezcla || 0, z = F.hacia || F.tinte, br = esp2 * F.brillo * 200;
      r += wf * ((cr + (z[0] - cr) * gr) * k * F.tinte[0] + br); g += wf * ((cg + (z[1] - cg) * gr) * k * F.tinte[1] + br); b += wf * ((cb + (z[2] - cb) * gr) * k * F.tinte[2] + br);
    }
    for (const [wx, X] of [[wp, Pp], [wc, Ci]]) if (wx > 0) {
      const e = Math.max(0, Math.min(1, (1 - borde[i]) * 1.9 + vp * .9 - .06)) * X.quemado, k = (1 + vp * 1.6 * X.fuerza) * (.3 + .7 * dif);
      r += wx * X.color[0] * k * cr / 255 * (1 - e * .42); g += wx * X.color[1] * k * cg / 255 * (1 - e * .62); b += wx * X.color[2] * k * cb / 255 * (1 - e * .82);
    }
    if (wm > 0) {
      const v = Math.max(0, Math.min(2.999, (luz * .95 + .08 + vm * .55 * M.fuerza) * 2.6)), n = v | 0, f = v - n, c0 = M.rampa[n], c1 = M.rampa[n + 1], br = esp2 * M.brillo * 120;
      r += wm * (c0[0] + (c1[0] - c0[0]) * f + br); g += wm * (c0[1] + (c1[1] - c0[1]) * f + br); b += wm * (c0[2] + (c1[2] - c0[2]) * f + br * .8);
    }
    if (we > 0) {
      const k = (1 + vm * 2 * E.fuerza) * (.25 + .75 * dif) * (E.luz || 1) * (1.12 - .3 * y / h), br = esp2 * E.brillo * 150;
      r += we * (cr * k + br); g += we * (cg * k + br); b += we * (cb * k + br);
    }
    if (wk > 0) { const k = (1 + vm * .3) * (.3 + .7 * dif); r += wk * K[0] * k * (wk > .5 ? cr / 255 : 1); g += wk * K[1] * k * (wk > .5 ? cg / 255 : 1); b += wk * K[2] * k * (wk > .5 ? cb / 255 : 1); }
    // lo que cae sobre un borde a medias (suavizado) no suma 1: se reparte
    const tot = wf + wp + wc + wm + we + wk, z = som / Math.max(.35, tot);
    D[q] = r * z; D[q + 1] = g * z; D[q + 2] = b * z; D[q + 3] = a * 255;
  }
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').putImageData(out, 0, 0);
  return cv.toDataURL('image/webp', .93);
}
