// Núcleo: utilidades, texto enriquecido y render de capas.
// Piezas (ASSETS: nombre -> dirección). La dirección es corta (blob:) y la imagen está una sola vez en memoria: con dataURI, cada <img>
// llevaría dentro la imagen entera y con muchas piezas el programa se queda parado. Los SVG sí van en dataURI: pesan poco y los temas leen su dibujo.
// Las piezas y las fuentes (FONT_CSS) se cargan desde las carpetas al arrancar (main.js).
let ASSETS = {}, ASSET_INFO = {}, FONT_CSS = '', CARD_CSS = '', SERVER = false;
// Un mismo código para los tres programas: «EscCard» (esccard.html), «HeroCard» (herocard.html) y «MakeCard» (makecard.html)
const MAQ = document.body?.dataset?.prog === 'makecard', HERO = document.body?.dataset?.prog === 'herocard', LECTOR = document.body?.dataset?.prog === 'lector'; // LECTOR: leer.html, solo para leer (lector.js)
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clone = o => JSON.parse(JSON.stringify(o));
const FONTS = { 'Crimson Pro': "'Crimson Pro'", Teutonic: "'Teutonic'", Belgrano: "'Belgrano'", Iconos: "'Iconos'", 'Sans (sistema)': 'system-ui, sans-serif' };
const normName = s => String(s).normalize('NFC').replace(/ñ/gi, 'ny').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
let RID = 0;
// Tamaño de la carta: w,h = lienzo completo (con sangrado); bleed = sangrado en px a 300 ppp
const DEF_SIZE = { w: 739, h: 1049, bleed: 0 };
const sizeOf = c => (c && c.size) || DEF_SIZE;
// Proyecto: grafo de nodos + biblioteca de piezas. Lo rellena main.js
let P = { version: 3, library: {}, nodes: [], links: [], view: { x: 40, y: 40, z: 0.8 } };

// ---------- texto enriquecido ----------
const numField = (v, data) => parseFloat(fill(v ?? 0, data)) || 0;
function fill(str, data) {
  return String(str ?? '').replace(/\{([\w]+)\}/g, (_, k) => data[k] ?? '');
}
// Salto de línea dentro del párrafo (Mayús + Intro): se guarda como «↵» al final de la línea. unirLineas junta esas líneas, para que las marcas y el estilo sigan al otro lado; inline pone el salto
const SALTO = '↵', unirLineas = t => String(t ?? '').replace(/↵[ \t]*\n/g, SALTO);
// Dónde empieza el párrafo en el que está la posición i
function inicioParrafo(v, i) { let a = i; do a = v.lastIndexOf('\n', a - 1); while (a > 0 && /↵[ \t]*$/.test(v.slice(0, a))); return a + 1; }
function inline(s) {
  s = esc(s).replace(/[\s↵]+$/, m => m.includes(SALTO) ? '' : m); // un salto al final no deja una línea vacía
  s = s.replace(/\[f=([^\]]+)\](.*?)\[\/f\]/g, (m, f, t) => `<span style="font-family:${FONTS[f] || "'" + f + "'"}">${t}</span>`);
  s = s.replace(/\[c=(#[0-9a-fA-F]{3,6})\](.*?)\[\/c\]/g, '<span style="color:$1">$2</span>');
  s = s.replace(/\[t=([\d.]+)\](.*?)\[\/t\]/g, '<span style="font-size:$1em">$2</span>');
  s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  // [img:nombre de pieza] con espacios y tildes · [col:nombre] = icono de esa colección · [col:escenario] o [col:scenario] = icono del escenario
  s = s.replace(/\[(img|col):([^\]]+)\]/gi, (m, t, k) => { const n = k.trim().replace(/&(amp|lt|gt|quot|#39);/g, (x, y) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[y]), a = assetByName(t.toLowerCase() === 'col' ? iconoDeColeccion(n) : n); return a ? `<img class="inl${t.toLowerCase() === 'col' ? ' icol' : ''}" src="${a}"/>` : m; });
  s = s.replace(/\[([\w:\-]+)\]/g, (m, k) => {
    const key = k.toLowerCase();
    if (GLYPHS[key]) return simTexto(key) || `<span class="ahi">${GLYPHS[key]}</span>`;
    if (typeof SIMBOLOS_TY !== 'undefined' && SIMBOLOS_TY[key]) return `<span class="simb" style="font-family:'${SIMBOLOS_TY[key].familia}'">${SIMBOLOS_TY[key].ch}</span>`;  // símbolos de tus tipografías
    const a = key.startsWith('img:') ? k.slice(4) : k;
    const asset = assetByName(a);
    if (asset) return `<img class="inl" src="${asset}"/>`;
    return m;
  });
  return s.replace(/[ \t]*↵[ \t]*/g, '<br/>');
}
// Rellena un texto línea a línea. «[centro]**{campo}**» en la capa: si el dato tiene varias líneas, todas van centradas y con el mismo estilo
function fillText(str, data) {
  return String(str ?? '').split('\n').map(l => {
    const si = /^\[si:(\w+)\](.*)$/.exec(l); if (si) return String(data[si[1]] ?? '').trim() ? fill(si[2], data) : null; // «[si:campo]…»: la línea solo sale si el campo tiene algo
    const m = /^\[centro\](\**)\{(\w+)\}\1$/.exec(l); if (!m) return fill(l, data);
    const v = String(data[m[2]] ?? ''); return v.trim() ? unirLineas(v).split('\n').map(x => x.trim() ? `[centro]${m[1]}${x}${m[1]}` : '').join('\n') : null;
  }).filter(l => l !== null).join('\n');
}
// La viñeta es un trazo dentro del texto: como máscara CSS, Firefox la guardaba en el PDF como una imagen de pocos píxeles
const BOLO = '<svg class="bolo" viewBox="0 0 10 10"><path d="M5 .4 9.6 5 5 9.6 .4 5Z"/></svg>';
function richText(str) {
  return unirLineas(str).split('\n').map(l => {
    if (/^\*{2,}$/.test(l)) l = ''; // «*{campo}*» con el campo vacío
    if (l.startsWith('[centro]')) return `<p class="centro">${inline(l.slice(8).trim()) || '&#160;'}</p>`; // párrafo centrado
    if (/^>\s*$/.test(l)) return '';                       // ambientación vacía
    if (l.startsWith('>')) return `<p class="flavor">${inline(l.slice(1).trim())}</p>`;
    if (l.startsWith('-- ')) return `<p class="bullet">${BOLO}${inline(l.slice(3))}</p>`;
    return `<p>${inline(l) || '&#160;'}</p>`;
  }).join('');
}
function iconoDeColeccion(n) {
  const c = normName(n), col = P.nodes.find(x => x.kind === 'coleccion' && normName(x.props.nombre || '') === c); if (col) return col.props.icono;
  const r = referencias(); return (r.find(x => normName(cardTitle(x)) === c) || (c === 'escenario' || c === 'scenario' ? r[0] : null))?.props.icono;
}
let USADAS = null; // mientras no es null, apunta qué piezas se piden (lector.js)
function assetByName(name) {
  if (!name) return null; if (USADAS) USADAS.add(name);
  if (name.startsWith('data:')) return name;
  if (P.library[name]) return P.library[name].src;
  if (ASSETS[name]) return conTema(name, piezaAjustada(name, ASSETS[name]));
  if (name.startsWith('propio_')) { const m = marcoPropio(name); return m && conTema(name, m); } // marco de un tipo propio (tipos.js)
  const all = { ...ASSETS }; for (const k in P.library) all[k] = P.library[k].src;
  const nn = normName(name); // sin mayúsculas, acentos, espacios ni guiones
  const k = Object.keys(all).find(k => normName(k) === nn);
  return !k ? null : P.library[k] ? all[k] : conTema(k, piezaAjustada(k, all[k]));
}

// ---------- render de nodos ----------
function gradFill(fill, id) {
  const m = /^(linear|radial):(.+)$/.exec(fill || '');
  if (!m) return { def: '', ref: fill || 'none' };
  const cols = m[2].split(',').map(c => c.trim());
  const stops = cols.map((c, i) => `<stop offset="${cols.length > 1 ? i / (cols.length - 1) : 0}" stop-color="${esc(c)}"/>`).join('');
  const def = m[1] === 'linear'
    ? `<linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>`
    : `<radialGradient id="g${id}" cx="50%" cy="45%" r="75%">${stops}</radialGradient>`;
  return { def, ref: `url(#g${id})` };
}
function shapeSVG(n) {
  const id = n.id + '_' + RID;
  const g = gradFill(n.fill, id);
  let defs = g.def;
  const tex = +n.texture || 0;
  if (tex > 0) {
    defs += `<filter id="t${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves="5" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.33  0 0 0 0 0.22  0 0 0 0 0.10  0 0 0 ${(1.6 * tex).toFixed(2)} ${(-0.55 * tex).toFixed(2)}" result="c"/>
      <feComposite in="c" in2="SourceGraphic" operator="in" result="m"/>
      <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="m"/></feMerge></filter>`;
  }
  const st = `fill="${esc(g.ref)}" stroke="${esc(n.stroke || 'none')}" stroke-width="${+n.strokeWidth || 0}" ${tex > 0 ? `filter="url(#t${id})"` : ''}`;
  let body, vb;
  if (n.kind === 'path') {
    vb = `0 0 ${n.vbW || n.w} ${n.vbH || n.h}`;
    body = `<path d="${esc(n.d)}" ${st} fill-rule="${n.evenodd ? 'evenodd' : 'nonzero'}" vector-effect="non-scaling-stroke"/>`;
  } else if (n.kind === 'ellipse') {
    vb = `0 0 ${n.w} ${n.h}`; const sw = (+n.strokeWidth || 0) / 2;
    body = `<ellipse cx="${n.w / 2}" cy="${n.h / 2}" rx="${n.w / 2 - sw}" ry="${n.h / 2 - sw}" ${st}/>`;
  } else {
    vb = `0 0 ${n.w} ${n.h}`; const sw = (+n.strokeWidth || 0) / 2;
    body = `<rect x="${sw}" y="${sw}" width="${Math.max(0, n.w - 2 * sw)}" height="${Math.max(0, n.h - 2 * sw)}" rx="${+n.radius || 0}" ${st}/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n.w}" height="${n.h}" viewBox="${vb}" preserveAspectRatio="none"><defs>${defs}</defs>${body}</svg>`;
}
// si el campo n.sube está vacío, la capa ocupa también el sitio de encima (n.subePx), p. ej. un reverso sin título
const cajaDe = (n, data) => n.sube && !String((data || {})[n.sube] ?? '').trim() ? { ...n, y: n.y - (+n.subePx || 0), h: n.h + (+n.subePx || 0) } : n;
// Los iconos de escenario y de colección se centran por su dibujo, no por el lienzo del SVG, que puede llevar márgenes desiguales. El tamaño no cambia.
const TINTAS = new Map(); // dirección de la pieza → { cx, cy (0 a 1: centro del dibujo), rel: ancho/alto del lienzo }
function medirTinta(src, im) {
  const nw = im.naturalWidth, nh = im.naturalHeight; if (!nw || !nh || TINTAS.has(src)) return;
  const k = 512 / Math.max(nw, nh), W = Math.max(1, Math.round(nw * k)), H = Math.max(1, Math.round(nh * k));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, W, H);
  const a = cx.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 >= 0) TINTAS.set(src, { cx: (x0 + x1 + 1) / 2 / W, cy: (y0 + y1 + 1) / 2 / H, rel: nw / nh });
}
// Los SVG añadidos solo a este proyecto (P.library)
async function medirLibreria() {
  for (const p of Object.values(P.library || {})) if (/^data:image\/svg/.test(p.src) && !TINTAS.has(p.src)) {
    const im = new Image(); await new Promise(ok => { im.onload = im.onerror = ok; im.src = p.src; }); medirTinta(p.src, im);
  }
}
// Sitio del lienzo entero, dentro de la capa, para que el dibujo quede en el centro. null = la colocación de siempre
function cajaTinta(n, src) {
  if (n.rot || !/^\{icono_(set|escenario)\}$/.test(String(n.src || ''))) return null;
  const t = TINTAS.get(src); if (!t) return null;
  const h = Math.min(n.w / t.rel, n.h), w = h * t.rel;
  return { x: n.w / 2 - t.cx * w, y: n.h / 2 - t.cy * h, w, h };
}
function nodeHTML(n, data) {
  if (!n.visible) return '';
  n = cajaDe(n, data);
  const style = `left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px;opacity:${n.opacity};` +
    (n.rot ? `transform:rotate(${n.rot}deg);` : '') + (n.locked ? 'pointer-events:none;' : '');
  let inner = '';
  if (n.type === 'shape') inner = shapeSVG(n);
  else if (n.type === 'text') {
    const t = fillText(n.text, data);
    if (n.subrayado && !t.trim()) return '';
    const jc = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[n.valign] || 'flex-start';
    const bl = n.valign === 'baseline' ? ` data-base="${+n.base || 0}"` : '';
    const css = `font-family:${FONTS[n.font] || n.font};font-size:${n.size}px;font-weight:${n.weight};font-style:${n.italic ? 'italic' : 'normal'};` +
      `color:${n.color};text-align:${n.align};line-height:${n.lineHeight};letter-spacing:${n.letterSpacing}px;` +
      `${n.uppercase ? 'text-transform:uppercase;' : ''}${n.stroke && +n.strokeWidth ? `-webkit-text-stroke:${+n.strokeWidth}px ${n.stroke};paint-order:stroke fill;` : ''}justify-content:${jc};${n.shadow ? `text-shadow:${n.shadow};` : ''}`;
    const ex = escXde(n); // ancho de letra (escala horizontal), p. ej. 1,1 = 110 %
    const raise = n.glyphTop ? glyphTopRaise(FONTS[n.font] || n.font, +n.glyphScale || 1, n.glyphRaise) : +n.glyphRaise || 0;
    const gcol = (n.glyphColor ? `color: ${n.glyphColor};` : '') + (n.glyphStroke ? `-webkit-text-stroke: ${+n.glyphStrokeWidth || +n.strokeWidth || 4}px ${n.glyphStroke}; paint-order: stroke fill;` : '');
    const gs = +n.glyphScale && +n.glyphScale !== 1 || raise || gcol ? `.card [data-id="${n.id}"] .txt .ahi { font-size: ${+n.glyphScale || 1}em; vertical-align: ${raise}em; ${gcol} }` : '';
    const fl = (n.flavorAlign ? `.card [data-id="${n.id}"] .txt p.flavor { text-align: ${n.flavorAlign}; }` : '') + (+n.flavorSize && +n.flavorSize !== 1 ? `.card [data-id="${n.id}"] .txt p.flavor { font-size: ${+n.flavorSize}em; }` : '') + (n.flavorBar ? `.card [data-id="${n.id}"] .txt p.flavor { border-left: 0.22em double currentColor; padding-left: 0.75em; margin-top: 0; }` : '') + (n.subrayado ? `.card [data-id="${n.id}"] .txt p { width: fit-content; margin: 0 auto; padding-bottom: ${+n.subrayado}px; background: linear-gradient(currentColor, currentColor) 0 100% / 100% 2px no-repeat, linear-gradient(currentColor, currentColor) 0 calc(100% - 6px) / 100% 2px no-repeat; }` : '');
    const ps = `<style>.card [data-id="${n.id}"] .txt p + p { margin-top: ${n.paraSpacing}em; }${gs}${fl}</style>`;
    inner = `<div class="txt${n.vineta === 'rombo' ? ' rombo' : ''}" style="${css}" data-size="${n.size}" data-autofit="${n.autofit ? 1 : 0}"${n.minSize ? ` data-min="${n.minSize}"` : ''}${bl}${ex !== 1 ? ` data-escx="${ex}"` : ''}><div class="in"${ex !== 1 ? ` style="width:${100 / ex}%;transform:scaleX(${ex});transform-origin:0 0"` : ''}>${huecoHTML(n)}${richText(t)}</div></div>${ps}`;
  } else if (n.type === 'image') {
    const src = assetByName(fill(n.src, data));
    if (src) {
      const fit = n.fit === 'stretch' ? 'fill' : n.fit;
      inner = `<div class="imgbox"><img src="${src}" style="object-fit:${fit};object-position:${n.posX}% ${n.posY}%;transform:scale(${n.scale});transform-origin:${n.posX}% ${n.posY}%"/></div>`;
    } else inner = n.hideMissing ? '' : `<div class="imgbox"><div class="ph">${esc(n.name)}</div></div>`;
  } else if (n.type === 'icon') {
    const count = Math.max(0, Math.min(20, parseInt(fill(n.repeat, data)) || 0));
    const src = assetByName(fill(n.src, data));
    let one = '';
    if (n.glyph) one = simDe(n.glyph) ? `<span class="ahi" style="color:${n.color}">${simTexto(n.glyph)}</span>` : `<span class="ahi" style="color:${n.color}">${esc(GLYPHS[n.glyph] || n.glyph)}</span>`;
    else if (src && n.tint) one = `<span class="tint" style="background:${n.tint};-webkit-mask:url('${src}') center/contain no-repeat;mask:url('${src}') center/contain no-repeat;width:${Math.min(n.w, n.h)}px"></span>`;
    else if (src) one = `<img src="${src}"/>`;
    const cj = !n.glyph && src && count === 1 ? cajaTinta(n, src) : null;
    if (cj) {
      const en = `position:absolute;left:${cj.x}px;top:${cj.y}px;width:${cj.w}px;height:${cj.h}px;max-width:none;`;
      return `<div class="node" data-id="${n.id}" style="${style}">${n.tint ? `<span class="tint" style="${en}background:${n.tint};-webkit-mask:url('${src}') center/100% 100% no-repeat;mask:url('${src}') center/100% 100% no-repeat"></span>` : `<img src="${src}" style="${en}"/>`}</div>`;
    }
    const parts = [];
    const sx = numField(n.stepX, data), sy = numField(n.stepY, data);
    if (sx || sy) { // cada copia desplazada (paso X, paso Y) desde la primera; la caja de la capa es la del primer icono
      for (let i = 0; i < count; i++) parts.push(`<div class="icons" style="position:absolute;left:${i * sx}px;top:${i * sy}px;width:${n.w}px;height:${n.h}px;justify-content:center;--gs:${Math.min(n.w, n.h)}px">${one}</div>`);
      inner = parts.join('');
    } else {
      for (let i = 0; i < count; i++) parts.push(one);
      const jc = count > 1 ? 'flex-start' : 'center';
      inner = `<div class="icons" style="gap:${n.gap}px;justify-content:${jc};--gs:${Math.min(n.w, n.h)}px">${parts.join('')}</div>`;
    }
  }
  return `<div class="node" data-id="${n.id}" style="${style}">${inner}</div>`;
}
// c = { faces, data }
const faceDataOf = (c, f) => (c.faceData && c.faceData[f]) || c.data;
function cardHTML(c, f = 0) { const fc = c.faces[f] || c.faces[0]; RID++; const d = faceDataOf(c, f); return fc.nodes.map(n => nodeHTML(n, d)).join(''); }


// Escala horizontal del texto: n.escX en % (vacío = 100). El párrafo se compone más estrecho o más ancho y se estira hasta la caja.
const escXde = n => { const v = +n.escX; return v > 0 ? v / 100 : 1; };
// Hueco circular (p. ej. el círculo de límite/pistas): «cx,cy,r» en px de la carta; el texto lo rodea.
function huecoHTML(n) {
  const v = String(n.hueco || '').split(',').map(Number); if (v.length < 3 || v.some(isNaN)) return '';
  const [cx, cy, r] = v, top = Math.max(0, cy - r - n.y), right = cx > n.x + n.w / 2;
  const w = right ? n.x + n.w - (cx - r) : cx + r - n.x, ccx = right ? r : cx - n.x;
  const side = right ? 'right' : 'left', ex = escXde(n);
  return `<div style="float:${side};width:0;height:${top}px"></div>` +
    `<div style="float:${side};clear:${side};width:${Math.max(0, w) / ex}px;height:${2 * r}px;shape-outside:${ex === 1 ? `circle(${r}px at ${ccx}px ${r}px)` : `ellipse(${r / ex}px ${r}px at ${ccx / ex}px ${r}px)`}"></div>`;
}
// Ajuste automático: reduce el cuerpo de letra hasta que el texto quepa.
function autofit(root) {
  // Línea base: coloca la primera línea base del texto a «base» px del borde superior de la caja
  const setBase = el => {
    const inn = el.firstElementChild; inn.style.marginTop = '0px';
    const p = inn.querySelector('p'); if (!p) return 0;
    let mk = p.querySelector('.blm');
    if (!mk) { mk = document.createElement('span'); mk.className = 'blm'; p.insertBefore(mk, p.firstChild); }
    const m = +el.dataset.base - (mk.offsetTop - el.offsetTop);
    inn.style.marginTop = m + 'px'; return m;
  };
  root.querySelectorAll('.txt').forEach(el => {
    const fit = el.dataset.autofit === '1', hasBase = el.dataset.base != null;
    if (!fit) { if (hasBase) setBase(el); return; }
    let s = +el.dataset.size; const min = el.dataset.min ? +el.dataset.min : s * 0.45;
    const inn = el.firstElementChild, ex = +el.dataset.escx || 1;
    const over = () => {
      if (hasBase) setBase(el);
      // se mide el final del último párrafo (los huecos circulares son flotantes y no cuentan)
      // con línea base: cuenta la línea base de la última línea más el descendente (0,22 em)
      const ps = inn.querySelectorAll('p'), last = ps[ps.length - 1];
      let bottom;
      if (last) {
        let mk = last.querySelector('.blm-end');
        if (!mk) { mk = document.createElement('span'); mk.className = 'blm blm-end'; last.appendChild(mk); }
        bottom = mk.offsetTop - el.offsetTop + 0.22 * s;
      } else bottom = inn.scrollHeight;
      return bottom > el.clientHeight + 1 || inn.scrollWidth * ex > el.clientWidth + 1;
    };
    el.style.fontSize = s + 'px';
    while (s > min && over()) { s = Math.max(min, s - 0.5); el.style.fontSize = s + 'px'; }
    // Si ni al tamaño mínimo cabe, se marca (borde rojo en el editor; no sale en la exportación)
    if (over()) el.dataset.over = '1'; else delete el.dataset.over;
    if (hasBase) setBase(el);
  });
}

const direccionDe = async b => /svg/.test(b.type) ? readURL(b) : URL.createObjectURL(b);
const datosDe = async u => u.startsWith('blob:') ? readURL(await (await fetch(u)).blob()) : u; // la imagen entera, para lo que sale del programa
// Un SVG usado como imagen no puede leer direcciones blob: al dibujar una cara, sus piezas se meten dentro.
const INCRUSTADAS = new Map(); // las últimas usadas, para no releer el mismo marco en cada carta
async function incrustaPiezas(html) {
  const re = new RegExp('blob:' + location.origin + '/[0-9a-f-]{36}', 'g'), datos = {};
  for (const u of new Set(html.match(re))) {
    datos[u] = INCRUSTADAS.get(u) || await datosDe(u);
    INCRUSTADAS.delete(u); INCRUSTADAS.set(u, datos[u]);
  }
  while (INCRUSTADAS.size > 12) INCRUSTADAS.delete(INCRUSTADAS.keys().next().value);
  return html.replace(re, u => datos[u]);
}
// Dibuja una cara (o una lista de capas) en un canvas. op: { nodos, fondo (color; vacío = transparente), recorte (px que se quitan por lado) }
async function facePNG(c, f = 0, scale = 1, onlyNodes = null) { const cv = await faceCanvas(c, f, scale, { nodos: onlyNodes }); return new Promise(r => cv.toBlob(r, 'image/png')); }
async function faceCanvas(c, f = 0, scale = 1, { nodos: onlyNodes = null, fondo = '', recorte = 0 } = {}) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0';
  const cc = onlyNodes ? { faces: [{ nodes: onlyNodes }], data: faceDataOf(c, f), size: c.size } : c;
  const S = sizeOf(c);
  host.innerHTML = `<div class="card" style="width:${S.w}px;height:${S.h}px">${cardHTML(cc, onlyNodes ? 0 : f)}</div>`;
  if (TM.trabajo) { await temaListo(); host.firstChild.innerHTML = cardHTML(cc, onlyNodes ? 0 : f); } // con las piezas del tema ya hechas
  document.body.appendChild(host);
  await document.fonts.ready;
  autofit(host.firstChild);
  host.querySelectorAll('.node').forEach(e => e.style.pointerEvents = '');
  host.querySelectorAll('[data-over]').forEach(e => delete e.dataset.over);
  const serie = new XMLSerializer().serializeToString(host.firstChild);
  host.remove();
  const xhtml = await incrustaPiezas(serie);
  const W = Math.round(S.w * scale), H = Math.round(S.h * scale);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${S.w}" height="${S.h}" transform="scale(${scale})">` +
    `<div xmlns="http://www.w3.org/1999/xhtml"><style>${fuCss(xhtml)}\n${CARD_CSS}</style>${xhtml}</div></foreignObject></svg>`;
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const img = new Image();
  await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = url; });
  await new Promise(r => setTimeout(r, 120));
  const q = Math.round(recorte * scale), cv = document.createElement('canvas'); cv.width = W - 2 * q; cv.height = H - 2 * q;
  const cx = cv.getContext('2d'); if (fondo) { cx.fillStyle = fondo; cx.fillRect(0, 0, cv.width, cv.height); }
  cx.drawImage(img, -q, -q, W, H);
  return cv;
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
function pickFiles(accept, multiple, cb) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple;
  i.onchange = () => cb([...i.files]); i.click();
}
const readURL = f => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
const fieldsIn = nodes => { const keys = new Set(), re = /\{(\w+)\}/g; nodes.forEach(n => ['text', 'src', 'repeat'].forEach(p => { let m; const s = String(n[p] ?? ''); while ((m = re.exec(s))) keys.add(m[1]); })); return [...keys]; };
const imageFieldsIn = nodes => { const keys = new Set(); nodes.forEach(n => { if (n.type === 'image' || n.type === 'icon') { const m = /^\{(\w+)\}$/.exec(String(n.src || '')); if (m) keys.add(m[1]); } }); return [...keys]; };

// ---------- ZIP (sin compresión) para el paquete de impresión ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function makeZip(files) { // files: [{name, data: Uint8Array|string|Blob}]
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const f of files) {
    let d = f.data; if (typeof d === 'string') d = enc.encode(d); else if (d instanceof Blob) d = new Uint8Array(await d.arrayBuffer());
    const nm = enc.encode(f.name), crc = crc32(d);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, d.length, true); lh.setUint32(22, d.length, true); lh.setUint16(26, nm.length, true);
    parts.push(lh.buffer, nm, d);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
    central.push(ch.buffer, nm);
    off += 30 + nm.length + d.length;
  }
  const csize = central.reduce((a, b) => a + (b.byteLength ?? b.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, csize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

// Símbolo junto a una cifra (p. ej. [porjugador]) alineado por arriba con la cifra:
// subida (em del símbolo) = alto de las cifras / escala del símbolo − alto del símbolo, medidos en las fuentes reales.
const GLYPH_TOP_CACHE = {};
function glyphTopRaise(family, scale, fallback) {
  const key = family + '|' + scale; if (key in GLYPH_TOP_CACHE) return GLYPH_TOP_CACHE[key];
  const fam1 = String(family).split(',')[0].trim();
  if (!document.fonts) return +fallback || 0;
  if (!document.fonts.check('100px ' + fam1) || !document.fonts.check('100px Iconos')) {
    // aún no están cargadas: se cargan y se vuelven a dibujar las cartas
    if (!glyphTopRaise.wait) glyphTopRaise.wait = Promise.all([document.fonts.load('100px ' + fam1), document.fonts.load('100px Iconos')]).then(() => setTimeout(() => {
      glyphTopRaise.wait = null; try { G.thumbCache.clear(); BD.cache.clear(); refresh(); } catch (e) {}
    }, 50));
    return +fallback || 0;
  }
  const cx = (glyphTopRaise.cv = glyphTopRaise.cv || document.createElement('canvas')).getContext('2d');
  cx.font = '100px ' + family; const d = cx.measureText('0123456789').actualBoundingBoxAscent / 100;
  cx.font = '100px Iconos'; const g = cx.measureText(GLYPHS.porjugador).actualBoundingBoxAscent / 100;
  if (!d || !g) return +fallback || 0;
  return (GLYPH_TOP_CACHE[key] = +(d / scale - g).toFixed(3));
}
