// PrintCard · el montaje, sin pantalla: leer cartas en CMYK, retocar sus tintas y colocarlas en hojas A4 a doble cara (PDF en CMYK).
// Trabaja siempre sobre las propias tintas, sin pasar por RGB; el perfil de color solo se usa para verlas en pantalla (icc.js).
// El mismo archivo se carga en la página y en los hilos que hacen el trabajo pesado (al final). No necesita ninguna librería,
// salvo el lector de JPEG de pdf.js, que se carga la primera vez que hace falta.

const A4 = [210, 297], COLUMNAS = 3, FILAS = 3, POR_HOJA = 9, PT_MM = 72 / 25.4;
// corte = la carta ya cortada; sangre = lo que se imprime de más por cada lado; hueco = blanco entre sangrados (todo en mm)
const MEDIDAS = [
  { id: '63.5x88.9-2', nombre: '63,5 × 88,9 mm, con 2 mm de sangrado', ancho: 63.5, alto: 88.9, sangre: 2, hueco: 0 },
  { id: '63x88-2', nombre: '63 × 88 mm, con 2 mm de sangrado', ancho: 63, alto: 88, sangre: 2, hueco: 0 },
  { id: '63.5x88.9-1', nombre: '63,5 × 88,9 mm, con 1 mm de sangrado y 2 mm entre cartas', ancho: 63.5, alto: 88.9, sangre: 1, hueco: 2 },
];

// ---------------------------------------------------------------- comprimir (lo hace el navegador)
async function pasaPor(datos, flujo, esperado = 0) {
  const w = flujo.writable.getWriter(); w.write(datos).catch(() => {}); w.close().catch(() => {});
  const r = flujo.readable.getReader(), ps = []; let n = 0;
  try { for (;;) { const { done, value } = await r.read(); if (done) break; ps.push(value); n += value.length; } }
  catch (e) { if (!esperado || n < esperado) throw new Error('El archivo está dañado: no se puede descomprimir.'); } // algunos programas dejan bytes de más al final
  const res = new Uint8Array(n); let i = 0; for (const p of ps) { res.set(p, i); i += p.length; } return res;
}
const comprime = d => pasaPor(d, new CompressionStream('deflate')), descomprime = (d, n) => pasaPor(d, new DecompressionStream('deflate'), n);

// ---------------------------------------------------------------- leer TIFF y JPEG en CMYK
function lzwTiff(d, esperado) {
  const res = new Uint8Array(esperado), ini = new Int32Array(4097), largo = new Int32Array(4097); let n = 0, sig = 258, ancho = 9, buf = 0, bits = 0, ant = -1;
  for (let i = 0; ;) {
    while (bits < ancho) { if (i >= d.length) return res; buf = (buf << 8 | d[i++]) & 0xffffff; bits += 8; }
    const c = buf >> (bits - ancho) & ((1 << ancho) - 1); bits -= ancho;
    if (c === 257 || n >= esperado) return res;
    if (c === 256) { sig = 258; ancho = 9; ant = -1; continue; }
    const aqui = n; // cada entrada de la tabla es un trozo de lo ya escrito: la anterior y el primer byte de esta, que van seguidos
    if (ant >= 0 && sig < 4096) { ini[sig] = ant; largo[sig] = aqui - ant + 1; sig++; }
    if (c < 256) res[n++] = c;
    else if (c < sig) for (let j = 0; j < largo[c] && n < esperado; j++) res[n++] = res[ini[c] + j];
    else throw new Error('El archivo está dañado: no se puede descomprimir.');
    ant = aqui; if (sig + 1 >= 1 << ancho && ancho < 12) ancho++;
  }
}
function packBits(d, esperado) {
  const res = new Uint8Array(esperado); let n = 0;
  for (let i = 0; i < d.length && n < esperado;) { const c = d[i++] << 24 >> 24; if (c >= 0) { res.set(d.subarray(i, i + Math.min(c + 1, esperado - n)), n); i += c + 1; n += c + 1; } else if (c !== -128) { res.fill(d[i++], n, n + 1 - c); n += 1 - c; } }
  return res;
}
// → { u8: tintas (4 bytes por píxel), w, h, ppp, icc }
async function leeTiff(b) {
  const v = new DataView(b), le = v.getUint16(0) === 0x4949; if (v.getUint16(2, le) !== 42) throw new Error('Este tipo de TIFF no se puede leer.');
  const T = {}, tam = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 }, p0 = v.getUint32(4, le);
  for (let i = 0; i < v.getUint16(p0, le); i++) {
    const p = p0 + 2 + i * 12, tipo = v.getUint16(p + 2, le), n = v.getUint32(p + 4, le), t = tam[tipo]; if (!t) continue;
    const q = n * t <= 4 ? p + 8 : v.getUint32(p + 8, le);
    T[v.getUint16(p, le)] = t === 1 ? new Uint8Array(b, q, n) : Array.from({ length: n }, (_, k) => tipo === 3 ? v.getUint16(q + k * 2, le) : tipo === 4 ? v.getUint32(q + k * 4, le) : v.getUint32(q + k * 8, le) / (v.getUint32(q + k * 8 + 4, le) || 1));
  }
  const w = T[256][0], h = T[257][0], n = T[277]?.[0] || 1, bits = T[258]?.[0] || 1, comp = T[259]?.[0] || 1, aparte = T[284]?.[0] === 2;
  if (T[262]?.[0] !== 5 || n < 4) throw new Error('No está en CMYK.');
  if (bits !== 8 && bits !== 16) throw new Error('Este tipo de TIFF no se puede leer.');
  const by = bits / 8, tejas = !!T[322], tw = tejas ? T[322][0] : w, th = tejas ? T[323][0] : Math.min(h, T[278]?.[0] || h), pos = T[324] || T[273], cuantos = T[325] || T[279], nc = aparte ? 1 : n;
  const res = new Uint8Array(w * h * 4), nx = Math.ceil(w / tw), ny = Math.ceil(h / th);
  for (let k = 0; k < pos.length; k++) {
    const plano = aparte ? Math.floor(k / (nx * ny)) : 0, kk = k % (nx * ny), x0 = kk % nx * tw, y0 = Math.floor(kk / nx) * th; if (plano > 3) break;
    const filas = tejas ? th : Math.min(th, h - y0), linea = tw * nc * by, esperado = linea * filas; let d = new Uint8Array(b, pos[k], cuantos[k]);
    if (comp === 8 || comp === 32946) d = await descomprime(d, esperado); else if (comp === 5) d = lzwTiff(d, esperado); else if (comp === 32773) d = packBits(d, esperado); else if (comp !== 1) throw new Error('Este tipo de TIFF no se puede leer.');
    const alto = by === 2 ? (le ? 1 : 0) : 0; // de 16 bits se usa el byte de más peso
    if (T[317]?.[0] === 2) { // cada valor viene como diferencia con el de su izquierda
      d = d.slice(); const dv = new DataView(d.buffer);
      for (let y = 0; y < filas; y++) for (let i = y * linea + nc * by; i < (y + 1) * linea; i += by) if (by === 1) d[i] += d[i - nc]; else dv.setUint16(i, dv.getUint16(i, le) + dv.getUint16(i - nc * 2, le), le);
    }
    const an = Math.min(tw, w - x0);
    for (let y = 0; y < Math.min(filas, h - y0); y++) for (let x = 0, i = y * linea + alto, o = ((y0 + y) * w + x0) * 4; x < an; x++, o += 4, i += nc * by) if (aparte) res[o + plano] = d[i]; else { res[o] = d[i]; res[o + 1] = d[i + by]; res[o + 2] = d[i + 2 * by]; res[o + 3] = d[i + 3 * by]; }
  }
  return { u8: res, w, h, ppp: (T[282]?.[0] || 300) * (T[296]?.[0] === 3 ? 2.54 : 1) || 300, icc: T[34675]?.slice() || null };
}

// Las cuatro tintas de un JPEG tal como están escritas en él
let JPG; const RAIZ_APP = typeof document === 'undefined' ? (typeof self === 'undefined' ? '' : self.location.href) : document.currentScript?.src || document.baseURI;
async function jpegCrudo(d, transforma) {
  JPG ||= await import(new URL('libs/pdf.image_decoders.min.js', RAIZ_APP).href);
  const j = new JPG.JpegImage(transforma === undefined ? {} : { colorTransform: transforma }); j.parse(d);
  if (j.numComponents !== 4) throw new Error('No está en CMYK.');
  const u8 = j.getData({ width: j.width, height: j.height, forceRGB: false, isSourcePDF: true });
  return { u8: new Uint8Array(u8.buffer, u8.byteOffset, u8.length), w: j.width, h: j.height };
}
async function leeJpeg(b) {
  const d = new Uint8Array(b), icc = []; let adobe = false, ppp = 300;
  for (let i = 2; i + 4 < d.length && d[i] === 255 && d[i + 1] !== 0xDA;) { // cabeceras: marca de Adobe, resolución y perfil
    const m = d[i + 1], n = d[i + 2] << 8 | d[i + 3], txt = String.fromCharCode(...d.subarray(i + 4, i + 16));
    if (m === 0xEE && txt.startsWith('Adobe')) adobe = true;
    if (m === 0xE0 && txt.startsWith('JFIF') && (d[i + 12] << 8 | d[i + 13]) > 1) ppp = (d[i + 12] << 8 | d[i + 13]) * (d[i + 11] === 2 ? 2.54 : d[i + 11] === 1 ? 1 : 0) || 300;
    if (m === 0xE2 && txt.startsWith('ICC_PROFILE')) icc.push([d[i + 16], d.slice(i + 18, i + 2 + n)]);
    i += 2 + n;
  }
  const r = await jpegCrudo(d); if (adobe) for (let i = 0; i < r.u8.length; i++) r.u8[i] = 255 - r.u8[i]; // con esa marca van en negativo
  return { ...r, ppp, icc: icc.length ? junta(icc.sort((a, c) => a[0] - c[0]).map(x => x[1])) : null };
}
const junta = ps => { const r = new Uint8Array(ps.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of ps) { r.set(p, i); i += p.length; } return r; };
async function leeCara(b) {
  const d = new Uint8Array(b, 0, Math.min(4, b.byteLength));
  if (d[0] === 0xFF && d[1] === 0xD8) return leeJpeg(b);
  if (d[0] === d[1] && (d[0] === 0x49 || d[0] === 0x4D)) return leeTiff(b);
  throw new Error('No es un TIFF ni un JPEG.');
}

// ---------------------------------------------------------------- retoque de color
const RETOQUES = ['claridad', 'intensidad', 'cian', 'magenta', 'amarillo', 'negro']; // de -50 a 50; 0 = sin cambios
const hayRetoque = r => RETOQUES.some(k => r?.[k]);
// Claridad y Negro son curvas que no mueven ni el 0 ni el 100 %: el papel sigue blanco y el texto, negro pleno
function retocar(u8, r) {
  if (!hayRetoque(r)) return u8;
  const curva = 2 ** ((r.claridad || 0) / 50), acota = x => x < 0 ? 0 : x > 1 ? 1 : x, lut = f => Uint8Array.from({ length: 256 }, (_, i) => Math.floor(acota(f(i / 255)) * 255 + .5));
  const [C, M, Y] = RETOQUES.slice(2, 5).map(k => lut(x => acota(x * (1 + (r[k] || 0) / 100)) ** curva)), K = lut(x => x ** (curva * 2 ** (-(r.negro || 0) / 50)));
  const res = new Uint8Array(u8.length), viva = 1 + (r.intensidad || 0) / 100, entero = x => x <= 0 ? 0 : x >= 255 ? 255 : x | 0;
  for (let i = 0; i < u8.length; i += 4) {
    let c = u8[i], m = u8[i + 1], y = u8[i + 2];
    if (viva !== 1) { const g = (c + m + y) / 3; c = entero(g + (c - g) * viva + .5); m = entero(g + (m - g) * viva + .5); y = entero(g + (y - g) * viva + .5); } // las tres se separan o se acercan a su media
    res[i] = C[c]; res[i + 1] = M[m]; res[i + 2] = Y[y]; res[i + 3] = K[u8[i + 3]];
  }
  return res;
}
// Igual que exportar_cmyk.py: donde la suma pasa del límite, baja C, M e Y en proporción y repone una parte en negro. → [tintas, si ha bajado algo]
function limitarTinta(u8, limite) {
  const tope = Math.floor(limite * 255 / 100); let res = null;
  if (limite) for (let i = 0; i < u8.length; i += 4) {
    const c = u8[i], m = u8[i + 1], y = u8[i + 2], total = c + m + y + u8[i + 3]; if (total <= tope) continue;
    res ||= u8.slice(); const k = Math.min(255, u8[i + 3] + .3 * (total - tope) / 2.7), f = Math.max(0, Math.min(1, (tope - k) / Math.max(1, c + m + y)));
    res[i] = c * f; res[i + 1] = m * f; res[i + 2] = y * f; res[i + 3] = k;
  }
  return [res || u8, !!res];
}
// El retoque de una cara: el de su grupo o, si no está en ninguno, el general. carta.retoques: [el del anverso, el del reverso], null = el general
const retoqueDe = (c, reverso, general) => c.retoques?.[reverso ? 1 : 0] || general;
const firmaRetoque = r => RETOQUES.map(k => r[k] || 0).join();
// Nueve retoques alrededor del que hay puesto, cambiando una sola cosa en cada uno
function variantes(r, paso) {
  const base = Object.fromEntries(RETOQUES.map(k => [k, r[k] || 0])), con = (k, d) => ({ ...base, [k]: Math.max(-50, Math.min(50, base[k] + d)) });
  return [base, con('claridad', paso), con('claridad', -paso), con('intensidad', paso), con('intensidad', -paso), con('cian', -paso), con('magenta', -paso), con('amarillo', -paso),
    hayRetoque(base) ? Object.fromEntries(RETOQUES.map(k => [k, 0])) : con('claridad', 2 * paso)];
}

// ---------------------------------------------------------------- JPEG en CMYK
// Cada tinta se comprime por separado y a resolución completa: el negro del texto no ensucia las otras tres. Se guarda en negativo,
// con la marca de Adobe, que es como lo esperan los programas de imprenta (en el PDF lleva /Decode [1 0 1 0 1 0 1 0]).
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const JQ = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const JDC = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const JAC = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125], '01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa'.match(/../g).map(x => parseInt(x, 16))];
function huffman([cuantos, valores]) { const cod = new Uint16Array(256), lar = new Uint8Array(256); let c = 0, k = 0; cuantos.forEach((n, i) => { for (; n--; k++) { cod[valores[k]] = c++; lar[valores[k]] = i + 1; } c <<= 1; }); return [cod, lar]; }
function jpegCMYK(u8, w, h, calidad) {
  const esc = calidad < 50 ? 5000 / calidad : 200 - calidad * 2, Q = JQ.map(q => Math.max(1, Math.min(255, Math.floor((q * esc + 50) / 100))));
  const aan = [1, 1.387039845, 1.306562965, 1.175875602, 1, .785694958, .541196100, .275899379], div = Float32Array.from(Q, (q, i) => 1 / (q * aan[i >> 3] * aan[i & 7] * 8)), orden = Uint8Array.from(ZZ);
  const [dc, dcl] = huffman(JDC), [ac, acl] = huffman(JAC); let s = new Uint8Array(w * h + 4096), n = 0, buf = 0, bits = 0;
  const mete = (...x) => { for (const b of x) s[n++] = b; }, bloque = (m, x) => mete(255, m, x.length + 2 >> 8, x.length + 2 & 255, ...x);
  mete(255, 0xD8); bloque(0xEE, [65, 100, 111, 98, 101, 0, 100, 0, 0, 0, 0, 0]); bloque(0xDB, [0, ...ZZ.map(i => Q[i])]);
  bloque(0xC0, [8, h >> 8, h & 255, w >> 8, w & 255, 4, ...[1, 2, 3, 4].flatMap(i => [i, 0x11, 0])]);
  bloque(0xC4, [0, ...JDC[0], ...JDC[1], 0x10, ...JAC[0], ...JAC[1]]); bloque(0xDA, [4, 1, 0, 2, 0, 3, 0, 4, 0, 0, 63, 0]);
  const pon = (c, l) => { buf = buf << l | c; bits += l; while (bits >= 8) { const b = buf >> (bits - 8) & 255; s[n++] = b; if (b === 255) s[n++] = 0; bits -= 8; } buf &= (1 << bits) - 1; };
  const f = new Float32Array(64), z = new Int32Array(64), ant = [0, 0, 0, 0];
  const pasada = (i, p) => { // transformada del coseno de Arai, Agui y Nakajima: 8 valores desde i, de p en p
    const a0 = f[i] + f[i + 7 * p], a7 = f[i] - f[i + 7 * p], a1 = f[i + p] + f[i + 6 * p], a6 = f[i + p] - f[i + 6 * p], a2 = f[i + 2 * p] + f[i + 5 * p], a5 = f[i + 2 * p] - f[i + 5 * p], a3 = f[i + 3 * p] + f[i + 4 * p], a4 = f[i + 3 * p] - f[i + 4 * p];
    const b0 = a0 + a3, b3 = a0 - a3, b1 = a1 + a2, b2 = a1 - a2, z1 = (b2 + b3) * .707106781; f[i] = b0 + b1; f[i + 4 * p] = b0 - b1; f[i + 2 * p] = b3 + z1; f[i + 6 * p] = b3 - z1;
    const c0 = a4 + a5, c1 = a5 + a6, c2 = a6 + a7, z5 = (c0 - c2) * .382683433, z2 = .541196100 * c0 + z5, z4 = 1.306562965 * c2 + z5, z3 = c1 * .707106781, y1 = a7 + z3, y3 = a7 - z3; f[i + 5 * p] = y3 + z2; f[i + 3 * p] = y3 - z2; f[i + p] = y1 + z4; f[i + 7 * p] = y1 - z4;
  };
  for (let y0 = 0; y0 < h; y0 += 8) for (let x0 = 0; x0 < w; x0 += 8) {
    if (s.length - n < 4096) { const m = new Uint8Array(s.length * 2); m.set(s); s = m; }
    for (let t = 0; t < 4; t++) {
      for (let y = 0; y < 8; y++) { const fila = Math.min(h - 1, y0 + y) * w; for (let x = 0; x < 8; x++) f[y * 8 + x] = 127 - u8[(fila + Math.min(w - 1, x0 + x)) * 4 + t]; } // 255 - tinta - 128
      for (let i = 0; i < 8; i++) pasada(i * 8, 1); for (let i = 0; i < 8; i++) pasada(i, 8);
      for (let i = 0; i < 64; i++) { const j = orden[i], v = f[j] * div[j]; z[i] = v < 0 ? v - .5 : v + .5; }
      let d = z[0] - ant[t]; ant[t] = z[0]; let l = 32 - Math.clz32(Math.abs(d)); pon(dc[l], dcl[l]); if (l) pon(d < 0 ? d + (1 << l) - 1 : d, l);
      let ceros = 0, fin = 63; while (fin && !z[fin]) fin--;
      for (let i = 1; i <= fin; i++) { const v = z[i]; if (!v) { ceros++; continue; } while (ceros > 15) { pon(ac[0xF0], acl[0xF0]); ceros -= 16; } l = 32 - Math.clz32(Math.abs(v)); const c = ceros << 4 | l; pon(ac[c], acl[c]); pon(v < 0 ? v + (1 << l) - 1 : v, l); ceros = 0; }
      if (fin < 63) pon(ac[0], acl[0]);
    }
  }
  if (bits) pon((1 << 8 - bits) - 1, 8 - bits); mete(255, 0xD9); return s.slice(0, n);
}
// Las tintas, listas para guardarlas en un PDF
const DECODE_NEGATIVO = '[1 0 1 0 1 0 1 0]';
async function empaqueta(u8, w, h, jpeg) { return jpeg ? { datos: jpegCMYK(u8, w, h, jpeg), jpeg: true } : { datos: await comprime(u8), jpeg: false }; }

// ---------------------------------------------------------------- PDF
// Se va escribiendo por trozos (Blob), para no tener el PDF entero en la memoria
class PDFHojas {
  constructor() { this.partes = []; this.largo = 0; this.pos = [0, 0]; this.paginas = []; this.mete('%PDF-1.6\n'); this.mete(new Uint8Array([37, 226, 227, 207, 211, 10])); } // objetos 1 (catálogo) y 2 (páginas): al final
  mete(x) { const b = new Blob([x]); this.partes.push(b); this.largo += b.size; }
  escribe(n, ...xs) { this.pos[n - 1] = this.largo; this.mete(`${n} 0 obj\n`); xs.forEach(x => this.mete(x)); this.mete('\nendobj\n'); }
  objeto(...xs) { this.pos.push(0); this.escribe(this.pos.length, ...xs); return this.pos.length; }
  flujo(dic, datos) { return this.objeto(`<<${dic}/Length ${datos.length}>>\nstream\n`, datos, '\nendstream'); }
  imagen(p, w, h) { return this.flujo(`/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceCMYK/BitsPerComponent 8` + (p.jpeg ? '/Filter/DCTDecode/Decode' + DECODE_NEGATIVO : '/Filter/FlateDecode'), p.datos); }
  // Dibujo de 1 bit que se pinta con la tinta que toque: los rótulos, para que el PDF no necesite tipografías
  async mascara(r) { return this.flujo(`/Type/XObject/Subtype/Image/ImageMask true/Width ${r.w}/Height ${r.h}/BitsPerComponent 1/Decode[1 0]/Filter/FlateDecode`, await comprime(r.bits)); }
  async pagina(contenido, imagenes) {
    const c = this.flujo('/Filter/FlateDecode', await comprime(new TextEncoder().encode(contenido))), caja = A4.map(v => (v * PT_MM).toFixed(3)).join(' ');
    this.paginas.push(this.objeto(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${caja}]/TrimBox[0 0 ${caja}]/Contents ${c} 0 R/Resources<</XObject<<${[...imagenes].map(i => `/I${i} ${i} 0 R`).join('')}>>>>>>`));
  }
  async cerrar(icc) {
    let intento = '';
    if (icc) { const p = this.flujo('/N 4/Filter/FlateDecode', await comprime(icc)), n = nombrePerfil(icc).replace(/[^\x20-\x7e]|[()\\]/g, '') || 'CMYK'; intento = `/OutputIntents[<</Type/OutputIntent/S/GTS_PDFX/OutputConditionIdentifier(${n})/Info(${n})/DestOutputProfile ${p} 0 R>>]`; }
    this.escribe(1, `<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None/Duplex/DuplexFlipLongEdge>>${intento}>>`);
    this.escribe(2, `<</Type/Pages/Count ${this.paginas.length}/Kids[${this.paginas.map(p => p + ' 0 R').join(' ')}]>>`);
    const x = this.largo, n = this.pos.length + 1;
    this.mete(`xref\n0 ${n}\n0000000000 65535 f \n${this.pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
    return new Blob(this.partes, { type: 'application/pdf' });
  }
}
function nombrePerfil(icc) {
  const v = new DataView(icc.buffer, icc.byteOffset, icc.length);
  for (let i = 0; i < v.getUint32(128); i++) if (v.getUint32(132 + i * 12) === 0x64657363) { // «desc»
    const p = v.getUint32(136 + i * 12), txt = (a, n, paso) => { let s = ''; for (let j = 0; j < n; j += paso) s += String.fromCharCode(paso === 1 ? v.getUint8(a + j) : v.getUint16(a + j)); return s.replace(/\0[\s\S]*/, '').trim(); };
    return v.getUint32(p) === 0x64657363 ? txt(p + 12, v.getUint32(p + 8), 1) : v.getUint32(p + 8) ? txt(p + v.getUint32(p + 24), v.getUint32(p + 20), 2) : '';
  }
  return '';
}

// ---------------------------------------------------------------- montaje
const mm = (...v) => v.map(x => (x * PT_MM).toFixed(3)).join(' ');
// Centro de las 9 cartas en mm, desde abajo a la izquierda. En el reverso las columnas van al revés: al girar la hoja por el lado
// largo, cada reverso cae detrás de su anverso
function huecos(m, reverso) {
  const px = m.ancho + 2 * m.sangre + m.hueco, py = m.alto + 2 * m.sangre + m.hueco, cols = reverso ? [2, 1, 0] : [0, 1, 2];
  return [0, 1, 2].flatMap(f => cols.map(c => [A4[0] / 2 + (c - 1) * px, A4[1] / 2 + (1 - f) * py]));
}
// Marcas de corte, solo en los márgenes; cruces de registro en las esquinas y tira de color arriba
function marcas(m) {
  const s = ['0 0 0 1 K 0.5 w'], cs = huecos(m), xs = cs.map(c => c[0]), ys = cs.map(c => c[1]), dx = m.ancho / 2 + m.sangre, dy = m.alto / 2 + m.sangre;
  const x0 = Math.min(...xs) - dx, x1 = Math.max(...xs) + dx, y0 = Math.min(...ys) - dy, y1 = Math.max(...ys) + dy, lineas = (v, l) => [...new Set(v.flatMap(c => [c - l / 2, c + l / 2]).map(x => +x.toFixed(4)))].sort((a, b) => a - b);
  for (const x of lineas(xs, m.ancho)) s.push(`${mm(x, 0)} m ${mm(x, y0 - .5)} l S`, `${mm(x, y1 + .5)} m ${mm(x, A4[1])} l S`);
  for (const y of lineas(ys, m.alto)) s.push(`${mm(0, y)} m ${mm(x0 - .5, y)} l S`, `${mm(x1 + .5, y)} m ${mm(A4[0], y)} l S`);
  s.push('1 1 1 1 K 0.3 w'); // registro: en las cuatro tintas, para ver si casan
  for (const x of [2.2, A4[0] - 2.2]) for (const y of [2.2, A4[1] - 2.2]) {
    const k = .5523; s.push(`${mm(x - 1.8, y)} m ${mm(x + 1.8, y)} l S ${mm(x, y - 1.8)} m ${mm(x, y + 1.8)} l S ${mm(x + 1, y)} m ${mm(x + 1, y + k, x + k, y + 1, x, y + 1)} c ${mm(x - k, y + 1, x - 1, y + k, x - 1, y)} c ${mm(x - 1, y - k, x - k, y - 1, x, y - 1)} c ${mm(x + k, y - 1, x + 1, y - k, x + 1, y)} c S`);
  }
  let x = A4[0] / 2 - 8 * 2.6; for (let t = 0; t < 4; t++) for (const v of [1, .75, .5, .25]) { s.push([0, 1, 2, 3].map(i => i === t ? v : 0).join(' ') + ` k ${mm(x, A4[1] - 4, 2.6, 2.6)} re f`); x += 2.6; }
  return s.join('\n');
}
// Las horizontales se giran a la derecha en el anverso y a la izquierda en el reverso: comparten el borde de arriba
const coloca = (w, h, cx, cy, reverso) => w <= h ? mm(w, 0, 0, h, cx - w / 2, cy - h / 2) : reverso ? mm(0, w, -h, 0, cx + h / 2, cy - w / 2) : mm(0, -w, h, 0, cx - h / 2, cy + w / 2);

// cartas: [{ anverso, reverso, copias, retoques }] · retoque: el general · cara(archivo, retoque) → { clave, datos, jpeg, w, h, ppp, icc, baja } · rotulo(texto) → { w, h, bits }
// → { pdf, cartas, hojas, bajadas: caras en las que se ha bajado la tinta, tam: Map archivo → [ancho, alto] en mm }
async function montar({ cartas, medidas: m, retoque = {}, cara, rotulo, textos, avance = () => {} }) {
  const lista = cartas.flatMap(c => Array(c.copias).fill(c)); if (!lista.length) throw new Error('No hay ninguna carta para montar.');
  const pdf = new PDFHojas(), hechas = new Map(), objs = new Map(), tam = new Map(), caras = new Map(), clave = (a, r) => `${a.idCara} ${firmaRetoque(r)}`;
  for (const c of cartas) if (c.copias) for (const rev of [false, true]) { const a = rev ? c.reverso : c.anverso, r = retoqueDe(c, rev, retoque); if (a) caras.set(clave(a, r), [a, r]); } let icc = null, bajadas = 0, n = 0;
  await Promise.all([...caras].map(async ([k, [a, r]]) => { // las caras repetidas (las traseras) se guardan una sola vez
    const p = await cara(a, r), igual = `${p.clave} ${firmaRetoque(r)}`, mmDe = q => [q.w / q.ppp * 25.4, q.h / q.ppp * 25.4];
    if (!hechas.has(igual)) { if (p.icc && !icc) icc = p.icc; bajadas += p.baja ? 1 : 0; hechas.set(igual, { o: pdf.imagen(p, p.w, p.h), t: mmDe(p) }); }
    const x = hechas.get(igual); objs.set(k, x); tam.set(a, x.t); avance(++n / caras.size);
  }));
  const fijo = marcas(m), total = Math.ceil(lista.length / POR_HOJA), vw = m.ancho + 2 * m.sangre, vh = m.alto + 2 * m.sangre;
  for (let hoja = 0; hoja < total; hoja++) for (const rev of [false, true]) {
    const s = [], usadas = new Set(), sitios = huecos(m, rev);
    lista.slice(hoja * POR_HOJA, (hoja + 1) * POR_HOJA).forEach((c, i) => {
      const a = rev ? c.reverso : c.anverso, x = a && objs.get(clave(a, retoqueDe(c, rev, retoque))); if (!x) return; const [cx, cy] = sitios[i]; usadas.add(x.o);
      s.push(`q ${mm(cx - vw / 2, cy - vh / 2, vw, vh)} re W n ${coloca(...x.t, cx, cy, rev)} cm /I${x.o} Do Q`);
    });
    s.push('q ' + fijo + ' Q'); const r = rotulo(textos.hoja(hoja + 1, total, rev)), o = await pdf.mascara(r), ancho = 2.8 * r.w / r.h; usadas.add(o);
    s.push(`q 0 0 0 1 k ${mm(ancho, 0, 0, 2.8, A4[0] / 2 - ancho / 2, 1.2)} cm /I${o} Do Q`); await pdf.pagina(s.join('\n'), usadas);
  }
  return { pdf: await pdf.cerrar(icc), cartas: lista.length, hojas: total, bajadas, tam };
}

// ---------------------------------------------------------------- hoja de prueba
const ROTULO = 6; // mm debajo de cada carta para escribir sus valores
const enLineas = (t, ancho = 46) => { const k = t.length > ancho ? t.lastIndexOf(', ', ancho) + 1 : 0; return k ? [t.slice(0, k), t.slice(k + 1)] : [t]; }; // en una línea o en dos, partiendo por una coma
// Sitio de la carta i en la hoja de prueba: esquina de arriba a la izquierda, en mm desde arriba
const sitioPrueba = (i, m) => [A4[0] / 2 + (i % 3 - 1) * (m.ancho + 4) - m.ancho / 2, 8 + Math.floor(i / 3) * (m.alto + ROTULO)];
// casillas: [{ archivo, retoques, texto }]; retoques = [uno] (carta entera) o [antes, después] (la misma media carta dos veces, una junto a otra)
async function montarPrueba({ casillas, medidas: m, cara, rotulo, titulo }) {
  const pdf = new PDFHojas(), s = [], usadas = new Set(), hechas = new Map(); let icc = null;
  const escribe = async (t, x, y, alto) => { const r = rotulo(t), o = await pdf.mascara(r), ancho = Math.min(alto * r.w / r.h, m.ancho * (alto > 3 ? 3 : 1)); usadas.add(o); s.push(`q 0 0 0 1 k ${mm(ancho, 0, 0, alto, x - ancho / 2, y)} cm /I${o} Do Q`); };
  const imagen = (a, r) => { const k = `${a.idCara} ${firmaRetoque(r)}`; if (!hechas.has(k)) hechas.set(k, cara(a, r).then(p => { if (p.icc && !icc) icc = p.icc; return [pdf.imagen(p, p.w, p.h), p.w / p.ppp * 25.4, p.h / p.ppp * 25.4]; })); return hechas.get(k); };
  await Promise.all(casillas.flatMap(c => c.retoques.map(r => imagen(c.archivo, r))));
  for (const [i, c] of casillas.entries()) {
    const [x, arriba] = sitioPrueba(i, m), y = A4[1] - arriba - m.alto, parte = m.ancho / c.retoques.length;
    for (const [j, r] of c.retoques.entries()) { const [o, w, h] = await imagen(c.archivo, r); usadas.add(o); s.push(`q ${mm(x + j * parte, y, parte, m.alto)} re W n ${coloca(w, h, x + m.ancho / 2 + j * parte, y + m.alto / 2)} cm /I${o} Do Q`); }
    for (const [k, t] of enLineas(`${i + 1} · ${c.texto}`).entries()) await escribe(t, x + m.ancho / 2, y - 2.9 - 2.5 * k, 2.6);
  }
  await escribe(titulo, A4[0] / 2, A4[1] - 6, 3.4); await pdf.pagina(s.join('\n'), usadas); return pdf.cerrar(icc);
}

// ---------------------------------------------------------------- imágenes de un PDF
// p: { datos, jpeg, plano (sin comprimir), w, h, decode, predictor, transforma }: cómo está guardada en el PDF (pdfmontado.js) → tintas
async function leeDePDF(p) {
  const { w, h } = p; let u8;
  if (p.jpeg) { const j = await jpegCrudo(p.datos, p.transforma); u8 = j.u8; if (j.w !== w || j.h !== h) throw new Error('El archivo está dañado: no se puede descomprimir.'); }
  else {
    const linea = w * 4, png = p.predictor >= 10; u8 = p.plano ? p.datos : await descomprime(p.datos, (linea + (png ? 1 : 0)) * h);
    if (png) {
      const r = new Uint8Array(linea * h);
      for (let y = 0; y < h; y++) {
        const f = u8[y * (linea + 1)], e = y * (linea + 1) + 1, o = y * linea;
        for (let x = 0; x < linea; x++) {
          const a = x > 3 ? r[o + x - 4] : 0, b = y ? r[o + x - linea] : 0, c = x > 3 && y ? r[o + x - linea - 4] : 0; let q = 0;
          if (f === 1) q = a; else if (f === 2) q = b; else if (f === 3) q = a + b >> 1; else if (f === 4) { const t = a + b - c, pa = Math.abs(t - a), pb = Math.abs(t - b), pc = Math.abs(t - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
          r[o + x] = u8[e + x] + q;
        }
      }
      u8 = r;
    } else if (p.predictor === 2) { u8 = u8.slice(); for (let y = 0; y < h; y++) for (let x = 4; x < linea; x++) u8[y * linea + x] += u8[y * linea + x - 4]; }
    if (u8.length < linea * h) { const r = new Uint8Array(linea * h); r.set(u8); u8 = r; }
  }
  if (p.decode?.some((v, i) => v !== i % 2)) { const L = [0, 1, 2, 3].map(t => Uint8ClampedArray.from({ length: 256 }, (_, i) => (p.decode[t * 2] + (p.decode[t * 2 + 1] - p.decode[t * 2]) * i / 255) * 255)), r = new Uint8Array(w * h * 4); for (let i = 0; i < r.length; i++) r[i] = L[i & 3][u8[i]]; u8 = r; }
  return u8.length > w * h * 4 ? u8.slice(0, w * h * 4) : u8;
}

// ---------------------------------------------------------------- revisión antes de crear el PDF
const PPP_MIN = 250, TINTA_MINIMA = .1; // TINTA_MINIMA: % de la cara; por debajo son puntos sueltos y no se avisa
// Lo que se mide de una cara, con el retoque puesto → { mm: [lado corto, lado largo], ppp, max: tinta en %, area: % de la cara que pasa }
function medirCara(c, retoque, tinta) {
  const u8 = retocar(c.u8, retoque), tope = Math.floor(tinta * 255 / 100); let max = 0, n = 0;
  for (let i = 0; i < u8.length; i += 4) { const t = u8[i] + u8[i + 1] + u8[i + 2] + u8[i + 3]; if (t > max) max = t; if (t > tope) n++; }
  return { mm: [c.w, c.h].map(v => v / c.ppp * 25.4).sort((a, b) => a - b), ppp: c.ppp, max: Math.floor(max * 100 / 255 + .5), area: n / (c.w * c.h) * 100 };
}
// medida(archivo, carta, si es el reverso) → lo de arriba, o { error }. Igual que revisar() en el Montador A4 del PC. → { falta, error, corta, ppp, tinta }: listas de { i: carta, cara: 'a' | 'b', … }
async function revisar({ cartas, medidas: m, medida, avance = () => {} }) {
  const R = { falta: [], error: [], corta: [], ppp: [], tinta: [] }, caras = cartas.flatMap((c, i) => c.copias ? [[c, i, 'a', c.anverso], [c, i, 'b', c.reverso]] : []); let n = 0;
  const hechas = await Promise.all(caras.map(async ([c, , cara, a]) => { const x = a ? await medida(a, c, cara === 'b') : null; avance(++n / caras.length); return x; }));
  caras.forEach(([c, i, cara], k) => {
    const x = hechas[k], pon = (que, mas) => R[que].push({ i, cara, ...mas }); if (!x) return pon('falta'); if (x.error) return pon('error', { texto: x.error });
    if (x.mm[0] < m.ancho + 2 * m.sangre - .1 || x.mm[1] < m.alto + 2 * m.sangre - .1) pon('corta');
    const ppp = Math.floor(Math.min(x.ppp, c.ppp?.[cara] || Infinity) + .5); if (ppp < PPP_MIN) pon('ppp', { ppp }); // c.ppp: el de sus ilustraciones, si la carta viene de EscCard o HeroCard
    if (x.area >= TINTA_MINIMA) pon('tinta', { max: x.max });
  });
  return R;
}

// ---------------------------------------------------------------- lo que hacen los hilos
const TAREAS = {
  async leer({ datos }) { return leeCara(datos); },
  async cara({ datos, retoque, tinta, jpeg }) { const c = await leeCara(datos), [u8, baja] = limitarTinta(retocar(c.u8, retoque), tinta); return { ...await empaqueta(u8, c.w, c.h, jpeg), w: c.w, h: c.h, ppp: c.ppp, icc: c.icc, baja }; },
  async mini({ datos, lado }) { if (typeof escalar === 'undefined') importScripts('icc.js'); const c = await leeCara(datos), k = lado / Math.min(c.w, c.h), w = Math.round(c.w * k), h = Math.round(c.h * k); return { u8: escalar(c.u8, c.w, c.h, 0, 0, c.w, c.h, w, h), w, h, icc: c.icc }; }, // una miniatura, aún en CMYK
  async medir({ datos, retoque, tinta }) { return medirCara(await leeCara(datos), retoque, tinta); },
  async leerPDF({ p }) { return { u8: await leeDePDF(p), w: p.w, h: p.h }; },
  async retocarPDF({ p, retoque, tinta, jpeg }) { const [u8, baja] = limitarTinta(retocar(await leeDePDF(p), retoque), tinta); return { ...await empaqueta(u8, p.w, p.h, jpeg), baja }; },
};
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = async e => {
  try { const r = await TAREAS[e.data.tarea](e.data), pasa = [...new Set([r.u8, r.datos, r.icc].filter(Boolean).map(x => x.buffer))]; self.postMessage({ r }, pasa); }
  catch (err) { self.postMessage({ error: err.message || String(err) }); }
};
