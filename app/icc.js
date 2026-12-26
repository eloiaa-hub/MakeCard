// PrintCard · ver en pantalla unas tintas CMYK, simulando la impresión con su perfil ICC (colorimétrico relativo, con compensación del
// punto negro). Del perfil se hace una vez una tabla CMYK → sRGB de 17 puntos por tinta, y con ella se convierte cada píxel.

function leePerfil(icc) {
  const v = new DataView(icc.buffer, icc.byteOffset, icc.length), tabla = {}, etiqueta = p => String.fromCharCode(...icc.subarray(p, p + 4));
  if (etiqueta(16) !== 'CMYK' || etiqueta(20) !== 'Lab ') throw new Error('Perfil no válido');
  for (let i = 0; i < v.getUint32(128); i++) tabla[etiqueta(132 + i * 12)] = v.getUint32(136 + i * 12);
  const lineal = (t, x) => { const p = Math.max(0, Math.min(1, x)) * (t.length - 1), i = Math.min(t.length - 2, Math.floor(p)); return t.length < 2 ? t[0] : t[i] + (t[i + 1] - t[i]) * (p - i); };
  const red = (d, g, sal) => e => { // interpola entre los 2^n vecinos de la rejilla
    const n = e.length, i0 = [], f = []; e.forEach((x, k) => { const p = Math.max(0, Math.min(1, x)) * (g[k] - 1), i = Math.max(0, Math.min(g[k] - 2, Math.floor(p))); i0.push(i); f.push(p - i); });
    const r = new Array(sal).fill(0);
    for (let c = 0; c < 1 << n; c++) { let peso = 1, pos = 0; for (let k = 0; k < n; k++) { const s = c >> k & 1; peso *= s ? f[k] : 1 - f[k]; pos = pos * g[k] + Math.min(g[k] - 1, i0[k] + s); } if (peso) for (let o = 0; o < sal; o++) r[o] += peso * d[pos * sal + o]; }
    return r;
  };
  const curva = p => { // «curv» y «para» → [función, bytes que ocupa]
    if (etiqueta(p) === 'curv') { const n = v.getUint32(p + 8); if (!n) return [x => x, 12]; if (n === 1) { const g = v.getUint16(p + 12) / 256; return [x => Math.max(0, x) ** g, 14]; } const t = Float64Array.from({ length: n }, (_, i) => v.getUint16(p + 12 + i * 2) / 65535); return [x => lineal(t, x), 12 + n * 2]; }
    const tipo = v.getUint16(p + 8), n = [1, 3, 4, 5, 7][tipo], [g, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0] = Array.from({ length: n }, (_, i) => v.getInt32(p + 12 + i * 4) / 65536), pot = x => Math.max(0, a * x + b) ** g;
    return [tipo === 0 ? x => Math.max(0, x) ** g : tipo === 1 ? x => x >= -b / a ? pot(x) : 0 : tipo === 2 ? x => x >= -b / a ? pot(x) + c : c : tipo === 3 ? x => x >= d ? pot(x) : c * x : x => x >= d ? pot(x) + e : c * x + f, 12 + n * 4];
  };
  // Una tabla del perfil como función: de 0-1 a 0-1, y cómo va escrito en ella el color Lab
  const lee = nombre => {
    const p = tabla[nombre]; if (p === undefined) return null; const tipo = etiqueta(p), ent = v.getUint8(p + 8), sal = v.getUint8(p + 9);
    if (tipo === 'mft1' || tipo === 'mft2') {
      const g = v.getUint8(p + 10), ocho = tipo === 'mft1', ne = ocho ? 256 : v.getUint16(p + 48), ns = ocho ? 256 : v.getUint16(p + 50); let q = ocho ? p + 48 : p + 52;
      const saca = n => { const t = Float64Array.from({ length: n }, (_, i) => ocho ? v.getUint8(q + i) / 255 : v.getUint16(q + i * 2) / 65535); q += n * (ocho ? 1 : 2); return t; };
      const E = Array.from({ length: ent }, () => saca(ne)), R = red(saca(g ** ent * sal), Array(ent).fill(g), sal), S = Array.from({ length: sal }, () => saca(ns));
      return { f: e => R(e.map((x, i) => lineal(E[i], x))).map((x, i) => lineal(S[i], x)), lab: ocho ? [255 / 2.55, 255, 128] : [65535 / 652.8, 65535 / 256, 128] };
    }
    if (tipo !== 'mAB ' && tipo !== 'mBA ') return null;
    const [oB, oMat, oM, oC, oA] = [12, 16, 20, 24, 28].map(o => v.getUint32(p + o)), curvas = (o, n) => { if (!o) return e => e; let q = p + o; const c = []; for (let i = 0; i < n; i++) { const [f, l] = curva(q); c.push(f); q += l + 3 & ~3; } return e => e.map((x, i) => c[i](x)); };
    const aB = tipo === 'mAB ', B = curvas(oB, aB ? sal : ent), M = curvas(oM, 3), A = curvas(oA, aB ? ent : sal); let R = e => e, mat = e => e;
    if (oMat) { const m = Array.from({ length: 12 }, (_, i) => v.getInt32(p + oMat + i * 4) / 65536); mat = e => [0, 1, 2].map(i => Math.max(0, Math.min(1, m[i * 3] * e[0] + m[i * 3 + 1] * e[1] + m[i * 3 + 2] * e[2] + m[9 + i]))); }
    if (oC) { const q = p + oC, g = Array.from({ length: ent }, (_, i) => v.getUint8(q + i)), by = v.getUint8(q + 16); R = red(Float64Array.from({ length: g.reduce((a, b) => a * b, sal) }, (_, i) => by === 1 ? v.getUint8(q + 20 + i) / 255 : v.getUint16(q + 20 + i * 2) / 65535), g, sal); }
    return { f: aB ? e => B(mat(M(R(A(e))))) : e => A(R(M(mat(B(e))))), lab: [100, 255, 128] };
  };
  return lee;
}
const D50 = [.9642, 1, .8249];
const labXYZ = ([L, a, b]) => { const y = (L + 16) / 116, f = t => t > 6 / 29 ? t ** 3 : (t - 4 / 29) * 3 * (6 / 29) ** 2; return [f(y + a / 500), f(y), f(y - b / 200)]; }; // en partes del blanco
const aLab = (t, e) => { const r = t.f(e), k = t.lab; return [r[0] * k[0], r[1] * k[1] - k[2], r[2] * k[1] - k[2]]; }, deLab = (t, [L, a, b]) => t.f([L / t.lab[0], (a + t.lab[2]) / t.lab[1], (b + t.lab[2]) / t.lab[1]]);
// El negro más oscuro que da el perfil (en partes del blanco): se hace coincidir con el negro de la pantalla
function negroDe(lee, A) { const I = lee('B2A0'); return I ? labXYZ([Math.max(0, Math.min(50, aLab(A, deLab(I, [0, 0, 0]))[0])), 0, 0])[1] : 0; }
function tablaICC(icc) {
  const lee = leePerfil(icc), A = lee('A2B1') || lee('A2B0'), G = 17, T = new Float32Array(G ** 4 * 3); if (!A) throw new Error('Perfil no válido');
  const negro = negroDe(lee, A);
  const gama = x => x <= 0 ? 0 : x >= 1 ? 255 : 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055); let i = 0;
  for (let c = 0; c < G; c++) for (let m = 0; m < G; m++) for (let y = 0; y < G; y++) for (let k = 0; k < G; k++) {
    const [X, Y, Z] = labXYZ(aLab(A, [c, m, y, k].map(q => q / (G - 1)))).map((q, j) => (q - negro) / (1 - negro) * D50[j]);
    T[i++] = gama(3.1338561 * X - 1.6168667 * Y - .4906146 * Z); T[i++] = gama(-.9787684 * X + 1.9161415 * Y + .0334540 * Z); T[i++] = gama(.0719453 * X - .2289914 * Y + 1.4052427 * Z);
  }
  return T;
}
// tintas (4 bytes por píxel) → RGBA para un canvas. En C, M e Y se interpola en tetraedros; en K, entre dos capas
function aPantalla(u8, T) {
  const n = u8.length, res = new Uint8ClampedArray(n), I = aPantalla.I ||= Uint8Array.from({ length: 256 }, (_, v) => Math.min(15, Math.floor(v * 16 / 255))), F = aPantalla.F ||= Float32Array.from({ length: 256 }, (_, v) => v * 16 / 255 - Math.min(15, Math.floor(v * 16 / 255)));
  const PC = 17 ** 3 * 3, PM = 17 ** 2 * 3, PY = 17 * 3, ent = new Uint32Array(u8.buffer.byteLength % 4 || u8.byteOffset % 4 ? u8.slice().buffer : u8.buffer, u8.byteOffset % 4 ? 0 : u8.byteOffset, n >> 2), sal = new Uint32Array(res.buffer); let ant = ent[0] ^ 1, ultimo = 0;
  for (let i = 0, j = 0; i < n; i += 4, j++) {
    if (ent[j] === ant) { sal[j] = ultimo; continue; }
    const c = u8[i], m = u8[i + 1], y = u8[i + 2], k = u8[i + 3], fc = F[c], fm = F[m], fy = F[y], fk = F[k], p0 = I[c] * PC + I[m] * PM + I[y] * PY + I[k] * 3, p3 = p0 + PC + PM + PY; let p1, p2, a, b, d;
    if (fc >= fm) { if (fm >= fy) { p1 = p0 + PC; p2 = p1 + PM; a = fc; b = fm; d = fy; } else if (fc >= fy) { p1 = p0 + PC; p2 = p1 + PY; a = fc; b = fy; d = fm; } else { p1 = p0 + PY; p2 = p1 + PC; a = fy; b = fc; d = fm; } }
    else if (fc >= fy) { p1 = p0 + PM; p2 = p1 + PC; a = fm; b = fc; d = fy; } else if (fm >= fy) { p1 = p0 + PM; p2 = p1 + PY; a = fm; b = fy; d = fc; } else { p1 = p0 + PY; p2 = p1 + PM; a = fy; b = fm; d = fc; }
    const w0 = 1 - a, w1 = a - b, w2 = b - d, g = 1 - fk;
    for (let o = 0; o < 3; o++) res[i + o] = g * (w0 * T[p0 + o] + w1 * T[p1 + o] + w2 * T[p2 + o] + d * T[p3 + o]) + fk * (w0 * T[p0 + 3 + o] + w1 * T[p1 + 3 + o] + w2 * T[p2 + 3 + o] + d * T[p3 + 3 + o]);
    res[i + 3] = 255; ant = ent[j]; ultimo = sal[j];
  }
  return res;
}
// Un trozo de una imagen (en píxeles, con decimales) llevado a otro tamaño. Al reducir se promedia; muy ampliado, se ven los píxeles
function escalar(u8, w, h, x0, y0, x1, y1, W, H) {
  const pesos = (a, b, N, max) => { const e = (b - a) / N, r = Math.max(1, e), L = []; for (let i = 0; i < N; i++) { const c = a + (i + .5) * e, ps = []; if (e < 1 / 3) ps.push([Math.max(0, Math.min(max - 1, Math.floor(c))), 1]); else { let s = 0; for (let j = Math.ceil(c - r - .5); j <= c + r - .5; j++) { const p = 1 - Math.abs(j + .5 - c) / r; if (p > 0) { ps.push([Math.max(0, Math.min(max - 1, j)), p]); s += p; } } ps.forEach(q => q[1] /= s); } L.push(ps); } return L; };
  const X = pesos(x0, x1, W, w), Y = pesos(y0, y1, H, h), fila = Y[0][0][0], filas = Y[H - 1].at(-1)[0] - fila + 1, t = new Float32Array(W * filas * 4), res = new Uint8Array(W * H * 4);
  for (let y = 0; y < filas; y++) for (let x = 0, o = y * W * 4; x < W; x++, o += 4) for (const [j, p] of X[x]) { const i = ((y + fila) * w + j) * 4; t[o] += u8[i] * p; t[o + 1] += u8[i + 1] * p; t[o + 2] += u8[i + 2] * p; t[o + 3] += u8[i + 3] * p; }
  const l = new Float32Array(W * 4);
  for (let y = 0; y < H; y++) { l.fill(.5); for (const [j, p] of Y[y]) { const o = (j - fila) * W * 4; for (let i = 0; i < l.length; i++) l[i] += t[o + i] * p; } res.set(l, y * W * 4); }
  return res;
}

// Al revés: sRGB → tintas (0-255), una tabla de 33 puntos por color. También colorimétrico relativo y con compensación del punto negro
const RED_RGB = 33;
function tablaTintas(icc) {
  const lee = leePerfil(icc), A = lee('A2B1') || lee('A2B0'), B = lee('B2A1') || lee('B2A0'), G = RED_RGB, T = new Float32Array(G ** 3 * 4); if (!A || !B) throw new Error('Perfil no válido');
  const negro = negroDe(lee, A), luz = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4, V = Array.from({ length: G }, (_, i) => luz(i / (G - 1))), f = t => t > (6 / 29) ** 3 ? Math.cbrt(t) : t / 3 / (6 / 29) ** 2 + 4 / 29; let i = 0;
  for (const r of V) for (const g of V) for (const b of V) {
    const [x, y, z] = [(.4360747 * r + .3850649 * g + .1430804 * b) / D50[0], .2225045 * r + .7168786 * g + .0606169 * b, (.0139322 * r + .0971045 * g + .7141733 * b) / D50[2]].map(q => f(Math.min(1, q) * (1 - negro) + negro));
    for (const t of deLab(B, [116 * y - 16, 500 * (x - y), 200 * (y - z)])) T[i++] = 255 * Math.max(0, Math.min(1, t));
  }
  return T;
}
// Las tintas de un color sRGB, en res[0..3]. Se interpola en tetraedros: los grises no se tiñen
function aTintas(r, g, b, T, res) {
  const G = RED_RGB, k = (G - 1) / 255, ir = Math.min(G - 2, r * k | 0), ig = Math.min(G - 2, g * k | 0), ib = Math.min(G - 2, b * k | 0), fr = r * k - ir, fg = g * k - ig, fb = b * k - ib, PR = G * G * 4, PG = G * 4, p0 = ir * PR + ig * PG + ib * 4, p3 = p0 + PR + PG + 4; let p1, p2, a, m, z;
  if (fr >= fg) { if (fg >= fb) { p1 = p0 + PR; p2 = p1 + PG; a = fr; m = fg; z = fb; } else if (fr >= fb) { p1 = p0 + PR; p2 = p1 + 4; a = fr; m = fb; z = fg; } else { p1 = p0 + 4; p2 = p1 + PR; a = fb; m = fr; z = fg; } }
  else if (fr >= fb) { p1 = p0 + PG; p2 = p1 + PR; a = fg; m = fr; z = fb; } else if (fg >= fb) { p1 = p0 + PG; p2 = p1 + 4; a = fg; m = fb; z = fr; } else { p1 = p0 + 4; p2 = p1 + PG; a = fb; m = fg; z = fr; }
  for (let o = 0; o < 4; o++) res[o] = (1 - a) * T[p0 + o] + (a - m) * T[p1 + o] + (m - z) * T[p2 + o] + z * T[p3 + o];
}
