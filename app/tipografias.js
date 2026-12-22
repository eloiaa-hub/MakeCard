// ---------- Editor de tipografías ----------
// Dibujas cada letra con curvas (o la importas de un SVG o de otra fuente) y se genera un .otf en fuentes/
// que se puede usar enseguida en las capas de texto. Usa opentype.js (MIT) para escribir la fuente.
// Fuente de trabajo: fuentes/propias/<nombre>.tipografia.json · fuente generada: fuentes/<nombre>.otf
// Puntos: {x, y, i:[x,y]|null (asa de entrada), o:[x,y]|null (asa de salida), s: liso}. Unidades de fuente, y hacia arriba.
let SIMBOLOS_TY = {};  // nombre -> { familia, ch }: símbolos de tus tipografías, en el texto como [nombre]
const TY_SET = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZabcdefghijklmnñopqrstuvwxyz0123456789ÁÉÍÓÚÜáéíóúüÀÈÒÏÇàèòïç.,;:¡!¿?\'"«»“”‘’-–—()[]/&%+=*#@·…';
const TY = { T: null, nombre: '', key: null, sel: new Set(), tool: 'sel', z: 0.5, ox: 0, oy: 0, undo: [], redo: [], drawing: -1, clip: null,
  dirty: false, cache: {}, prevFace: null, prevN: 0, prevTimer: 0, drag: null, hover: null, imgs: {} };
const tyKey = u => 'u' + u.toString(16).toUpperCase().padStart(4, '0');
const tyR = v => Math.round(v);
const tyCh = u => String.fromCodePoint(u);

function tyNueva(familia) {
  return { formato: 1, familia, peso: 400, estilo: 'normal', upm: 1000, asc: 800, desc: 200, cap: 700, xh: 480, espacio: 250,
    juego: [...TY_SET].map(c => c.codePointAt(0)), glifos: {} };
}
function tyArchivo(T) {  // nombre de archivo: Familia-Estilo
  const est = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' }[T.peso] || String(T.peso);
  const st = T.estilo === 'italic' ? (est === 'Regular' ? 'Italic' : est + 'Italic') : est;
  return (T.familia || 'MiFuente').replace(/[^\w\- áéíóúñÁÉÍÓÚÑ]/g, '_').trim().replace(/\s+/g, '') + '-' + st;
}
const tyStyleName = T => { const n = tyArchivo(T).split('-').pop(); return n.replace(/([a-z])([A-Z])/g, '$1 $2'); };
function tyG(key, create) {
  const T = TY.T; let g = T.glifos[key];
  if (!g && create) { const u = parseInt(key.slice(1), 16); g = T.glifos[key] = { u, ancho: Math.round(T.upm * 0.6), c: [] }; }
  return g;
}

// ---------- geometría ----------
function tySeg(a, b) { return [a.x, a.y, ...(a.o || [a.x, a.y]), ...(b.i || [b.x, b.y]), b.x, b.y]; }
function tyBez(s, t) {
  const m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
  return [a * s[0] + b * s[2] + c * s[4] + d * s[6], a * s[1] + b * s[3] + c * s[5] + d * s[7]];
}
function tyPoly(ct, n = 10) {
  const pts = [];
  for (let k = 0; k < ct.length; k++) { const s = tySeg(ct[k], ct[(k + 1) % ct.length]); for (let j = 0; j < n; j++) pts.push(tyBez(s, j / n)); }
  return pts;
}
function tyArea(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function tyInside(pt, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function tyReverse(ct) { return ct.slice().reverse().map(p => ({ ...p, i: p.o, o: p.i })); }
// Dirección de los contornos según cuántos otros los rodean: exteriores en un sentido, huecos en el otro (regla nonzero)
function tyFixDir(cs) {
  cs = cs.filter(c => c.length > 1);
  const polys = cs.map(c => tyPoly(c, 6));
  return cs.map((c, k) => {
    const samp = polys[k].filter((_, j) => j % 6 === 0).slice(0, 7);
    let depth = 0;
    polys.forEach((q, j) => { if (j !== k && q.length > 2) { const n = samp.filter(p => tyInside(p, q)).length; if (n > samp.length / 2) depth++; } });
    const ccw = tyArea(polys[k]) > 0;
    return (depth % 2 === 0) === ccw ? c : tyReverse(c);
  });
}
function tyTrace(ctx, cs, f, abiertoIdx = -1) {
  cs.forEach((c, k) => {
    if (!c.length) return;
    const p0 = f(c[0].x, c[0].y); ctx.moveTo(p0[0], p0[1]);
    const n = k === abiertoIdx ? c.length - 1 : c.length;
    for (let j = 0; j < n; j++) {
      const a = c[j], b = c[(j + 1) % c.length];
      if (a.o || b.i) { const c1 = f(...(a.o || [a.x, a.y])), c2 = f(...(b.i || [b.x, b.y])), e = f(b.x, b.y); ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], e[0], e[1]); }
      else { const e = f(b.x, b.y); ctx.lineTo(e[0], e[1]); }
    }
    if (k !== abiertoIdx) ctx.closePath();
  });
}
function tyBBox(cs) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  cs.forEach(c => tyPoly(c, 8).forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}
function tyMapCs(cs, fn) {  // fn(x,y)->[x,y], también asas
  return cs.map(c => c.map(p => { const [x, y] = fn(p.x, p.y); return { ...p, x: tyR(x), y: tyR(y), i: p.i && fn(...p.i).map(tyR), o: p.o && fn(...p.o).map(tyR) }; }));
}
function tySmoothFlags(cs) {
  cs.forEach(c => c.forEach(p => {
    if (p.i && p.o) { const ax = p.x - p.i[0], ay = p.y - p.i[1], bx = p.o[0] - p.x, by = p.o[1] - p.y; const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      p.s = la > 0 && lb > 0 && Math.abs(ax * by - ay * bx) / (la * lb) < 0.02 && ax * bx + ay * by > 0; } else p.s = false;
  }));
  return cs;
}
// opentype.js Path -> contornos editables
function tyFromCommands(cmds, s = 1, dx = 0) {
  const cs = []; let cur = null, last = null;
  const P2 = (x, y) => [x * s + dx, y * s];
  for (const k of cmds) {
    if (k.type === 'M') { cur = []; cs.push(cur); const [x, y] = P2(k.x, k.y); cur.push(last = { x, y, i: null, o: null }); }
    else if (!cur) continue;
    else if (k.type === 'L') { const [x, y] = P2(k.x, k.y); cur.push(last = { x, y, i: null, o: null }); }
    else if (k.type === 'C') { last.o = P2(k.x1, k.y1); const [x, y] = P2(k.x, k.y); cur.push(last = { x, y, i: P2(k.x2, k.y2), o: null }); }
    else if (k.type === 'Q') { const [qx, qy] = P2(k.x1, k.y1), [x, y] = P2(k.x, k.y);
      last.o = [last.x + 2 / 3 * (qx - last.x), last.y + 2 / 3 * (qy - last.y)]; cur.push(last = { x, y, i: [x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y)], o: null }); }
    else if (k.type === 'Z') {
      if (cur.length > 1) { const f = cur[0], l = cur[cur.length - 1]; if (Math.abs(f.x - l.x) < 0.01 && Math.abs(f.y - l.y) < 0.01) { f.i = l.i; cur.pop(); } }
      cur = null;
    }
  }
  const out = cs.filter(c => c.length > 1).map(c => c.map(p => ({ x: tyR(p.x), y: tyR(p.y), i: p.i && p.i.map(tyR), o: p.o && p.o.map(tyR) })));
  // asas que coinciden con su punto = sin asa
  out.forEach(c => c.forEach(p => { if (p.i && p.i[0] === p.x && p.i[1] === p.y) p.i = null; if (p.o && p.o[0] === p.x && p.o[1] === p.y) p.o = null; }));
  return tySmoothFlags(out);
}
// ---------- SVG -> comandos (M L C Z absolutos), con arcos y formas básicas ----------
function tyArc(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  const sn = Math.sin(phi * Math.PI / 180), cs = Math.cos(phi * Math.PI / 180);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = cs * dx + sn * dy, y1p = -sn * dx + cs * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / den)); if (fa === fs) co = -co;
  const cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx, cx = cs * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry, vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
  let th = ang(1, 0, ux, uy), dth = ang(ux, uy, vx, vy);
  if (!fs && dth > 0) dth -= 2 * Math.PI; if (fs && dth < 0) dth += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2) - 1e-9)), d = dth / n, k = 4 / 3 * Math.tan(d / 4), out = [];
  const M = (a, b) => [cx + rx * a * cs - ry * b * sn, cy + rx * a * sn + ry * b * cs];
  for (let i = 0; i < n; i++) {
    const t1 = th + i * d, t2 = t1 + d, c1 = Math.cos(t1), s1 = Math.sin(t1), c2 = Math.cos(t2), s2 = Math.sin(t2);
    out.push([...M(c1 - k * s1, s1 + k * c1), ...M(c2 + k * s2, s2 - k * c2), ...M(c2, s2)]);
  }
  return out;
}
function tyParseD(d) {
  const tk = String(d).match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g) || [];
  const out = []; let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null;
  const num = () => parseFloat(tk[i++]);
  const isN = () => i < tk.length && !/^[A-Za-z]$/.test(tk[i]);
  while (i < tk.length) {
    if (/^[A-Za-z]$/.test(tk[i])) cmd = tk[i++]; else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === 'Z') { out.push({ type: 'Z' }); x = sx; y = sy; lc = lq = null; continue; }
    do {
      const bx = rel ? x : 0, by = rel ? y : 0;
      if (C === 'M') { x = bx + num(); y = by + num(); sx = x; sy = y; out.push({ type: 'M', x, y }); cmd = rel ? 'l' : 'L'; lc = lq = null; if (!isN()) break; continue; }
      if (C === 'L') { x = bx + num(); y = by + num(); out.push({ type: 'L', x, y }); lc = lq = null; }
      else if (C === 'H') { x = bx + num(); out.push({ type: 'L', x, y }); lc = lq = null; }
      else if (C === 'V') { y = by + num(); out.push({ type: 'L', x, y }); lc = lq = null; }
      else if (C === 'C') { const x1 = bx + num(), y1 = by + num(), x2 = bx + num(), y2 = by + num(); x = bx + num(); y = by + num(); out.push({ type: 'C', x1, y1, x2, y2, x, y }); lc = [x2, y2]; lq = null; }
      else if (C === 'S') { const x1 = lc ? 2 * x - lc[0] : x, y1 = lc ? 2 * y - lc[1] : y, x2 = bx + num(), y2 = by + num(); x = bx + num(); y = by + num(); out.push({ type: 'C', x1, y1, x2, y2, x, y }); lc = [x2, y2]; lq = null; }
      else if (C === 'Q') { const qx = bx + num(), qy = by + num(), ex = bx + num(), ey = by + num(); out.push({ type: 'Q', x1: qx, y1: qy, x: ex, y: ey }); x = ex; y = ey; lq = [qx, qy]; lc = null; }
      else if (C === 'T') { const qx = lq ? 2 * x - lq[0] : x, qy = lq ? 2 * y - lq[1] : y, ex = bx + num(), ey = by + num(); out.push({ type: 'Q', x1: qx, y1: qy, x: ex, y: ey }); x = ex; y = ey; lq = [qx, qy]; lc = null; }
      else if (C === 'A') { const rx = num(), ry = num(), ph = num(), fa = +tk[i++], fs = +tk[i++], ex = bx + num(), ey = by + num();
        tyArc(x, y, rx, ry, ph, fa, fs, ex, ey).forEach(s => out.push({ type: 'C', x1: s[0], y1: s[1], x2: s[2], y2: s[3], x: s[4], y: s[5] })); x = ex; y = ey; lc = lq = null; }
      else { i++; }
    } while (isN());
  }
  return out;
}
// Lee un SVG (texto) y devuelve contornos en coordenadas del SVG (y hacia abajo) ya con sus transformaciones
function tySVGContours(text) {
  let svg;
  if (/<svg[\s>]/i.test(text)) svg = text;
  else if (/^\s*[Mm]/.test(text)) svg = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${esc(text)}"/></svg>`;
  else throw new Error('No parece un SVG ni un trazado (d="M…").');
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'), root = doc.querySelector('svg');
  if (!root || doc.querySelector('parsererror')) throw new Error('El SVG no se puede leer.');
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden';
  const live = document.importNode(root, true); host.appendChild(live); document.body.appendChild(host);
  const all = [];
  try {
    live.querySelectorAll('path,rect,circle,ellipse,polygon,polyline').forEach(el => {
      if (el.closest('defs,clipPath,mask,symbol')) return;
      const A = n => parseFloat(el.getAttribute(n)) || 0; let d = '';
      const t = el.tagName.toLowerCase();
      if (t === 'path') d = el.getAttribute('d') || '';
      else if (t === 'rect') { const x = A('x'), y = A('y'), w = A('width'), h = A('height'); d = `M${x} ${y}H${x + w}V${y + h}H${x}Z`; }
      else if (t === 'circle' || t === 'ellipse') { const cx = A('cx'), cy = A('cy'), rx = t === 'circle' ? A('r') : A('rx'), ry = t === 'circle' ? A('r') : A('ry'); d = `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`; }
      else { const p = (el.getAttribute('points') || '').trim(); if (p) d = 'M' + p + (t === 'polygon' ? 'Z' : 'Z'); }
      const st = getComputedStyle(el);
      if (!d || st.fill === 'none' || st.display === 'none') return;
      const m = el.getCTM && el.getCTM();
      const f = m ? (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] : (x, y) => [x, y];
      const cmds = tyParseD(d).map(k => { const o = { ...k }; if ('x' in k) [o.x, o.y] = f(k.x, k.y); if ('x1' in k) [o.x1, o.y1] = f(k.x1, k.y1); if ('x2' in k) [o.x2, o.y2] = f(k.x2, k.y2); return o; });
      // cada subtrazado termina cerrado
      const fixed = []; cmds.forEach((k, j) => { if (k.type === 'M' && fixed.length && fixed[fixed.length - 1].type !== 'Z') fixed.push({ type: 'Z' }); fixed.push(k); });
      if (fixed.length && fixed[fixed.length - 1].type !== 'Z') fixed.push({ type: 'Z' });
      all.push(...fixed);
    });
  } finally { host.remove(); }
  const cs = tyFromCommands(all.map(k => k), 1, 0);
  if (!cs.length) throw new Error('El SVG no tiene formas con relleno.');
  return cs;
}
// Coloca contornos de SVG (y hacia abajo) en la letra: altura de mayúsculas, sobre la línea base, margen 50
function tyPlaceSVG(cs) {
  const T = TY.T, b = tyBBox(cs), h = (b.y1 - b.y0) || 1, s = T.cap / h;
  const out = tyMapCs(cs, (x, y) => [(x - b.x0) * s + 50, (b.y1 - y) * s]);
  return { c: out, ancho: tyR((b.x1 - b.x0) * s + 100) };
}

// ---------- fuente (opentype.js) ----------
function tyBuildFont(T, familia) {
  const O = window.opentype; if (!O) throw new Error('Falta opentype.js (app/opentype.min.js).');
  const toPath = cs => {
    const p = new O.Path();
    tyFixDir(cs).forEach(c => {
      p.moveTo(c[0].x, c[0].y);
      for (let j = 0; j < c.length; j++) { const a = c[j], b = c[(j + 1) % c.length];
        if (a.o || b.i) { const c1 = a.o || [a.x, a.y], c2 = b.i || [b.x, b.y]; p.curveTo(c1[0], c1[1], c2[0], c2[1], b.x, b.y); } else p.lineTo(b.x, b.y); }
      p.close();
    });
    return p;
  };
  const glyphs = [new O.Glyph({ name: '.notdef', advanceWidth: Math.round(T.upm / 2), path: new O.Path() }),
    new O.Glyph({ name: 'space', unicode: 32, advanceWidth: +T.espacio || 250, path: new O.Path() })];
  const nb = new O.Glyph({ name: 'uni00A0', unicode: 0xA0, advanceWidth: +T.espacio || 250, path: new O.Path() }); glyphs.push(nb);
  Object.values(T.glifos).sort((a, b) => a.u - b.u).forEach(g => {
    if (g.u === 32 || g.u === 0xA0 || (!g.c.length && !g.tocado)) return;
    glyphs.push(new O.Glyph({ name: 'uni' + g.u.toString(16).toUpperCase().padStart(4, '0'), unicode: g.u, advanceWidth: Math.max(0, tyR(g.ancho)), path: toPath(g.c) }));
  });
  return new O.Font({ familyName: familia || T.familia, styleName: tyStyleName(T), unitsPerEm: T.upm, ascender: T.asc, descender: -Math.abs(T.desc),
    weightClass: +T.peso || 400, designer: 'MakeCard', glyphs });
}

// ---------- servidor / carpeta ----------
async function tyCargarSimbolos() {
  SIMBOLOS_TY = {};
  if (!SERVER) return;
  try {
    const r = await (await pide('api/tipografias', { cache: 'no-store' })).json();
    TY.lista = r.lista || [];
    (r.simbolos || []).forEach(s => { SIMBOLOS_TY[s.nombre.toLowerCase()] = { familia: s.familia, ch: tyCh(s.u) }; });
  } catch (e) { TY.lista = []; }
}
async function tyAbrir(nombre) {
  if (TY.cache[nombre]) return TY.cache[nombre];
  const T = await (await pide('fuentes/propias/' + encodeURIComponent(nombre) + '.tipografia.json', { cache: 'no-store' })).json();
  T.juego = T.juego || [...TY_SET].map(c => c.codePointAt(0));
  return TY.cache[nombre] = T;
}
function tyBase64(buf) { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
async function tyGuardar() {
  const T = TY.T; if (!T) return;
  if (!T.familia.trim()) return tyAviso('Ponle un nombre a la familia.');
  let font, buf;
  try { font = tyBuildFont(T); buf = font.toArrayBuffer(); } catch (e) { return modal('No se pudo generar la fuente', `<p>${esc(e.message)}</p>`); }
  const nombre = tyArchivo(T);
  if (!SERVER) {
    download(new Blob([buf], { type: 'font/otf' }), nombre + '.otf');
    download(new Blob([JSON.stringify(T)], { type: 'application/json' }), nombre + '.tipografia.json');
    return tyAviso('Sin el servidor local se descargan los archivos: pon el .otf en fuentes/ y el .json en fuentes/propias/.');
  }
  tyAviso('Guardando…');
  const r = await (await pide('api/tipografia?nombre=' + encodeURIComponent(nombre) + (TY.nombre && TY.nombre !== nombre ? '&antes=' + encodeURIComponent(TY.nombre) : ''),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fuente: T, otf: tyBase64(buf), familia: T.familia, peso: +T.peso, estilo: T.estilo }) })).json();
  if (!r.ok) return modal('No se pudo guardar', `<p>${esc(r.error || '')}</p>`);
  if (TY.nombre && TY.nombre !== nombre) delete TY.cache[TY.nombre];
  TY.nombre = nombre; TY.cache[nombre] = T; TY.dirty = false;
  // instalar ya: sustituye su @font-face en FONT_CSS
  const url = 'data:font/otf;base64,' + tyBase64(buf);
  const pat = `font-family:'${T.familia}';`;
  const linea = `@font-face{font-family:'${T.familia}';src:url(${url}) format('opentype');font-weight:${T.peso};font-style:${T.estilo};}`;
  FONT_CSS = FONT_CSS.split('\n').filter(l => !(l.includes(pat) && l.includes(`font-weight:${T.peso};`) && l.includes(`font-style:${T.estilo};`))).join('\n') + '\n' + linea + '\n';
  $('#fontcss').textContent = FONT_CSS;
  FONTS[T.familia] = `'${T.familia}'`; FU_JUEGOS = {}; FU_ARCHIVOS = {}; // los juegos guardados no llevan esta versión
  await tyCargarSimbolos();
  try { await document.fonts.load(`${T.estilo} ${T.peso} 20px '${T.familia}'`); } catch (e) {}
  if (typeof G !== 'undefined') G.thumbCache.clear();
  refresh(); tyListaFuentes(); tyAviso(`Guardada e instalada: ${r.archivo} · ya la puedes elegir en las capas de texto (familia «${T.familia}»).`);
}

// ---------- interfaz ----------
function tyAviso(t) { const e = $('#tyEstado'); if (e) e.textContent = t; }
function tyHTML() {
  const pesos = [100, 200, 300, 400, 500, 600, 700, 800, 900].map(p => `<option value="${p}">${p}</option>`).join('');
  return `<div class="tybar"><b class="tytit">Aa Editor de tipografías</b>
    <select id="tyFont" title="Tus tipografías (fuentes/propias/)"></select>
    <button id="tyNueva" title="Empezar una tipografía nueva">＋ Nueva</button>
    <button id="tyAbrirF" title="Abre una fuente .otf/.ttf entera (de fuentes/ o de otro sitio) para editarla como tipografía tuya">📂 Abrir fuente</button>
    <button id="tyDup" title="Copia de esta tipografía con otro nombre o peso (p. ej. para hacer la negrita)">⧉ Duplicar</button>
    <button id="tyImpFont" title="Copia las letras de una fuente .ttf/.otf para usarlas como punto de partida (respeta su licencia)">⇪ Letras de otra fuente</button>
    <span id="tyEstado" class="suave"></span>
    <a class="tyext" href="https://www.glyphrstudio.com/" target="_blank" rel="noopener" title="Editor de fuentes más completo, gratis y en el navegador. Exporta .otf: ábrelo aquí con «Abrir fuente» o, en la versión descargable, cópialo en fuentes/">↗ Glyphr Studio</a>
    <button id="tyOtf" title="Descarga el .otf generado">⇩ .otf</button>
    <button id="tyGuardar" class="primario" title="Guarda la tipografía y genera el .otf en fuentes/ (queda instalada al momento)">💾 Guardar e instalar</button>
    <button id="tyCerrar">Cerrar</button></div>
  <div class="tybody">
    <div class="tyleft">
      <div class="typrops">
        <label>Familia <input id="tyFam" type="text" spellcheck="false"></label>
        <label>Peso <select id="tyPeso">${pesos}</select></label>
        <label>Estilo <select id="tyEst"><option value="normal">normal</option><option value="italic">cursiva</option></select></label>
        <label title="Altura de las mayúsculas">Mayúsc. <input id="tyCap" type="number"></label>
        <label title="Altura de las minúsculas sin astas (x)">Altura x <input id="tyXh" type="number"></label>
        <label title="Hasta dónde suben las astas (b, d, l…)">Ascend. <input id="tyAsc" type="number"></label>
        <label title="Hasta dónde bajan los rabos (g, p, q…)">Descend. <input id="tyDesc" type="number"></label>
        <label title="Ancho del espacio">Espacio <input id="tyEsp" type="number"></label>
        <div class="suave">Unidades: 1000 por cuerpo (em).</div>
      </div>
      <div class="row"><button id="tyAddCh" title="Añadir letras o signos a la lista">＋ Carácter</button><button id="tyAddSym" title="Un símbolo propio que se escribe en el texto como [nombre]">＋ Símbolo</button></div>
      <div id="tyGrid" class="tygrid"></div>
    </div>
    <div class="tycenter">
      <div class="tytools">
        <button data-tool="sel" title="Seleccionar y mover puntos · V">▸ Seleccionar</button><button data-tool="pen" title="Pluma: clic = punto de esquina, clic y arrastrar = punto curvo, clic en el primer punto = cerrar · P. Clic en un tramo = añadir punto">✒ Pluma</button>
        <span class="sep"></span>
        <button id="tySvg" title="Importar un SVG en esta letra (solo las formas con relleno)">⇪ SVG</button><button id="tyPegaSvg" title="Pegar el código de un SVG (o Ctrl+V)">📋 Pegar SVG</button>
        <button id="tyCalco" title="Imagen de fondo para calcar la letra">🖼 Calco</button>
        <span class="sep"></span>
        <button id="tyFlipH" title="Voltear en horizontal (la selección o toda la letra)">⇋</button><button id="tyFlipV" title="Voltear en vertical">⇅</button>
        <label title="Escalar la selección o toda la letra">Escala <input id="tyEsc" type="number" value="100" style="width:58px">%</label><button id="tyEscOk">Aplicar</button>
        <span class="sep"></span>
        <button id="tyUndo" title="Deshacer · Ctrl+Z">↶</button><button id="tyRedo" title="Rehacer · Ctrl+Y">↷</button>
        <button id="tyFit" title="Ver la letra entera">⤢</button>
      </div>
      <div id="tyStage"><canvas id="tyCanvas"></canvas></div>
      <div class="typrev"><input id="tyPrevTxt" type="text" spellcheck="false" value="El ñandú volvió · ¿Qué pasó en 1840? ¡Nadie lo sabe!"><input id="tyPrevSz" type="range" min="14" max="120" value="40" title="Tamaño de la prueba"><div id="tyPrev"></div></div>
    </div>
    <div class="tyright" id="tyRight"></div>
  </div>`;
}
function abrirTipografias() {
  let el = $('#tipos');
  if (!el) {
    el = document.createElement('div'); el.id = 'tipos'; el.innerHTML = tyHTML(); document.body.appendChild(el); tyBind();
  }
  el.style.display = 'flex';
  (async () => {
    await tyCargarSimbolos();
    if (!TY.T) { if (TY.lista.length) await tyElegir(TY.lista[0]); else tyEmpezar(tyNueva('MiFuente')); }
    tyListaFuentes(); tyResize();
  })();
}
function cerrarTipografias() { $('#tipos').style.display = 'none'; refresh(); }
function tyListaFuentes() {
  const s = $('#tyFont'); if (!s) return;
  const names = [...new Set([...TY.lista, ...Object.keys(TY.cache)])].sort();
  const cur = TY.nombre || '';
  s.innerHTML = (cur ? '' : `<option value="">(sin guardar) ${esc(TY.T?.familia || '')}</option>`) + names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  s.value = cur;
}
async function tyElegir(n) { try { const T = await tyAbrir(n); TY.nombre = n; tyEmpezar(T, true); } catch (e) { modal('No se pudo abrir', `<p>${esc(n)}: ${esc(e.message)}</p>`); } }
function tyEmpezar(T, guardada) {
  TY.T = T; if (!guardada) TY.nombre = '';
  TY.undo = []; TY.redo = []; TY.sel.clear(); TY.drawing = -1; TY.dirty = false;
  TY.key = tyKey(T.juego.find(u => T.glifos[tyKey(u)]?.c.length) || T.juego[0] || 65);
  tyProps(); tyGrid(); tyFit(); tyPanel(); tyPrevSoon(); tyListaFuentes();
}
function tyProps() {
  const T = TY.T;
  $('#tyFam').value = T.familia; $('#tyPeso').value = T.peso; $('#tyEst').value = T.estilo;
  $('#tyCap').value = T.cap; $('#tyXh').value = T.xh; $('#tyAsc').value = T.asc; $('#tyDesc').value = T.desc; $('#tyEsp').value = T.espacio;
}
function tyThumb(g, size = 40) {
  const T = TY.T, cv = document.createElement('canvas'); cv.width = cv.height = size * 2;
  if (!g || !g.c.length) return cv;
  const ctx = cv.getContext('2d'), s = size * 2 * 0.8 / (T.asc + T.desc), ox = (size * 2 - g.ancho * s) / 2, oy = size * 2 * 0.1 + T.asc * s;
  ctx.fillStyle = getComputedStyle(document.body).color || '#222';
  ctx.beginPath(); tyTrace(ctx, tyFixDir(g.c), (x, y) => [ox + x * s, oy - y * s]); ctx.fill('nonzero');
  return cv;
}
function tyGrid() {
  const T = TY.T, gr = $('#tyGrid'); gr.innerHTML = '';
  T.juego.forEach(u => {
    const k = tyKey(u), g = T.glifos[k], d = document.createElement('div');
    d.className = 'tycell' + (k === TY.key ? ' on' : '') + (g && g.c.length ? '' : ' vacia'); d.dataset.k = k;
    d.title = g?.nombre ? `[${g.nombre}] · U+${u.toString(16).toUpperCase()}` : `${tyCh(u)} · U+${u.toString(16).toUpperCase().padStart(4, '0')}`;
    d.appendChild(tyThumb(g)); d.insertAdjacentHTML('beforeend', `<small>${esc(g?.nombre ? '[' + g.nombre + ']' : tyCh(u))}</small>`);
    gr.appendChild(d);
  });
}
function tyGridCell(k) {
  const d = $(`#tyGrid .tycell[data-k="${k}"]`); if (!d) return;
  const g = TY.T.glifos[k]; d.classList.toggle('vacia', !(g && g.c.length)); d.replaceChild(tyThumb(g), d.querySelector('canvas'));
}
function tyIr(k) {
  TY.drawing = -1; TY.sel.clear(); TY.key = k;
  $$('#tyGrid .tycell').forEach(d => d.classList.toggle('on', d.dataset.k === k));
  tyFit(); tyPanel();
}
function tyPanel() {
  const T = TY.T, g = tyG(TY.key), u = parseInt(TY.key.slice(1), 16), R = $('#tyRight');
  const b = g && g.c.length ? tyBBox(g.c) : null, ancho = g ? g.ancho : Math.round(T.upm * 0.6);
  const lsb = b ? tyR(b.x0) : '', rsb = b ? tyR(ancho - b.x1) : '';
  const sel = [...TY.sel].filter(s => s.split(':').length === 2), one = sel.length === 1 && g ? (() => { const [c, p] = sel[0].split(':').map(Number); return g.c[c]?.[p]; })() : null;
  const ref = g?.ref;
  R.innerHTML = `<div class="tybig">${g?.nombre ? '[' + esc(g.nombre) + ']' : esc(tyCh(u))}</div>
    <div class="suave" style="text-align:center">U+${u.toString(16).toUpperCase().padStart(4, '0')}${g?.nombre ? ' · símbolo' : ''}</div>
    ${g?.nombre !== undefined && g?.nombre ? `<label>Nombre <input id="tySymName" type="text" value="${esc(g.nombre)}"></label>` : ''}
    <h4>Espaciado</h4>
    <label title="Avance: distancia hasta la letra siguiente (línea azul, también se arrastra)">Ancho <input id="tyAncho" type="number" value="${tyR(ancho)}"></label>
    <label title="Hueco a la izquierda del dibujo">Margen izq. <input id="tyLsb" type="number" value="${lsb}" ${b ? '' : 'disabled'}></label>
    <label title="Hueco a la derecha del dibujo">Margen dcho. <input id="tyRsb" type="number" value="${rsb}" ${b ? '' : 'disabled'}></label>
    <button id="tyCentrar" ${b ? '' : 'disabled'} title="Mismo margen a los dos lados">⇔ Centrar</button>
    ${one ? `<h4>Punto</h4><label>X <input id="tyPx" type="number" value="${one.x}"></label><label>Y <input id="tyPy" type="number" value="${one.y}"></label>
      <label class="chk"><input id="tyPs" type="checkbox" ${one.s ? 'checked' : ''}> Liso (asas alineadas)</label><button id="tyPcorner">Quitar asas</button>` : ''}
    ${ref ? `<h4>Calco</h4><label>X <input id="tyRx" type="number" value="${tyR(ref.x)}"></label><label>Y <input id="tyRy" type="number" value="${tyR(ref.y)}"></label>
      <label>Altura <input id="tyRh" type="number" value="${tyR(ref.h)}"></label><label>Opacidad <input id="tyRo" type="range" min="0.05" max="1" step="0.05" value="${ref.op}"></label>
      <button id="tyRall" title="Usar esta imagen de calco en todas las letras vacías">A todas las vacías</button> <button id="tyRdel" class="danger">Quitar calco</button>` : ''}
    <h4>Letra</h4>
    <div class="row"><button id="tyCopy" title="Ctrl+C">Copiar</button><button id="tyPaste" title="Ctrl+V" ${TY.clip ? '' : 'disabled'}>Pegar</button><button id="tyClear" class="danger">Vaciar</button></div>
    ${!TY_SET.includes(tyCh(u)) ? '<button id="tyQuitar" class="danger" title="Quita este carácter de la lista y su dibujo">Quitar de la lista</button>' : ''}
    <div class="tyhelp suave"><b>Ratón</b>: rueda = zoom · botón derecho o espacio = mover la vista · arrastrar en vacío = seleccionar varios · doble clic en un punto = esquina/curvo.<br>
    <b>Teclas</b>: V seleccionar · P pluma · flechas = mover 1 (Mayús 10) · Supr = borrar puntos · Ctrl+A todo · Esc termina el trazo.<br>
    Un hueco (la «o», la «a») se hace con otro contorno dentro: se vacía solo.</div>`;
  const num = id => +$(id).value;
  const on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); };
  on('#tyAncho', 'change', () => { tyPush(); tyG(TY.key, true).ancho = num('#tyAncho'); tyChanged(); });
  on('#tyLsb', 'change', () => { const g = tyG(TY.key), b = tyBBox(g.c), d = num('#tyLsb') - b.x0; tyPush(); g.c = tyMapCs(g.c, (x, y) => [x + d, y]); g.ancho = tyR(g.ancho + d); tyChanged(); });
  on('#tyRsb', 'change', () => { const g = tyG(TY.key), b = tyBBox(g.c); tyPush(); g.ancho = tyR(b.x1 + num('#tyRsb')); tyChanged(); });
  on('#tyCentrar', 'click', () => { const g = tyG(TY.key), b = tyBBox(g.c), m = (g.ancho - (b.x1 - b.x0)) / 2, d = m - b.x0; tyPush(); g.c = tyMapCs(g.c, (x, y) => [x + d, y]); tyChanged(); });
  on('#tySymName', 'change', () => { const v = $('#tySymName').value.toLowerCase().replace(/[^\w\-]/g, ''); if (v) { tyPush(); g.nombre = v; tyChanged(); tyGrid(); } });
  const pt = () => { const [c, p] = sel[0].split(':').map(Number); return g.c[c][p]; };
  on('#tyPx', 'change', () => { tyPush(); const p = pt(), d = num('#tyPx') - p.x; tyMovePt(p, d, 0); tyChanged(); });
  on('#tyPy', 'change', () => { tyPush(); const p = pt(), d = num('#tyPy') - p.y; tyMovePt(p, 0, d); tyChanged(); });
  on('#tyPs', 'change', () => { tyPush(); tyToggleSmooth(pt(), $('#tyPs').checked); tyChanged(); });
  on('#tyPcorner', 'click', () => { tyPush(); const p = pt(); p.i = p.o = null; p.s = false; tyChanged(); });
  const rf = () => { tyPush(); Object.assign(g.ref, { x: num('#tyRx'), y: num('#tyRy'), h: Math.max(10, num('#tyRh')), op: num('#tyRo') }); TY.dirty = true; tyDraw(); };
  ['#tyRx', '#tyRy', '#tyRh'].forEach(id => on(id, 'change', rf)); on('#tyRo', 'input', () => { g.ref.op = num('#tyRo'); tyDraw(); });
  on('#tyRdel', 'click', () => { tyPush(); delete g.ref; tyChanged(); });
  on('#tyRall', 'click', () => { let n = 0; T.juego.forEach(u2 => { const k = tyKey(u2), g2 = T.glifos[k]; if (k !== TY.key && !(g2 && g2.c.length)) { tyG(k, true).ref = { ...g.ref }; n++; } }); TY.dirty = true; tyAviso(`Calco puesto en ${n} letras vacías.`); });
  on('#tyCopy', 'click', tyCopy); on('#tyPaste', 'click', tyPaste);
  on('#tyClear', 'click', () => { const g = tyG(TY.key); if (!g) return; tyPush(); g.c = []; TY.sel.clear(); tyChanged(); });
  on('#tyQuitar', 'click', () => { tyPush(); T.juego = T.juego.filter(x => x !== u); delete T.glifos[TY.key]; TY.dirty = true; tyGrid(); tyIr(tyKey(T.juego[0])); tyPrevSoon(); });
}
function tyCopy() { const g = tyG(TY.key); if (g) { TY.clip = clone({ c: g.c, ancho: g.ancho }); tyAviso('Letra copiada.'); tyPanel(); } }
function tyPaste() { if (!TY.clip) return; tyPush(); const g = tyG(TY.key, true); const add = clone(TY.clip.c); const n = g.c.length; g.c.push(...add); if (!n) g.ancho = TY.clip.ancho; TY.sel = new Set(add.flatMap((c, i) => c.map((_, j) => `${n + i}:${j}`))); tyChanged(); }
function tyMovePt(p, dx, dy) { p.x = tyR(p.x + dx); p.y = tyR(p.y + dy); if (p.i) p.i = [tyR(p.i[0] + dx), tyR(p.i[1] + dy)]; if (p.o) p.o = [tyR(p.o[0] + dx), tyR(p.o[1] + dy)]; }
function tyToggleSmooth(p, smooth, ct, idx) {
  p.s = smooth;
  if (!smooth) return;
  if (p.i && p.o) { // alinear la de salida con la de entrada
    const ax = p.x - p.i[0], ay = p.y - p.i[1], la = Math.hypot(ax, ay) || 1, lb = Math.hypot(p.o[0] - p.x, p.o[1] - p.y);
    p.o = [tyR(p.x + ax / la * lb), tyR(p.y + ay / la * lb)]; return;
  }
  if (!ct) { const g = tyG(TY.key); ct = g.c.find(c => c.includes(p)); idx = ct.indexOf(p); }
  const a = ct[(idx - 1 + ct.length) % ct.length], b = ct[(idx + 1) % ct.length];
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
  const la = Math.hypot(p.x - a.x, p.y - a.y) / 3, lb = Math.hypot(b.x - p.x, b.y - p.y) / 3;
  p.i = [tyR(p.x - dx / l * la), tyR(p.y - dy / l * la)]; p.o = [tyR(p.x + dx / l * lb), tyR(p.y + dy / l * lb)];
}
function tyPush() { const g = TY.T.glifos[TY.key]; TY.undo.push({ k: TY.key, g: g ? clone(g) : null }); if (TY.undo.length > 200) TY.undo.shift(); TY.redo = []; }
function tyUndoRedo(from, to) {
  const s = from.pop(); if (!s) return;
  const cur = TY.T.glifos[s.k]; to.push({ k: s.k, g: cur ? clone(cur) : null });
  if (s.g) TY.T.glifos[s.k] = s.g; else delete TY.T.glifos[s.k];
  TY.sel.clear(); TY.drawing = -1;
  if (s.k !== TY.key) tyIr(s.k);
  tyChanged();
}
function tyChanged() { TY.dirty = true; tyDraw(); tyPanel(); tyGridCell(TY.key); tyPrevSoon(); tyAviso('Cambios sin guardar'); }
function tyPrevSoon() { clearTimeout(TY.prevTimer); TY.prevTimer = setTimeout(tyPreview, 350); }
async function tyPreview() {
  const T = TY.T, box = $('#tyPrev'); if (!T || !box) return;
  box.style.fontSize = $('#tyPrevSz').value + 'px';
  try {
    const buf = tyBuildFont(T, 'TyPrev' + (++TY.prevN)).toArrayBuffer();
    const ff = new FontFace('TyPrev' + TY.prevN, buf); await ff.load(); document.fonts.add(ff);
    if (TY.prevFace) document.fonts.delete(TY.prevFace); TY.prevFace = ff;
    // la familia «Adobe Blank» no existe: las letras sin dibujar se ven como cuadros grises gracias a la fuente de respaldo
    box.style.fontFamily = `'TyPrev${TY.prevN}', monospace`;
    const txt = $('#tyPrevTxt').value;
    box.innerHTML = [...txt].map(ch => { const u = ch.codePointAt(0), g = T.glifos[tyKey(u)]; return (u === 32 || (g && g.c.length)) ? esc(ch) : `<span class="falta" title="Sin dibujar">${esc(ch)}</span>`; }).join('');
  } catch (e) { box.textContent = '⚠ ' + e.message; }
}

// ---------- lienzo ----------
const tyS = (x, y) => [TY.ox + x * TY.z, TY.oy - y * TY.z];
const tyU = (sx, sy) => [(sx - TY.ox) / TY.z, (TY.oy - sy) / TY.z];
function tyResize() {
  const st = $('#tyStage'), cv = $('#tyCanvas'); if (!st || !st.clientWidth) return;
  const dpr = window.devicePixelRatio || 1; cv.width = st.clientWidth * dpr; cv.height = st.clientHeight * dpr;
  cv.style.width = st.clientWidth + 'px'; cv.style.height = st.clientHeight + 'px';
  if (!TY.fitted) tyFit(); else tyDraw();
}
function tyFit() {
  const st = $('#tyStage'); if (!st || !TY.T) return;
  const T = TY.T, g = tyG(TY.key), W = st.clientWidth, H = st.clientHeight; if (!W) return;
  const a = g ? g.ancho : T.upm * 0.6;
  TY.z = Math.min(H * 0.78 / (T.asc + T.desc), W * 0.8 / Math.max(a, 300));
  TY.ox = W / 2 - a * TY.z / 2; TY.oy = H * 0.11 + T.asc * TY.z; TY.fitted = true; tyDraw();
}
function tyRefImg(ref) {
  if (!ref) return null; let im = TY.imgs[ref.src];
  if (!im) { im = TY.imgs[ref.src] = new Image(); im.onload = () => tyDraw(); im.src = ref.src; }
  return im.complete && im.naturalWidth ? im : null;
}
function tyDraw() {
  const cv = $('#tyCanvas'); if (!cv || !TY.T) return;
  const ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, W = cv.width / dpr, H = cv.height / dpr, T = TY.T, g = tyG(TY.key);
  const css = getComputedStyle($('#tipos')), C = n => css.getPropertyValue(n).trim();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = C('--vista') || '#f6f6f4'; ctx.fillRect(0, 0, W, H);
  const ancho = g ? g.ancho : T.upm * 0.6;
  // calco
  const im = tyRefImg(g?.ref);
  if (im) { const r = g.ref, w = r.h * im.naturalWidth / im.naturalHeight, [sx, sy] = tyS(r.x, r.y + r.h); ctx.globalAlpha = r.op; ctx.drawImage(im, sx, sy, w * TY.z, r.h * TY.z); ctx.globalAlpha = 1; }
  // métricas
  ctx.font = '11px system-ui, sans-serif'; ctx.lineWidth = 1;
  const hl = (y, lbl, col, dash) => { const sy = Math.round(tyS(0, y)[1]) + 0.5; ctx.strokeStyle = col; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = col; ctx.fillText(TR(lbl), 6, sy - 3); };
  hl(T.asc, 'ascendente ' + T.asc, '#9aa3ad', [4, 4]); hl(T.cap, 'mayúsculas ' + T.cap, '#c07a2a', [6, 3]); hl(T.xh, 'altura x ' + T.xh, '#2a8c5a', [6, 3]);
  hl(0, 'línea base', '#c0392b'); hl(-T.desc, 'descendente ' + (-T.desc), '#9aa3ad', [4, 4]);
  const vl = (x, col, w) => { const sx = Math.round(tyS(x, 0)[0]) + 0.5; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke(); ctx.lineWidth = 1; };
  vl(0, '#9aa3ad', 1); vl(ancho, TY.hover === 'ancho' || TY.drag?.type === 'ancho' ? '#1f6fd1' : '#5b8fd6', TY.hover === 'ancho' ? 2.5 : 1.5);
  ctx.fillStyle = '#5b8fd6'; ctx.fillText(TR('ancho ' + tyR(ancho)), tyS(ancho, 0)[0] + 4, H - 8);
  if (!g) { ctx.fillStyle = C('--suave'); ctx.font = '14px system-ui'; ctx.fillText(TR('Letra vacía: usa la pluma (P), importa un SVG o pega uno con Ctrl+V.'), 14, 24); return; }
  // relleno + contorno
  const closed = g.c.filter((_, k) => k !== TY.drawing);
  ctx.beginPath(); tyTrace(ctx, tyFixDir(closed), tyS); ctx.fillStyle = im ? 'rgba(30,35,45,.55)' : (C('--texto') || '#222'); ctx.globalAlpha = im ? 1 : 0.85; ctx.fill('nonzero'); ctx.globalAlpha = 1;
  ctx.beginPath(); tyTrace(ctx, g.c, tyS, TY.drawing); ctx.strokeStyle = '#1f6fd1'; ctx.lineWidth = 1.2; ctx.stroke();
  // puntos y asas
  const selP = TY.sel;
  g.c.forEach((c, ci) => c.forEach((p, pi) => {
    const id = `${ci}:${pi}`, on = selP.has(id), show = on || (ci === TY.drawing && pi === c.length - 1) || selP.has(`${ci}:${(pi + 1) % c.length}`) || selP.has(`${ci}:${(pi - 1 + c.length) % c.length}`);
    const [sx, sy] = tyS(p.x, p.y);
    if (show) ['i', 'o'].forEach(h => { if (!p[h]) return; const [hx, hy] = tyS(...p[h]); ctx.strokeStyle = '#8a94a0'; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.fillStyle = selP.has(id + ':' + h) ? '#1f6fd1' : '#fff'; ctx.strokeStyle = '#1f6fd1'; ctx.beginPath(); ctx.arc(hx, hy, 3.5, 0, 7); ctx.fill(); ctx.stroke(); });
    ctx.fillStyle = on ? '#1f6fd1' : '#fff'; ctx.strokeStyle = pi === 0 ? '#c0392b' : '#1f6fd1'; ctx.lineWidth = pi === 0 ? 2 : 1.2;
    ctx.beginPath(); if (p.s) ctx.arc(sx, sy, 4.5, 0, 7); else ctx.rect(sx - 4, sy - 4, 8, 8); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
  }));
  if (TY.drag?.type === 'box') { const d = TY.drag; ctx.strokeStyle = '#1f6fd1'; ctx.setLineDash([4, 3]); ctx.strokeRect(Math.min(d.x0, d.x1) + 0.5, Math.min(d.y0, d.y1) + 0.5, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0)); ctx.setLineDash([]); }
  if (TY.drawing >= 0 && TY.mouse && TY.tool === 'pen' && !TY.drag) { const c = g.c[TY.drawing]; if (c && c.length) { const l = c[c.length - 1], [sx, sy] = tyS(l.x, l.y); ctx.strokeStyle = '#1f6fd180'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(...TY.mouse); ctx.stroke(); ctx.setLineDash([]); } }
}
function tyHit(sx, sy) {
  const g = tyG(TY.key); if (!g) return null;
  const R = 7;
  for (const s of TY.sel) { if (s.split(':').length !== 2) continue; const [ci, pi] = s.split(':').map(Number); const ct = g.c[ci];
    for (const [cj, pj] of [[ci, pi], [ci, (pi + 1) % ct.length], [ci, (pi - 1 + ct.length) % ct.length]]) { const p = g.c[cj][pj];
      for (const h of ['i', 'o']) if (p[h]) { const [hx, hy] = tyS(...p[h]); if (Math.hypot(hx - sx, hy - sy) < R) return { type: 'handle', ci: cj, pi: pj, h }; } } }
  if (TY.drawing >= 0) { const c = g.c[TY.drawing], p = c[c.length - 1]; for (const h of ['i', 'o']) if (p && p[h]) { const [hx, hy] = tyS(...p[h]); if (Math.hypot(hx - sx, hy - sy) < R) return { type: 'handle', ci: TY.drawing, pi: c.length - 1, h }; } }
  for (let ci = g.c.length - 1; ci >= 0; ci--) for (let pi = 0; pi < g.c[ci].length; pi++) { const p = g.c[ci][pi], [px, py] = tyS(p.x, p.y); if (Math.hypot(px - sx, py - sy) < R) return { type: 'pt', ci, pi }; }
  // tramo
  let best = null;
  g.c.forEach((c, ci) => { const n = ci === TY.drawing ? c.length - 1 : c.length; for (let k = 0; k < n; k++) { const s = tySeg(c[k], c[(k + 1) % c.length]);
    for (let j = 1; j < 40; j++) { const t = j / 40, [x, y] = tyBez(s, t), [px, py] = tyS(x, y), d = Math.hypot(px - sx, py - sy); if (d < 6 && (!best || d < best.d)) best = { type: 'seg', ci, k, t, d }; } } });
  if (best) return best;
  const ctx = $('#tyCanvas').getContext('2d'), dpr = window.devicePixelRatio || 1;
  for (let ci = g.c.length - 1; ci >= 0; ci--) { if (ci === TY.drawing) continue; ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.beginPath(); tyTrace(ctx, [g.c[ci]], tyS); const ins = ctx.isPointInPath(sx * dpr, sy * dpr, 'nonzero'); ctx.restore(); if (ins) return { type: 'shape', ci }; }
  const ax = tyS(g.ancho, 0)[0]; if (Math.abs(ax - sx) < 5) return { type: 'ancho' };
  return null;
}
function tySplit(ci, k, t) {  // parte el tramo k del contorno ci en t (de Casteljau)
  const g = tyG(TY.key), c = g.c[ci], a = c[k], b = c[(k + 1) % c.length];
  if (!a.o && !b.i) { const p = { x: tyR(a.x + (b.x - a.x) * t), y: tyR(a.y + (b.y - a.y) * t), i: null, o: null, s: false }; c.splice(k + 1, 0, p); return k + 1; }
  const s = tySeg(a, b), L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const p0 = [s[0], s[1]], p1 = [s[2], s[3]], p2 = [s[4], s[5]], p3 = [s[6], s[7]];
  const q0 = L(p0, p1), q1 = L(p1, p2), q2 = L(p2, p3), r0 = L(q0, q1), r1 = L(q1, q2), m = L(r0, r1);
  a.o = q0.map(tyR); b.i = q2.map(tyR);
  const p = { x: tyR(m[0]), y: tyR(m[1]), i: r0.map(tyR), o: r1.map(tyR), s: true };
  c.splice(k + 1, 0, p); return k + 1;
}
function tyBind() {
  const cv = $('#tyCanvas'), st = $('#tyStage');
  new ResizeObserver(() => tyResize()).observe(st);
  $('#tyCerrar').onclick = cerrarTipografias;
  $('#tyGuardar').onclick = tyGuardar;
  $('#tyOtf').onclick = () => { try { const b = tyBuildFont(TY.T).toArrayBuffer(); download(new Blob([b], { type: 'font/otf' }), tyArchivo(TY.T) + '.otf'); } catch (e) { modal('No se pudo generar', `<p>${esc(e.message)}</p>`); } };
  $('#tyFont').onchange = e => { if (e.target.value) tyElegir(e.target.value); };
  $('#tyNueva').onclick = () => {
    const m = modal('Nueva tipografía', `<p>Nombre de la familia (el que aparecerá en «Fuente» de las capas de texto):</p><input id="tyNewName" type="text" style="width:100%" value="MiFuente"><div class="row" style="margin-top:8px"><button class="primary" data-go>Crear</button></div>`);
    m.querySelector('[data-go]').onclick = () => { const n = $('#tyNewName').value.trim() || 'MiFuente'; $('#modal').style.display = 'none'; tyEmpezar(tyNueva(n)); tyAviso('Tipografía nueva: aún no está guardada.'); };
  };
  $('#tyDup').onclick = () => {
    const m = modal('Duplicar tipografía', `<p>La copia empieza con las mismas letras. Cambia la familia, el peso o el estilo (p. ej. peso 700 para hacer la negrita de la misma familia).</p>
      <div class="row"><label>Familia <input id="tyDupFam" type="text" value="${esc(TY.T.familia)}"></label><label>Peso <input id="tyDupPeso" type="number" value="${TY.T.peso >= 700 ? 400 : 700}"></label>
      <label>Estilo <select id="tyDupEst"><option value="normal">normal</option><option value="italic">cursiva</option></select></label></div><div class="row" style="margin-top:8px"><button class="primary" data-go>Duplicar</button></div>`);
    $('#tyDupEst').value = TY.T.estilo;
    m.querySelector('[data-go]').onclick = () => { const T = clone(TY.T); T.familia = $('#tyDupFam').value.trim() || T.familia; T.peso = +$('#tyDupPeso').value || 400; T.estilo = $('#tyDupEst').value; $('#modal').style.display = 'none'; tyEmpezar(T); tyAviso('Copia creada: aún no está guardada.'); };
  };
  // abrir una fuente entera (.otf/.ttf) para editarla
  $('#tyAbrirF').onclick = async () => {
    let R = { fuentes: [] };
    if (SERVER) try { R = await (await pide('api/recursos', { cache: 'no-store' })).json(); } catch (e) {}
    const fs = (R.fuentes || []).filter(f => /\.(otf|ttf|woff)$/i.test(f.archivo));
    const m = modal('Abrir una fuente para editarla', `<p>Elige una fuente de tu carpeta <b>fuentes/</b> o de otro sitio. Se abre entera (todas sus letras y medidas) como una tipografía tuya nueva; la original no se toca.</p>
      ${fs.length ? `<ul class="plist">${fs.map((f, i) => `<li data-i="${i}">${esc(f.familia)} <span class="suave">· ${esc(f.archivo)} · ${f.peso || 400}${f.estilo === 'italic' ? ' cursiva' : ''}</span></li>`).join('')}</ul>` : '<p class="suave">No hay fuentes en fuentes/.</p>'}
      <div class="row"><button data-file>Desde otro archivo…</button></div>
      <p class="suave">Respeta su licencia: las OFL (Crimson Pro, Teutonic…) se pueden modificar. Las comerciales, no.</p>`);
    m.querySelectorAll('li[data-i]').forEach(li => li.onclick = async () => { const f = fs[+li.dataset.i]; try { tyAbrirBuffer(await (await pide(f.url)).arrayBuffer(), f.archivo); } catch (e) { modal('No se pudo leer la fuente', `<p>${esc(e.message)}</p>`); } });
    m.querySelector('[data-file]').onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.ttf,.otf,.woff'; inp.onchange = async () => { const f = inp.files[0]; if (f) tyAbrirBuffer(await f.arrayBuffer(), f.name); }; inp.click(); };
  };
  $('#tyImpFont').onclick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.ttf,.otf,.woff';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      let F; try { F = opentype.parse(await f.arrayBuffer()); } catch (e) { return modal('No se pudo leer la fuente', `<p>${esc(e.message)}</p>`); }
      const m = modal('Letras de otra fuente', `<p>Se copian las letras de <b>${esc(f.name)}</b> como punto de partida. Asegúrate de que su licencia lo permite (las OFL, como Crimson Pro, sí; las comerciales, no).</p>
        <label class="chk"><input id="tyImpMet" type="checkbox" checked> Copiar también sus medidas (mayúsculas, altura x, ascendente…)</label>
        <div class="row" style="margin-top:8px"><button data-go="vacias" class="primary">Solo las letras vacías</button><button data-go="todas">Todas (sustituye las dibujadas)</button></div>`);
      m.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
        const T = TY.T, s = T.upm / F.unitsPerEm, todas = b.dataset.go === 'todas'; let n = 0;
        if ($('#tyImpMet').checked) { const os2 = F.tables.os2 || {}; T.asc = tyR(F.ascender * s); T.desc = tyR(Math.abs(F.descender) * s); if (os2.sCapHeight) T.cap = tyR(os2.sCapHeight * s); if (os2.sxHeight) T.xh = tyR(os2.sxHeight * s);
          const sp = F.charToGlyph(' '); if (sp) T.espacio = tyR(sp.advanceWidth * s); }
        TY.undo = []; TY.redo = [];
        T.juego.forEach(u => { const k = tyKey(u), g = T.glifos[k]; if (!todas && g && g.c.length) return; if (g?.nombre) return;
          const fg = F.charToGlyph(tyCh(u)); if (!fg || !fg.index) return;
          const cs = tyFromCommands(fg.path.commands, s); const ng = tyG(k, true); ng.c = cs; ng.ancho = tyR(fg.advanceWidth * s); n++; });
        $('#modal').style.display = 'none'; tyProps(); tyGrid(); tyFit(); tyPanel(); tyPrevSoon(); TY.dirty = true; tyAviso(`${n} letras copiadas de ${f.name}. Sin guardar.`);
      });
    };
    inp.click();
  };
  const prop = (id, k, numv) => $(id).addEventListener('change', e => { TY.T[k] = numv ? +e.target.value : e.target.value; TY.dirty = true; tyDraw(); tyPrevSoon(); tyGrid(); tyListaFuentes(); tyAviso('Cambios sin guardar'); });
  prop('#tyFam', 'familia'); prop('#tyPeso', 'peso', 1); prop('#tyEst', 'estilo'); prop('#tyCap', 'cap', 1); prop('#tyXh', 'xh', 1); prop('#tyAsc', 'asc', 1); prop('#tyDesc', 'desc', 1); prop('#tyEsp', 'espacio', 1);
  $('#tyGrid').onclick = e => { const d = e.target.closest('.tycell'); if (d) tyIr(d.dataset.k); };
  $('#tyAddCh').onclick = () => {
    const m = modal('Añadir caracteres', `<p>Escribe las letras o signos que quieras añadir a la lista (p. ej. <code>ŀ€$</code>):</p><input id="tyChs" type="text" style="width:100%"><div class="row" style="margin-top:8px"><button class="primary" data-go>Añadir</button></div>`);
    m.querySelector('[data-go]').onclick = () => { const T = TY.T; let last = null; [...$('#tyChs').value].forEach(ch => { const u = ch.codePointAt(0); if (u > 32 && !T.juego.includes(u)) { T.juego.push(u); last = u; } }); $('#modal').style.display = 'none'; tyGrid(); if (last) tyIr(tyKey(last)); };
  };
  $('#tyAddSym').onclick = () => {
    const m = modal('Nuevo símbolo', `<p>Nombre corto, sin espacios. En el texto de las cartas se escribirá entre corchetes, como los iconos: <code>[nombre]</code>.</p><input id="tySymN" type="text" style="width:100%" placeholder="p. ej. sello"><div class="row" style="margin-top:8px"><button class="primary" data-go>Crear</button></div>`);
    m.querySelector('[data-go]').onclick = () => {
      const n = $('#tySymN').value.toLowerCase().replace(/[^\w\-]/g, ''); if (!n) return;
      if (GLYPHS[n]) { $('#tySymN').value = ''; $('#tySymN').placeholder = `«${n}» ya es un icono del programa: elige otro`; return; }
      const T = TY.T; let u = 0xE000; while (T.juego.includes(u)) u++;
      T.juego.push(u); const g = tyG(tyKey(u), true); g.nombre = n; g.ancho = T.cap + 100; $('#modal').style.display = 'none'; TY.dirty = true; tyGrid(); tyIr(tyKey(u));
    };
  };
  $$('#tipos [data-tool]').forEach(b => b.onclick = () => tyTool(b.dataset.tool));
  tyTool('sel');
  const importSVG = text => { try { const cs = tySVGContours(text), r = tyPlaceSVG(cs); tyPush(); const g = tyG(TY.key, true); g.c = r.c; g.ancho = r.ancho; TY.sel.clear(); tyChanged(); tyFit(); tyAviso(`SVG importado (${r.c.length} contornos).`); } catch (e) { modal('No se pudo importar', `<p>${esc(e.message)}</p>`); } };
  TY.importSVG = importSVG;
  $('#tySvg').onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.svg'; inp.onchange = async () => { if (inp.files[0]) importSVG(await inp.files[0].text()); }; inp.click(); };
  $('#tyPegaSvg').onclick = () => { const m = modal('Pegar SVG', `<p>Pega el código del SVG (o solo el trazado <code>M…Z</code>). Se ajusta a la altura de las mayúsculas.</p><textarea id="tySvgTxt" rows="8"></textarea><div class="row" style="margin-top:8px"><button class="primary" data-go>Importar</button></div>`); m.querySelector('[data-go]').onclick = () => { const t = $('#tySvgTxt').value; $('#modal').style.display = 'none'; importSVG(t); }; };
  $('#tyCalco').onclick = () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => { const f = inp.files[0]; if (!f) return; const src = await readURL(f), im = new Image(); await new Promise(ok => { im.onload = ok; im.src = src; });
      const s = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = im.naturalWidth * s; c.height = im.naturalHeight * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const T = TY.T; tyPush(); const g = tyG(TY.key, true); g.ref = { src: c.toDataURL('image/png'), x: 0, y: -T.desc, h: T.asc + T.desc, op: 0.35 }; tyChanged(); };
    inp.click();
  };
  const xform = fn => { const g = tyG(TY.key); if (!g || !g.c.length) return; tyPush();
    const pts = TY.sel.size ? [...TY.sel].filter(s => s.split(':').length === 2).map(s => { const [c, p] = s.split(':').map(Number); return g.c[c][p]; }) : g.c.flat();
    const b = tyBBox(TY.sel.size ? [pts] : g.c) || { x0: 0, x1: 0, y0: 0, y1: 0 }; const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const flipSet = new Set(pts);
    g.c = g.c.map(c => { const nc = c.map(p => { if (!flipSet.has(p)) return p; const m = (x, y) => fn(x, y, cx, cy).map(tyR); const [x, y] = m(p.x, p.y); return { ...p, x, y, i: p.i && m(...p.i), o: p.o && m(...p.o) }; });
      return nc; });
    // si se voltea un contorno entero hay que conservar el sentido: tyFixDir lo arregla al dibujar y exportar
    const keep = new Set(TY.sel); TY.sel = keep; tyChanged(); };
  $('#tyFlipH').onclick = () => xform((x, y, cx) => [2 * cx - x, y]);
  $('#tyFlipV').onclick = () => xform((x, y, cx, cy) => [x, 2 * cy - y]);
  $('#tyEscOk').onclick = () => { const k = (+$('#tyEsc').value || 100) / 100; xform((x, y, cx, cy) => [cx + (x - cx) * k, cy + (y - cy) * k]); };
  $('#tyUndo').onclick = () => tyUndoRedo(TY.undo, TY.redo); $('#tyRedo').onclick = () => tyUndoRedo(TY.redo, TY.undo);
  $('#tyFit').onclick = tyFit;
  $('#tyPrevTxt').oninput = tyPrevSoon; $('#tyPrevSz').oninput = () => { $('#tyPrev').style.fontSize = $('#tyPrevSz').value + 'px'; };
  $('#tyPrev').onclick = e => { const s = e.target.closest('.falta'); if (s) { const u = s.textContent.codePointAt(0); if (!TY.T.juego.includes(u)) { TY.T.juego.push(u); tyGrid(); } tyIr(tyKey(u)); } };
  // ratón
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { e.preventDefault(); const [sx, sy] = pos(e), [ux, uy] = tyU(sx, sy); TY.z = Math.max(0.05, Math.min(20, TY.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); TY.ox = sx - ux * TY.z; TY.oy = sy + uy * TY.z; tyDraw(); }, { passive: false });
  cv.addEventListener('dblclick', e => { const h = tyHit(...pos(e)); if (h?.type === 'pt' && TY.tool === 'sel') { const g = tyG(TY.key), p = g.c[h.ci][h.pi]; tyPush(); if (p.i || p.o) { p.i = p.o = null; p.s = false; } else tyToggleSmooth(p, true, g.c[h.ci], h.pi); tyChanged(); } });
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); const [sx, sy] = pos(e); const [ux, uy] = tyU(sx, sy).map(tyR);
    if (e.button === 2 || e.button === 1 || TY.space) { TY.drag = { type: 'pan', sx, sy, ox: TY.ox, oy: TY.oy }; return; }
    const g = tyG(TY.key), h = tyHit(sx, sy);
    if (TY.tool === 'pen') {
      if (TY.drawing >= 0) {
        const c = g.c[TY.drawing];
        if (h?.type === 'pt' && h.ci === TY.drawing && h.pi === 0 && c.length > 1) { tyPush(); TY.drag = { type: 'closepen', ci: TY.drawing }; TY.drawing = -1; tyChanged(); return; }
        tyPush(); const p = { x: ux, y: uy, i: null, o: null, s: false }; c.push(p); TY.sel = new Set([`${TY.drawing}:${c.length - 1}`]); TY.drag = { type: 'penhandle', p, ci: TY.drawing }; tyChanged(); return;
      }
      if (h?.type === 'seg') { tyPush(); const pi = tySplit(h.ci, h.k, h.t); TY.sel = new Set([`${h.ci}:${pi}`]); tyChanged(); return; }
      if (h?.type === 'pt') { TY.sel = new Set([`${h.ci}:${h.pi}`]); TY.drag = { type: 'move', last: [ux, uy], pushed: false }; tyDraw(); tyPanel(); return; }
      tyPush(); const gg = tyG(TY.key, true), p = { x: ux, y: uy, i: null, o: null, s: false }; gg.c.push([p]); TY.drawing = gg.c.length - 1; TY.sel = new Set([`${TY.drawing}:0`]); TY.drag = { type: 'penhandle', p, ci: TY.drawing }; tyChanged(); return;
    }
    // seleccionar
    if (h?.type === 'handle') { TY.drag = { type: 'handle', ...h, pushed: false }; return; }
    if (h?.type === 'pt') { const id = `${h.ci}:${h.pi}`; if (e.shiftKey) { TY.sel.has(id) ? TY.sel.delete(id) : TY.sel.add(id); } else if (!TY.sel.has(id)) TY.sel = new Set([id]); TY.drag = { type: 'move', last: [ux, uy], pushed: false }; tyDraw(); tyPanel(); return; }
    if (h?.type === 'seg' || h?.type === 'shape') { const ids = g.c[h.ci].map((_, j) => `${h.ci}:${j}`); if (e.shiftKey) ids.forEach(i => TY.sel.add(i)); else if (!ids.every(i => TY.sel.has(i))) TY.sel = new Set(ids); TY.drag = { type: 'move', last: [ux, uy], pushed: false }; tyDraw(); tyPanel(); return; }
    if (h?.type === 'ancho') { tyPush(); TY.drag = { type: 'ancho' }; return; }
    if (!e.shiftKey) TY.sel.clear(); TY.drag = { type: 'box', x0: sx, y0: sy, x1: sx, y1: sy, base: new Set(TY.sel) }; tyDraw(); tyPanel();
  });
  cv.addEventListener('pointermove', e => {
    const [sx, sy] = pos(e), [ux, uy] = tyU(sx, sy).map(tyR); TY.mouse = [sx, sy]; const d = TY.drag, g = tyG(TY.key);
    if (!d) { const h = TY.tool === 'sel' ? tyHit(sx, sy) : null; const hv = h?.type === 'ancho' ? 'ancho' : null; cv.style.cursor = TY.space ? 'grab' : TY.tool === 'pen' ? 'crosshair' : h ? (h.type === 'ancho' ? 'ew-resize' : 'move') : 'default'; if (hv !== TY.hover || TY.drawing >= 0) { TY.hover = hv; tyDraw(); } return; }
    if (d.type === 'pan') { TY.ox = d.ox + sx - d.sx; TY.oy = d.oy + sy - d.sy; tyDraw(); return; }
    if (d.type === 'ancho') { g.ancho = Math.max(0, ux); tyDraw(); return; }
    if (d.type === 'box') { d.x1 = sx; d.y1 = sy; const [ax, ay] = tyU(Math.min(d.x0, sx), Math.max(d.y0, sy)), [bx, by] = tyU(Math.max(d.x0, sx), Math.min(d.y0, sy));
      TY.sel = new Set(d.base); g?.c.forEach((c, ci) => c.forEach((p, pi) => { if (p.x >= ax && p.x <= bx && p.y >= ay && p.y <= by) TY.sel.add(`${ci}:${pi}`); })); tyDraw(); return; }
    if (d.type === 'penhandle') { const p = d.p; if (Math.hypot(ux - p.x, uy - p.y) > 3 / TY.z * 2) { p.o = [ux, uy]; p.i = [2 * p.x - ux, 2 * p.y - uy]; p.s = true; } tyDraw(); return; }
    if (d.type === 'closepen') { const p = g.c[d.ci][0]; if (Math.hypot(ux - p.x, uy - p.y) > 6 / TY.z) { p.i = [2 * p.x - ux, 2 * p.y - uy]; p.o = [ux, uy]; p.s = true; } tyDraw(); return; }
    if (d.type === 'move') { const dx = ux - d.last[0], dy = uy - d.last[1]; if (!dx && !dy) return; if (!d.pushed) { tyPush(); d.pushed = true; }
      [...TY.sel].forEach(s => { const [ci, pi] = s.split(':').map(Number); const p = g.c[ci]?.[pi]; if (p) tyMovePt(p, dx, dy); }); d.last = [ux, uy]; tyDraw(); return; }
    if (d.type === 'handle') { if (!d.pushed) { tyPush(); d.pushed = true; } const p = g.c[d.ci][d.pi]; p[d.h] = [ux, uy];
      const o = d.h === 'i' ? 'o' : 'i';
      if (p.s && p[o] && !e.altKey) { const ax = p.x - ux, ay = p.y - uy, la = Math.hypot(ax, ay) || 1, lb = Math.hypot(p[o][0] - p.x, p[o][1] - p.y); p[o] = [tyR(p.x + ax / la * lb), tyR(p.y + ay / la * lb)]; }
      else if (e.altKey) p.s = false;
      tyDraw(); }
  });
  cv.addEventListener('pointerup', () => { const d = TY.drag; TY.drag = null; if (!d) return; if (d.type === 'box' || d.type === 'pan') { tyDraw(); tyPanel(); return; } tyChanged(); });
  // teclado (mientras el editor está abierto, el resto del programa no recibe las teclas)
  window.addEventListener('keydown', e => {
    const el = $('#tipos'); if (!el || el.style.display === 'none' || $('#modal').style.display === 'flex') return;
    e.stopPropagation();
    if (e.code === 'Space' && !isTyping()) { TY.space = true; e.preventDefault(); return; }
    if (isTyping()) return;
    const g = tyG(TY.key), k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? tyUndoRedo(TY.redo, TY.undo) : tyUndoRedo(TY.undo, TY.redo); return; }
    if (mod && k === 'y') { e.preventDefault(); tyUndoRedo(TY.redo, TY.undo); return; }
    if (mod && k === 's') { e.preventDefault(); tyGuardar(); return; }
    if (mod && k === 'a') { e.preventDefault(); if (g) { TY.sel = new Set(g.c.flatMap((c, ci) => c.map((_, pi) => `${ci}:${pi}`))); tyDraw(); tyPanel(); } return; }
    if (mod && k === 'c') { e.preventDefault(); tyCopy(); return; }
    if (mod) return;  // Ctrl+V: lo recoge el evento paste
    if (k === 'v') return tyTool('sel');
    if (k === 'p') return tyTool('pen');
    if (k === 'escape') { if (TY.drawing >= 0) { TY.drawing = -1; tyDraw(); } else { TY.sel.clear(); tyDraw(); tyPanel(); } return; }
    if ((k === 'delete' || k === 'backspace') && g && TY.sel.size) { e.preventDefault(); tyPush();
      const del = new Set([...TY.sel].filter(s => s.split(':').length === 2));
      g.c = g.c.map((c, ci) => c.filter((_, pi) => !del.has(`${ci}:${pi}`))).filter(c => c.length > 1); TY.sel.clear(); TY.drawing = -1; tyChanged(); return; }
    const ar = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[k];
    if (ar && g && TY.sel.size) { e.preventDefault(); tyPush(); const m = e.shiftKey ? 10 : 1;
      [...TY.sel].forEach(s => { const [ci, pi] = s.split(':').map(Number); const p = g.c[ci]?.[pi]; if (p) tyMovePt(p, ar[0] * m, ar[1] * m); }); tyChanged(); return; }
    if (ar && !TY.sel.size) { // flechas sin selección: letra anterior / siguiente
      e.preventDefault(); const j = TY.T.juego.indexOf(parseInt(TY.key.slice(1), 16)), n = TY.T.juego.length; const nj = ar[0] ? (j + ar[0] + n) % n : j; tyIr(tyKey(TY.T.juego[nj])); }
  }, true);
  window.addEventListener('keyup', e => { if (e.code === 'Space') TY.space = false; }, true);
  window.addEventListener('paste', e => {
    const el = $('#tipos'); if (!el || el.style.display === 'none' || isTyping() || $('#modal').style.display === 'flex') return;
    const t = e.clipboardData?.getData('text') || '';
    if (/<svg[\s>]/i.test(t) || /^\s*[Mm][\s\d.-]/.test(t)) { e.preventDefault(); TY.importSVG(t); }
    else if (TY.clip) { e.preventDefault(); tyPaste(); }
  }, true);
}
function tyTool(t) { TY.tool = t; if (t !== 'pen') TY.drawing = -1; $$('#tipos [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); tyDraw(); }

// fuente entera -> tipografía editable nueva
function tyAbrirBuffer(buf, archivo) {
  let F; try { F = opentype.parse(buf); } catch (e) { return modal('No se pudo leer la fuente', `<p>${esc(archivo)}: ${esc(e.message)}</p>`); }
  const nm = F.names || {}, pick = o => o && (o.es || o.en || Object.values(o)[0]) || '';
  const fam = pick(nm.preferredFamily) || pick(nm.fontFamily) || archivo.replace(/\.\w+$/, '');
  const os2 = F.tables.os2 || {}, head = F.tables.head || {};
  const peso = Math.round((os2.usWeightClass || 400) / 100) * 100 || 400, italic = !!((os2.fsSelection & 1) || (head.macStyle & 2));
  const m = modal('Abrir fuente', `<p><b>${esc(fam)}</b> (${esc(archivo)}): ${F.glyphs.length} glifos.</p>
    <p>Nombre de la familia para tu versión (distinto del original para que no se confundan en «Fuente»):</p>
    <input id="tyAbrNom" type="text" style="width:100%" value="${esc(fam + ' mía')}">
    <div class="row" style="margin-top:8px"><button class="primary" data-go>Abrir</button></div>`);
  m.querySelector('[data-go]').onclick = () => {
    const T = tyNueva($('#tyAbrNom').value.trim() || fam + ' mía'), s = T.upm / F.unitsPerEm;
    T.peso = Math.min(900, Math.max(100, peso)); T.estilo = italic ? 'italic' : 'normal';
    T.asc = tyR(F.ascender * s); T.desc = tyR(Math.abs(F.descender) * s);
    if (os2.sCapHeight) T.cap = tyR(os2.sCapHeight * s); if (os2.sxHeight) T.xh = tyR(os2.sxHeight * s);
    const sp = F.charToGlyph(' '); if (sp && sp.index) T.espacio = tyR(sp.advanceWidth * s);
    // todas las letras de la fuente (cmap), además de las habituales
    const cmap = (F.tables.cmap && F.tables.cmap.glyphIndexMap) || {};
    const codes = Object.keys(cmap).map(Number).filter(u => u > 32 && u !== 0xA0 && cmap[u]).sort((a, b) => a - b);
    codes.forEach(u => { if (!T.juego.includes(u)) T.juego.push(u); });
    let n = 0;
    codes.forEach(u => { const g = F.glyphs.get(cmap[u]); if (!g) return; T.glifos[tyKey(u)] = { u, ancho: tyR(g.advanceWidth * s), c: tyFromCommands(g.path.commands, s) }; n++; });
    $('#modal').style.display = 'none';
    tyEmpezar(T); TY.dirty = true;
    tyAviso(`${n} letras abiertas de ${archivo}. Aún no está guardada: «Guardar e instalar» crea ${tyArchivo(T)}.otf.`);
  };
}
