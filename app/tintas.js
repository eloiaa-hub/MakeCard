// Pasar una cara a CMYK en el navegador, para mandarla a PrintCard. Se ejecuta en un hilo (enviar.js le pasa las capas ya dibujadas) y hace
// lo mismo que exportar_cmyk.py: textos y formas de un color con su tinta exacta, el negro solo con K y lo demás con el perfil FOGRA39.
importScripts('icc.js', 'montaje.js'); // de montaje.js solo se usa comprime()

let PERFIL; const perfil = () => PERFIL ||= fetch('libs/FOGRA39L.icc').then(async r => { if (!r.ok) throw new Error('No se ha podido cargar el perfil de color. Comprueba tu conexión.'); const icc = new Uint8Array(await r.arrayBuffer()); return { icc, T: tablaTintas(icc) }; }).catch(e => { PERFIL = null; throw e; });
const esNegro = (r, g, b) => { const x = Math.max(r, g, b); return x < 70 && x - Math.min(r, g, b) < 30; }; // el mismo criterio que hex_to_cmyk
const SOLO_K = [0, 0, 0, 255];

// capas: [{ rgba, tipo: 'mask' | 'rgb', hex, cmyk (0-100), negro }], de abajo arriba → tintas, 4 bytes por píxel
function compone(capas, w, h, T) {
  const n = w * h * 4, L = new Float32Array(n), t = [0, 0, 0, 0];
  for (const c of capas) {
    const d = c.rgba;
    if (c.tipo === 'mask') {
      let q = SOLO_K; if (c.cmyk) q = [0, 1, 2, 3].map(i => Math.max(0, Math.min(100, +c.cmyk[i] || 0)) * 2.55);
      else { const v = parseInt(/[0-9a-f]{6}/i.exec(c.hex || '')?.[0] || '000000', 16), rgb = [v >> 16, v >> 8 & 255, v & 255]; if (!esNegro(...rgb)) { aTintas(...rgb, T, t); q = [...t]; } }
      const soloK = !q[0] && !q[1] && !q[2] && q[3] > 127; // el negro sobreimprime: no quita el color de debajo
      for (let i = 0; i < n; i += 4) { const a = d[i + 3] / 255; if (!a) continue; const s = 1 - a; if (!soloK) { L[i] = L[i] * s + q[0] * a; L[i + 1] = L[i + 1] * s + q[1] * a; L[i + 2] = L[i + 2] * s + q[2] * a; } L[i + 3] = L[i + 3] * s + q[3] * a; }
      continue;
    }
    let r = -1, g = 0, b = 0, k = false;
    for (let i = 0; i < n; i += 4) {
      const a = d[i + 3] / 255; if (!a) continue;
      if (d[i] !== r || d[i + 1] !== g || d[i + 2] !== b) { r = d[i]; g = d[i + 1]; b = d[i + 2]; k = c.negro && esNegro(r, g, b); if (!k) aTintas(r, g, b, T, t); }
      const s = 1 - a; if (k) { L[i + 3] = L[i + 3] * s + 255 * a; continue; }
      L[i] = L[i] * s + t[0] * a; L[i + 1] = L[i + 1] * s + t[1] * a; L[i + 2] = L[i + 2] * s + t[2] * a; L[i + 3] = L[i + 3] * s + t[3] * a;
    }
  }
  const u8 = new Uint8Array(n); for (let i = 0; i < n; i++) u8[i] = Math.min(255, L[i] + .5); return u8;
}
// Un TIFF con las cuatro tintas, comprimido sin pérdida y con su perfil dentro
async function escribeTiff(u8, w, h, ppp, icc) {
  const datos = await comprime(u8), E = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 4, 'bits'], [259, 3, 1, 8], [262, 3, 1, 5], [273, 4, 1, 'datos'], [277, 3, 1, 4], [278, 4, 1, h], [279, 4, 1, datos.length], [282, 5, 1, 'ppp'], [283, 5, 1, 'ppp'], [284, 3, 1, 1], [296, 3, 1, 2], [34675, 7, icc.length, 'icc']];
  const fin = 8 + 2 + E.length * 12 + 4, en = { bits: fin, ppp: fin + 8, icc: fin + 16 }; en.datos = en.icc + icc.length + icc.length % 2;
  const b = new Uint8Array(en.datos + datos.length), v = new DataView(b.buffer); v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, 8, true); v.setUint16(8, E.length, true);
  E.forEach(([et, tipo, n, x], i) => { const p = 10 + i * 12; v.setUint16(p, et, true); v.setUint16(p + 2, tipo, true); v.setUint32(p + 4, n, true); if (typeof x === 'number' && tipo === 3) v.setUint16(p + 8, x, true); else v.setUint32(p + 8, en[x] ?? x, true); });
  for (let i = 0; i < 4; i++) v.setUint16(en.bits + i * 2, 8, true); v.setUint32(en.ppp, ppp, true); v.setUint32(en.ppp + 4, 1, true); b.set(icc, en.icc); b.set(datos, en.datos); return b;
}
self.onmessage = async e => {
  try { const { capas, w, h, ppp } = e.data, { icc, T } = await perfil(), r = await escribeTiff(compone(capas, w, h, T), w, h, ppp, icc); self.postMessage({ r }, [r.buffer]); }
  catch (err) { self.postMessage({ error: err.message || String(err) }); }
};
