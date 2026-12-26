// PrintCard · retocar un PDF que ya está montado
// Cambia solo las imágenes CMYK grandes (las cartas) de las páginas elegidas. Las marcas de corte, los rótulos, los textos y dibujos
// sueltos y las imágenes RGB se quedan como están. pdf-lib abre y guarda el PDF; pdf.js dibuja lo que no son cartas, para la vista.

const LADO_MINIMO = 200, PPP_PDF = 300; // por debajo de 200 píxeles son logotipos, cruces o tiras de color · las medidas de la vista son píxeles a 300 ppp
const por = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; // primero b y después a
const punto = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const cajaDe = ps => [Math.min(...ps.map(p => p[0])), Math.min(...ps.map(p => p[1])), Math.max(...ps.map(p => p[0])), Math.max(...ps.map(p => p[1]))];
const cruza = (a, b) => a ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : b;

// Las librerías se cargan la primera vez que se abre un PDF
let libsPDF;
const cargaPDF = () => libsPDF ||= (async () => {
  const [js] = await Promise.all([import(new URL('libs/pdf.min.js', RAIZ_APP).href), new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'app/libs/pdf-lib.min.js'; s.onload = ok; s.onerror = () => ko(new Error('No se ha podido cargar el lector de PDF. Comprueba tu conexión.')); document.head.append(s); })]);
  js.GlobalWorkerOptions.workerSrc = new URL('libs/pdf.worker.min.js', RAIZ_APP).href; return js;
})().catch(e => { libsPDF = null; throw e; });

class PDFMontado {
  static async abrir(archivo, hilos) {
    const js = await cargaPDF(), P = new PDFMontado(); P.L = PDFLib; P.nombre = archivo.name; P.hilos = hilos; P.cache = new Map();
    try { P.doc = await P.L.PDFDocument.load(await archivo.arrayBuffer(), { updateMetadata: false }); }
    catch (e) { throw new Error(/encrypt/i.test(e.message) ? 'Ese PDF está protegido con contraseña.' : 'Ese archivo no es un PDF o está dañado.'); }
    const x = P.x = P.doc.context; P.tipos = new Map();
    P.paginas = P.doc.getPages().map(pg => { const lista = []; let otras = false; P.recorre(P.contenido(pg.node.Contents()), pg.node.Resources(), [1, 0, 0, 1, 0, 0], null, d => { if (P.tipo(d.ref, d.obj) === 'cmyk') lista.push(d); else if (P.tipo(d.ref, d.obj) === 'otra') otras = true; }); return { pg, lista, otras }; });
    P.icc = P.perfil();
    // Dos copias del PDF con las cartas en blanco y en negro: la diferencia entre una y otra dice qué parte de cada punto es carta
    const copias = [], refs = [...P.tipos].filter(([, t]) => t === 'cmyk').map(([r]) => r), antes = refs.map(r => x.lookup(r));
    if (refs.length) {
      for (const v of [255, 0]) { refs.forEach((r, i) => x.assign(r, P.copiaDe(antes[i], new Uint8Array([v]), { Width: 1, Height: 1, ColorSpace: P.L.PDFName.of('DeviceGray'), BitsPerComponent: 8 }))); copias.push(await P.doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false })); }
      refs.forEach((r, i) => x.assign(r, antes[i]));
      P.vistas = await Promise.all(copias.map(data => js.getDocument({ data, isEvalSupported: false, verbosity: 0 }).promise));
      for (const [i, q] of P.paginas.entries()) { const v = (await P.vistas[0].getPage(i + 1)).getViewport({ scale: PPP_PDF / 72 }); q.w = Math.floor(v.width); q.h = Math.floor(v.height); q.mat = v.transform; }
    }
    return P;
  }
  cerrar() { this.vistas?.forEach(v => v.destroy()); this.cache.clear(); }

  // ---------------- lo que hay dentro
  nom(d, k) { const v = d?.lookup?.(this.L.PDFName.of(k)); return v; }
  texto(v) { return v instanceof this.L.PDFName ? v.decodeText() : ''; }
  tipo(ref, o) {
    if (!this.tipos.has(ref)) {
      const n = k => this.nom(o.dict, k)?.asNumber?.() || 0, w = n('Width'), h = n('Height'), cs = this.nom(o.dict, 'ColorSpace'), f = this.filtros(o.dict).map(q => q[0]);
      const cmyk = this.texto(cs) === 'DeviceCMYK' || cs instanceof this.L.PDFArray && this.texto(cs.lookup(0)) === 'ICCBased' && this.nom(cs.lookup(1)?.dict, 'N')?.asNumber() === 4;
      this.tipos.set(ref, Math.min(w, h) < LADO_MINIMO ? 'chica' : cmyk && n('BitsPerComponent') === 8 && !f.some(q => q === 'JPXDecode' || q === 'Crypt') ? 'cmyk' : 'otra');
    }
    return this.tipos.get(ref);
  }
  filtros(dict) { // → [[nombre, parámetros], …]
    const uno = v => v instanceof this.L.PDFArray ? Array.from({ length: v.size() }, (_, i) => v.lookup(i)) : v ? [v] : [], ps = uno(this.nom(dict, 'DecodeParms'));
    return uno(this.nom(dict, 'Filter')).map((f, i) => [({ Fl: 'FlateDecode', DCT: 'DCTDecode' })[this.texto(f)] || this.texto(f), ps[i]]);
  }
  sinFiltros(o, cuantos = 99) { // los que no son de imagen los deshace pdf-lib
    const { PDFRawStream, PDFName, decodePDFRawStream } = this.L; if (!(o instanceof PDFRawStream)) return o.getUnencodedContents?.() || o.getContents();
    const f = this.filtros(o.dict).slice(0, cuantos); if (!f.length) return o.contents;
    const d = o.dict.clone(this.x); d.set(PDFName.of('Filter'), this.x.obj(f.map(q => q[0]))); return decodePDFRawStream(PDFRawStream.of(d, o.contents)).decode();
  }
  contenido(c) { const l = c instanceof this.L.PDFArray ? Array.from({ length: c.size() }, (_, i) => c.lookup(i)) : c ? [c] : []; return junta(l.filter(Boolean).flatMap(o => [this.sinFiltros(o), new Uint8Array([10])])); }
  perfil() {
    try {
      const o = this.nom(this.doc.catalog, 'OutputIntents')?.lookup(0), p = this.nom(o, 'DestOutputProfile') || [...this.tipos].filter(([, t]) => t === 'cmyk').map(([r]) => this.nom(this.x.lookup(r).dict, 'ColorSpace')).find(c => c instanceof this.L.PDFArray)?.lookup(1);
      const b = p && this.sinFiltros(p); return b && String.fromCharCode(...b.slice(16, 20)) === 'CMYK' ? b.slice() : null;
    } catch (e) { return null; }
  }
  // Recorre lo que dibuja la página y llama a fn({ ref, obj, mat, clip }) por cada imagen, en orden. mat lleva el cuadrado 0-1 a la página
  recorre(b, res, mat, clip, fn, hondo = 0) {
    const objs = this.nom(res, 'XObject'), pila = []; let i = 0, ops = [], pts = [], xy = null, recorta = false; const fin = c => c <= 32 || '()<>[]{}/%'.includes(String.fromCharCode(c));
    const toma = () => { // el siguiente trozo: número, /Nombre u operador. Los textos, las listas y los diccionarios no hacen falta
      for (; i < b.length;) {
        const c = b[i];
        if (c <= 32) i++;
        else if (c === 37) while (i < b.length && b[i] !== 10 && b[i] !== 13) i++;
        else if (c === 40) { let n = 1; for (i++; i < b.length && n; i++) if (b[i] === 92) i++; else if (b[i] === 40) n++; else if (b[i] === 41) n--; }
        else if (c === 60 && b[i + 1] !== 60) { while (i < b.length && b[i] !== 62) i++; i++; }
        else if ('<>[]{})'.includes(String.fromCharCode(c))) i++;
        else { const a = i++; while (i < b.length && !fin(b[i])) i++; return String.fromCharCode(...b.subarray(a, i)); }
      }
      return null;
    };
    for (let t; (t = toma()) !== null;) {
      if (t[0] === '/' || /^[-+.\d]/.test(t)) { ops.push(t[0] === '/' ? t.slice(1).replace(/#([\da-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : parseFloat(t)); continue; }
      const n = ops.filter(o => typeof o === 'number'), va = (...q) => { for (let k = 0; k < q.length; k += 2) pts.push(punto(mat, q[k], q[k + 1])); };
      if (t === 'q') pila.push([mat, clip]); else if (t === 'Q') { if (pila.length) [mat, clip] = pila.pop(); }
      else if (t === 'cm' && n.length > 5) mat = por(mat, n.slice(-6));
      else if (t === 're') { const [x, y, w, h] = n.slice(-4); va(x, y, x + w, y, x + w, y + h, x, y + h); }
      else if ('mlcvy'.includes(t) && t.length === 1) va(...n);
      else if (t === 'W' || t === 'W*') recorta = true;
      else if (['n', 'f', 'F', 'f*', 'S', 's', 'B', 'B*', 'b', 'b*'].includes(t)) { if (recorta && pts.length) clip = cruza(clip, cajaDe(pts)); pts = []; recorta = false; }
      else if (t === 'BI') { // imagen dentro del propio texto de la página: se salta
        while (i < b.length && !(b[i] === 73 && b[i + 1] === 68 && fin(b[i + 2]))) i++; i += 3;
        while (i < b.length && !(b[i - 1] <= 32 && b[i] === 69 && b[i + 1] === 73 && (i + 2 >= b.length || fin(b[i + 2])))) i++; i += 2;
      } else if (t === 'Do') {
        const k = this.L.PDFName.of(String(ops.at(-1))), ref = objs?.get(k), o = objs?.lookup(k), st = this.texto(this.nom(o?.dict, 'Subtype'));
        if (st === 'Image') fn({ ref, obj: o, mat, clip });
        else if (st === 'Form' && hondo < 12) { const m = this.nom(o.dict, 'Matrix'), dentro = m ? por(mat, Array.from({ length: 6 }, (_, j) => m.lookup(j).asNumber())) : mat; this.recorre(this.sinFiltros(o), this.nom(o.dict, 'Resources') || res, dentro, clip, fn, hondo + 1); }
      }
      ops = [];
    }
  }
  // Los datos de una imagen, para que un hilo la descomprima
  datos(ref) {
    const o = this.x.lookup(ref), n = k => this.nom(o.dict, k), num = (d, k, si) => this.nom(d, k)?.asNumber?.() ?? si, f = this.filtros(o.dict), [ult, par] = f.at(-1) || [], jpeg = ult === 'DCTDecode', solo = f.length === 1 && ult === 'FlateDecode', dec = n('Decode');
    const p = { w: num(o.dict, 'Width'), h: num(o.dict, 'Height'), jpeg, plano: !jpeg && !solo, decode: dec ? Array.from({ length: 8 }, (_, i) => dec.lookup(i).asNumber()) : null, predictor: jpeg ? 0 : num(f.find(q => q[1])?.[1], 'Predictor', 1), transforma: jpeg ? num(par, 'ColorTransform', undefined) : undefined };
    return { ...p, datos: (jpeg ? f.length > 1 ? this.sinFiltros(o, f.length - 1) : o.contents : solo ? o.contents : this.sinFiltros(o)).slice() };
  }
  copiaDe(o, datos, cambios) { // la misma imagen (sus máscaras y su perfil) con otros datos
    const { PDFName, PDFRawStream } = this.L, d = o.dict.clone(this.x); for (const k of ['Filter', 'DecodeParms', 'Decode', 'Length']) d.delete(PDFName.of(k));
    for (const [k, v] of Object.entries(cambios)) d.set(PDFName.of(k), this.x.obj(v)); return PDFRawStream.of(d, datos);
  }

  // ---------------- vista
  // Las cartas de una página, descomprimidas y con sus reducciones a la mitad, para que se vean bien de lejos
  async prepara(pag) {
    const refs = new Set(this.paginas[pag].lista.map(d => d.ref)), nuevas = [...refs].filter(r => !this.cache.has(r));
    let ocupa = [...this.cache.values()].reduce((n, c) => n + c.bytes, 0); for (const [r, c] of this.cache) { if (ocupa < 260e6) break; if (!refs.has(r)) { this.cache.delete(r); ocupa -= c.bytes; } }
    await Promise.all(nuevas.map(async r => {
      const { u8, w, h } = await this.hilos.haz(() => ({ tarea: 'leerPDF', p: this.datos(r) })), niveles = [{ u8, w, h }];
      while (Math.min(niveles.at(-1).w, niveles.at(-1).h) > 40) { const a = niveles.at(-1), W = a.w >> 1, H = a.h >> 1, m = new Uint8Array(W * H * 4); for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++) for (let t = 0, i = (y * a.w + x) * 8; t < 4; t++, o++) m[o] = a.u8[i + t] + a.u8[i + 4 + t] + a.u8[i + a.w * 4 + t] + a.u8[i + a.w * 4 + 4 + t] + 2 >> 2; niveles.push({ u8: m, w: W, h: H }); }
      this.cache.set(r, { niveles, bytes: u8.length * 1.34 });
    }));
  }
  // Un trozo de W×H píxeles de pantalla desde (x0, y0); esc = píxeles de pantalla por píxel de la página
  // → { u8: tintas de las cartas, parte: qué parte de cada punto es carta (0 a 255), fondo: lo demás, en RGBA }
  async trozo(pag, x0, y0, W, H, esc) {
    await this.prepara(pag); const q = this.paginas[pag], u8 = new Uint8Array(W * H * 4), puesto = new Uint8Array(W * H), vista = [esc, 0, 0, esc, -x0 * esc, -y0 * esc];
    const pinta = async v => { const p = await v.getPage(pag + 1), c = document.createElement('canvas'); c.width = W; c.height = H; const k = esc * PPP_PDF / 72; await p.render({ canvasContext: c.getContext('2d', { willReadFrequently: true }), viewport: p.getViewport({ scale: k, offsetX: -x0 * esc, offsetY: -y0 * esc }), annotationMode: 0 }).promise; return c.getContext('2d').getImageData(0, 0, W, H).data; };
    const [blanca, fondo] = [await pinta(this.vistas[0]), await pinta(this.vistas[1])];
    for (const d of q.lista) {
      const pag2 = por(vista, q.mat), m = por(pag2, d.mat), det = m[0] * m[3] - m[1] * m[2]; if (!det) continue;
      let c = cajaDe([[0, 0], [1, 0], [1, 1], [0, 1]].map(p => punto(m, ...p))); if (d.clip) { const [a, b, e, f] = d.clip; c = cruza(c, cajaDe([[a, b], [e, b], [e, f], [a, f]].map(p => punto(pag2, ...p)))); }
      const N = this.cache.get(d.ref).niveles, baja = Math.min(N[0].w / Math.hypot(m[0], m[1]), N[0].h / Math.hypot(m[2], m[3])), g = N[Math.max(0, Math.min(N.length - 1, Math.round(Math.log2(baja) - .2)))], cerca = baja < 1 / 3;
      const [ax, bx, ay, by] = [m[3] / det * g.w, -m[2] / det * g.w, m[1] / det * g.h, -m[0] / det * g.h]; // paso en la imagen por cada píxel de pantalla (la y va al revés)
      for (let y = Math.max(0, Math.floor(c[1]) - 1); y < Math.min(H, Math.ceil(c[3]) + 1); y++) for (let x = Math.max(0, Math.floor(c[0]) - 1); x < Math.min(W, Math.ceil(c[2]) + 1); x++) {
        const o = y * W + x, dx = x + .5, dy = y + .5, dentro = dx >= c[0] && dx <= c[2] && dy >= c[1] && dy <= c[3]; if (!dentro && puesto[o]) continue; // en el borde, solo si no hay otra carta
        const u = (dx - m[4]) * ax + (dy - m[5]) * bx, v = g.h + (dx - m[4]) * ay + (dy - m[5]) * by, i = o * 4; puesto[o] = 1;
        const fx = Math.max(0, Math.min(g.w - 1, cerca ? Math.floor(u) : u - .5)), fy = Math.max(0, Math.min(g.h - 1, cerca ? Math.floor(v) : v - .5)), X = fx | 0, Y = fy | 0, p = fx - X, r = fy - Y, i0 = (Y * g.w + X) * 4, i1 = X < g.w - 1 ? i0 + 4 : i0, ab = Y < g.h - 1 ? g.w * 4 : 0;
        for (let t = 0; t < 4; t++) u8[i + t] = (g.u8[i0 + t] * (1 - p) + g.u8[i1 + t] * p) * (1 - r) + (g.u8[i0 + ab + t] * (1 - p) + g.u8[i1 + ab + t] * p) * r + .5;
      }
    }
    const parte = new Uint8Array(W * H); for (let o = 0; o < parte.length; o++) parte[o] = Math.max(0, blanca[o * 4 + 1] - fondo[o * 4 + 1]);
    return { u8, parte, fondo };
  }

  // ---------------- PDF nuevo
  // Retoca esas páginas (un Set, desde 0) en un PDF nuevo. El abierto no cambia. → { pdf, imagenes, bajadas }
  async guardar(cuales, retoque, tinta, jpeg, avance = () => {}) {
    const { PDFName, PDFDict, PDFRawStream } = this.L, x = this.x, dentro = new Set(), fuera = new Set(), vuelve = [], res = { imagenes: 0, bajadas: 0 }; let n = 0;
    this.paginas.forEach((q, i) => q.lista.forEach(d => (cuales.has(i) ? dentro : fuera).add(d.ref)));
    const cambia = (ref, o) => { vuelve.push([ref, x.lookup(ref)]); x.assign(ref, o); }, nuevas = new Map();
    try {
      await Promise.all([...dentro].map(async r => {
        const p = await this.hilos.haz(() => ({ tarea: 'retocarPDF', p: this.datos(r), retoque, tinta, jpeg })), o = this.copiaDe(x.lookup(r), p.datos, { Filter: PDFName.of(p.jpeg ? 'DCTDecode' : 'FlateDecode'), ...(p.jpeg ? { Decode: [1, 0, 1, 0, 1, 0, 1, 0] } : {}) });
        res.imagenes++; res.bajadas += p.baja ? 1 : 0; avance(++n / (dentro.size + 1));
        if (fuera.has(r)) nuevas.set(r, x.register(o)); else cambia(r, o); // si también sale en una página que no se toca, se añade como imagen aparte
      }));
      if (nuevas.size) { // y esas páginas pasan a usar la nueva
        const copia = (rec, hondo = 0) => { // los recursos de una página, con las imágenes nuevas (también dentro de los grupos)
          const r = rec.clone(x), objs = this.nom(r, 'XObject'); if (!objs || hondo > 12) return r; const c = objs.clone(x); r.set(PDFName.of('XObject'), c);
          for (const [k, ref] of objs.entries()) { const o = x.lookup(ref); if (nuevas.has(ref)) c.set(k, nuevas.get(ref)); else if (this.texto(this.nom(o?.dict, 'Subtype')) === 'Form' && this.nom(o.dict, 'Resources') instanceof PDFDict) { const d = o.dict.clone(x); d.set(PDFName.of('Resources'), copia(this.nom(o.dict, 'Resources'), hondo + 1)); const f = x.register(PDFRawStream.of(d, o.getContents())); vuelve.push([f]); c.set(k, f); } }
          return r;
        };
        for (const i of cuales) { const q = this.paginas[i]; if (!q.lista.some(d => nuevas.has(d.ref))) continue; const nodo = q.pg.node, rec = nodo.Resources(), k = PDFName.of('Resources'), propio = nodo.get(k); nodo.set(k, copia(rec)); vuelve.push([null, () => propio ? nodo.set(k, propio) : nodo.delete(k)]); }
      }
      res.pdf = new Blob([await this.doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false })], { type: 'application/pdf' }); avance(1); return res;
    } finally { for (const [ref, o] of vuelve) if (!ref) o(); else if (o) x.assign(ref, o); else x.delete(ref); for (const r of nuevas.values()) x.delete(r); }
  }
}
// «1-5, 8» → {0, 1, 2, 3, 4, 7}
function intervalo(texto, total) {
  const r = new Set();
  for (const t of texto.trim().replace(/\s*-\s*/g, '-').split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(t), a = +m?.[1], b = +(m?.[2] || a); if (!m || a < 1 || a > b || b > total) throw new Error(`No entiendo «${t}». Escribe páginas entre 1 y ${total}, por ejemplo: 1-5, 8`);
    for (let i = a; i <= b; i++) r.add(i - 1);
  }
  return r;
}
