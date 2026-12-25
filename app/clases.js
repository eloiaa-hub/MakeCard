// Clases y habilidades a tu gusto: su nombre, su color y su símbolo. Se eligen en HeroCard («◐ Clases y habilidades») y van con el proyecto.
//  P.clases = { guerrero: { nombre, color, sim: { n, d, w }, usa }, mente: { … } }: solo lo que cambia. Las claves (guerrero, mente…) y los datos de las cartas no cambian nunca.
//  sim.d = dibujo del símbolo en milésimas de em, con la línea de base en y = 0; w = lo que avanza. Va entero en el proyecto: no hace falta tener la tipografía de la que salió.
// El objeto P.clases no se modifica: se cambia por otro, y así se nota que hay que volver a hacer las piezas.
const CLASE_COLOR = { guerrero: '#2f5f9e', erudito: '#a8741a', picaro: '#2f7a45', mago: '#6a3d86', explorador: '#a33a2a', neutral: '#6f6a62', multiclase: '#b08a2e', especialista: '#2c6f72' }; // los de las piezas (herramientas/iconos.py)
const HAB_NOMBRE = { mente: 'Mente', saber: 'Saber', fuerza: 'Fuerza', destreza: 'Destreza', comodin: 'Comodín' };
const CLASE_DE = Object.fromEntries(Object.entries(CLASES).map(([n, k]) => [k, n]));
const AJ = { de: null, clave: '', hechas: new Map() };
const esColor = c => /^#[0-9a-f]{6}$/i.test(c || ''), esTrazo = d => typeof d === 'string' && /^[MLHVCSQTAZ\d\s.,-]+$/i.test(d);
const ajusteDe = k => P.clases?.[k] || {};
const nomClase = c => ajusteDe(CLASES[c]).nombre || c;
const nomHab = h => ajusteDe(h).nombre || HAB_NOMBRE[h] || h;
const colClase = k => esColor(ajusteDe(k).color) ? ajusteDe(k).color : CLASE_COLOR[k];
const habColor = h => esColor(ajusteDe(h).color) ? ajusteDe(h).color : HAB_COLOR[h];
const simDe = k => { const s = ajusteDe(k).sim; return s && esTrazo(s.d) && s.w > 0 ? s : null; };
const usaClase = c => ajusteDe(CLASES[c]).usa ?? INV_CLASES.includes(c);
// Nombre que se ve de un icono de la fuente «Iconos»
const nomSim = k => ajusteDe(k).nombre || GLYPH_LBL[k] || k;
// El icono [clave] dentro de un texto, si tiene un símbolo propio. Mide y se coloca como una letra de la fuente
function simTexto(k) {
  const s = simDe(k); if (!s) return null;
  return `<svg class="simp" viewBox="0 -900 ${+s.w} 1100" style="width:${(s.w / 1000).toFixed(3)}em"><path d="${s.d}"/></svg>`;
}
const glifoHTML = k => simTexto(k) || `<span class="ahi" style="font-family:Iconos">${GLYPHS[k]}</span>`;
const ajClave = () => { if (AJ.de !== P.clases) { AJ.de = P.clases; AJ.clave = P.clases ? huellaTxt(JSON.stringify(P.clases)) : ''; AJ.hechas.clear(); } return AJ.clave; };

// ---------- piezas ----------
const PIEZA_CLASE = /^(?:clase|coste|caja|personaje|personaje_reverso|objeto|accion|talento|apoyo_historia)_(guerrero|erudito|picaro|mago|explorador|neutral|multiclase|especialista)(?:_[vh])?$/;
// ¿Esta pieza cambia con lo elegido en este proyecto?
function ajustable(nombre) {
  if (!P.clases) return null; const m = PIEZA_CLASE.exec(nombre); if (!m) return null;
  const c = ajusteDe(m[1]); return c.color || c.sim && /^(clase|coste)_/.test(nombre) || /^personaje_(?!reverso)/.test(nombre) && HABS.some(h => ajusteDe(h).color || ajusteDe(h).sim) ? m[1] : null;
}
const HABS = ['mente', 'saber', 'fuerza', 'destreza']; // en el orden en que están en la carta de personaje
const ajMezcla = (a, b, t) => { const x = hexRGB(a), y = hexRGB(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
// Caja de un trazo sin curvas raras: basta con los puntos (los de la fuente «Iconos» son rectas)
function ajCaja(d) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.style.cssText = 'position:absolute;left:-9999px;width:9px;height:9px'; p.setAttribute('d', d); s.append(p); document.body.append(s); const b = p.getBBox(); s.remove(); return b; }
// Cambia el dibujo de «el» por el del símbolo, en su mismo sitio y con su mismo tamaño
function ajSimbolo(el, sim) {
  const a = ajCaja(el.getAttribute('d')), b = ajCaja(sim.d); if (!b.width || !b.height) return;
  const k = Math.min(Math.max(a.width, a.height) / Math.max(b.width, b.height), a.width * 1.15 / b.width), n = v => +v.toFixed(4);
  el.setAttribute('d', sim.d); el.setAttribute('transform', `translate(${n(a.x + a.width / 2 - (b.x + b.width / 2) * k)} ${n(a.y + a.height / 2 - (b.y + b.height / 2) * k)}) scale(${n(k)})`);
}
function piezaAjustada(nombre, src) {
  if (!P.clases || !src.startsWith('data:image/svg') || ASSET_INFO[nombre]?.propia) return src; // una pieza tuya se queda como está
  const c = ajustable(nombre); if (!c) return src;
  ajClave(); if (AJ.hechas.has(nombre)) return AJ.hechas.get(nombre);
  const cuerpo = src.slice(src.indexOf(',') + 1); // en la web viene como texto y en la versión descargable, en base64
  const svg = /;base64,/.test(src.slice(0, 60)) ? new TextDecoder().decode(Uint8Array.from(atob(cuerpo), x => x.charCodeAt(0))) : decodeURIComponent(cuerpo);
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'), raiz = doc.documentElement, de = CLASE_COLOR[c], a = colClase(c), fuera = new Set();
  if (/^personaje_(?!reverso)/.test(nombre)) [...raiz.querySelectorAll('circle[r="17"]')].slice(0, 4).forEach((ci, i) => { // un rombo, un círculo y un icono por atributo
    const h = HABS[i], rombo = ci.previousElementSibling, ico = ci.nextElementSibling;
    [rombo, ico].forEach(e => { fuera.add(e); e.setAttribute('fill', habColor(h)); }); if (simDe(h)) ajSimbolo(ico, simDe(h));
  });
  if (a !== de) {
    const cambia = new Map([[de, a], [ajMezcla(de, '#ffffff', .1), ajMezcla(a, '#ffffff', .1)], [ajMezcla(de, '#000000', .18), ajMezcla(a, '#000000', .18)], [ajMezcla(de, '#000000', .42), ajMezcla(a, '#000000', .42)], [ajMezcla('#e6d5af', de, .12), ajMezcla('#e6d5af', a, .12)]]);
    raiz.querySelectorAll('*').forEach(e => { if (!fuera.has(e)) for (const p of ['fill', 'stroke', 'stop-color']) { const v = cambia.get(e.getAttribute(p)?.toLowerCase()); if (v) e.setAttribute(p, v); } });
  }
  const s = simDe(c); if (s && /^(clase|coste)_/.test(nombre)) ajSimbolo([...raiz.querySelectorAll('path')].pop(), s);
  const u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(doc)); AJ.hechas.set(nombre, u); return u;
}

// ---------- elegir ----------
// Símbolos entre los que se puede elegir: los de la fuente «Iconos» y los que hayas dibujado en «Aa Tipos»
async function simbolosPosibles() {
  const out = [], mete = (f, ch, n, propio) => {
    const g = f.charToGlyph(ch), k = 1000 / f.unitsPerEm, d = g.getPath(0, 0, 1000).toPathData(1); if (d) out.push({ n, propio, sim: { n, d, w: Math.round(g.advanceWidth * k) } });
  };
  const lee = async u => opentype.parse(await (await pide(u)).arrayBuffer());
  try { const f = await lee('fuentes/Iconos-Regular.ttf'); for (const [k, ch] of Object.entries(GLYPHS)) mete(f, ch, k); } catch (e) { console.warn('iconos', e); }
  for (const n of TY.lista || []) try {
    const T = await tyAbrir(n), f = await lee((WEB ? 'fuentes/propias/' : 'fuentes/') + encodeURIComponent(n) + '.otf');
    for (const g of Object.values(T.glifos || {})) if (g.nombre && g.c) mete(f, tyCh(g.u), g.nombre, true);
  } catch (e) { console.warn('símbolos de', n, e); }
  return out;
}
async function abrirClases() {
  const sims = await simbolosPosibles();
  const m = modal('Clases y habilidades', `<p class="suave">Ponles el nombre, el color y el símbolo de tu juego. Cambian los marcos y los iconos de todas las cartas de este proyecto; lo que ya has escrito se queda igual.</p>
    <div class="clases"></div><p class="hint">¿Quieres un símbolo tuyo? Dibújalo en «Aa Tipos», ponle nombre y saldrá aquí. En los textos de las cartas, los iconos se siguen escribiendo igual: [mente], [guerrero]…</p>`);
  m.querySelector('.mbox').classList.add('ancha');
  const pon = (k, o) => { // o = lo que cambia; null quita ese ajuste
    const x = { ...ajusteDe(k), ...o }; for (const j in x) if (x[j] == null || x[j] === '') delete x[j];
    const t = { ...P.clases }; if (Object.keys(x).length) t[k] = x; else delete t[k];
    if (Object.keys(t).length) P.clases = t; else delete P.clases;
    G.thumbCache.clear(); BD.cache.clear(); invalidate(); commit(); refresh(); pinta();
  };
  const caja = m.querySelector('.clases'); let abierto = '';
  const fila = (k, de, color, clase) => { const a = ajusteDe(k), pro = sims.filter(s => s.propio);
    return `<div class="clfila" data-k="${k}">${clase ? `<label class="clusa" title="Las que no uses no salen en las columnas ni en los botones"><input type="checkbox" data-usa ${usaClase(de) ? 'checked' : ''}> Usar</label>` : ''}
      <button class="clsim" data-abre title="Cambiar el símbolo" aria-expanded="${abierto === k}" style="--c:${color}">${GLYPHS[k] || simDe(k) ? glifoHTML(k) : `<img src="${assetByName('clase_' + k)}" alt="">`}</button>
      <input type="text" data-nombre maxlength="24" value="${esc(a.nombre || '')}" placeholder="${TR(de)}" aria-label="Nombre" translate="no"><input type="color" data-color value="${color}" aria-label="Color">
      ${Object.keys(a).some(j => j !== 'usa') ? '<button data-quita title="Volver al nombre, al color y al símbolo de siempre">↺</button>' : '<span></span>'}</div>
      ${abierto === k ? `<div class="clsims" data-k="${k}">${sims.filter(s => !s.propio).map(s => `<button data-s="${sims.indexOf(s)}" title="${esc(s.n)}"><svg viewBox="0 -900 ${s.sim.w} 1100"><path d="${s.sim.d}"/></svg></button>`).join('')}${pro.length ? `<b>Los tuyos</b>${pro.map(s => `<button data-s="${sims.indexOf(s)}" title="${esc(s.n)}"><svg viewBox="0 -900 ${s.sim.w} 1100"><path d="${s.sim.d}"/></svg></button>`).join('')}` : ''}</div>` : ''}`; };
  const pinta = () => { caja.innerHTML = `<section><h4>Clases</h4>${Object.entries(CLASES).map(([n, k]) => fila(k, n, colClase(k), true)).join('')}</section><section><h4>Habilidades</h4>${Object.entries(HAB_NOMBRE).map(([k, n]) => fila(k, n, habColor(k))).join('')}</section>`; };
  pinta();
  caja.onclick = e => {
    const b = e.target.closest('button'), k = b?.closest('[data-k]').dataset.k; if (!b) return;
    if (b.dataset.abre != null) { abierto = abierto === k ? '' : k; pinta(); }
    if (b.dataset.quita != null) pon(k, { nombre: null, color: null, sim: null });
    if (b.dataset.s != null) { const s = sims[+b.dataset.s]; abierto = ''; pon(k, { sim: s.n === k && !s.propio ? null : s.sim }); }
  };
  caja.onchange = e => {
    const k = e.target.closest('[data-k]').dataset.k, d = e.target.dataset, v = e.target.value.trim();
    if (d.nombre != null) pon(k, { nombre: v });
    if (d.color != null) pon(k, { color: v.toLowerCase() === (CLASE_COLOR[k] || HAB_COLOR[k]) ? null : v });
    if (d.usa != null) pon(k, { usa: e.target.checked === INV_CLASES.includes(CLASE_DE[k]) ? null : e.target.checked });
  };
}
