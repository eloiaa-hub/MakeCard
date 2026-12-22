// Tipos de carta propios: el usuario pone el nombre, el color y los campos, y el programa dibuja el marco y coloca las capas.
//  - La definición va dentro de sus plantillas (plantilla.propio), así que viaja con la biblioteca, con el proyecto y con el archivo.
//  - Cada tipo tiene dos plantillas, como los de casa: id del tipo (su orientación de partida) y la otra (id + «_h» o «_v»).
//  - El marco no es un archivo: se dibuja con la definición. Usa las mismas pinturas que piezas/Marcos, y por eso sirven los temas.
const TP_BASES = { arriba: 'Ilustración arriba y texto debajo', abajo: 'Texto arriba e ilustración debajo', entera: 'Ilustración a toda la carta', texto: 'Solo texto, sin ilustración' };
const TP_CLASES = { cifra: 'Cifra en una placa', linea: 'Línea con su nombre', parrafo: 'Párrafo de texto' };
const TP_ICONOS = [...'●◆★▲■♦♣♠♥✚✪☀☾⚑⚙⚔⚒⌂☠♜♞✎⚓❄'];
const TP_COLORES = ['#9b2a26', '#235a8c', '#2c6b38', '#6b1f3a', '#8a6a2f', '#5b3c6e'];
const TP_TRASERAS = { trasera_escenario: 'Trasera de escenario', trasera_jugador: 'Trasera de jugador' };
const TP_MAX_CIFRAS = 6, TP_MAX = 14;
const TP_ORO = '#cda961', TP_CREMA = '#f7efdc';
const TP_MARCOS = new Map(); // nombre del marco sin orientación → definición

// ---------- la definición ----------
// Puede venir de un archivo de otra persona: solo se aceptan los valores esperados, sin nada que se pueda colar en la página
const tpNombre = s => String(s ?? '').replace(/[<>&"'`{}\[\]*\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 32);
const tpColor = (c, si = '#5b3c6e') => /^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : si;
function propioLimpio(d) {
  if (!d || typeof d !== 'object' || !/^propio_[a-z0-9]{1,60}$/.test(d.id || '') || !tpNombre(d.nombre)) return null;
  const vistos = new Set(); let cifras = 0;
  const campos = (Array.isArray(d.campos) ? d.campos : []).filter(c => c && /^[a-z][a-z0-9_]{0,40}$/.test(c.k || '') && !tpReservado(c.k) && !vistos.has(c.k) && tpNombre(c.nombre) && Object.hasOwn(TP_CLASES, c.clase) && (c.clase !== 'cifra' || ++cifras <= TP_MAX_CIFRAS) && vistos.add(c.k)).slice(0, TP_MAX)
    .map(c => ({ k: c.k, nombre: tpNombre(c.nombre), clase: c.clase, ...(c.clase === 'cifra' ? { icono: Object.hasOwn(GLYPHS, c.icono) ? c.icono : '', color: tpColor(c.color, TP_COLORES[0]) } : {}) }));
  return { id: d.id, nombre: tpNombre(d.nombre), color: tpColor(d.color), icono: TP_ICONOS.includes(d.icono) ? d.icono : TP_ICONOS[0], base: Object.hasOwn(TP_BASES, d.base) ? d.base : 'arriba', orienta: d.orienta === 'h' ? 'h' : 'v', trasera: Object.hasOwn(TP_TRASERAS, d.trasera) ? d.trasera : 'trasera_escenario', campos };
}
// Campos que ya tienen un uso en todas las cartas: uno propio no puede llamarse igual
const tpReservado = k => AUTO_FIELDS.includes(k) || !!FIELD_OPTS[k] || /_(b|en)$/.test(k) || /^(titulo|rasgos|texto|ambientacion|tipo|copias|ilustrador|ilustracion|trasera|marco|cara|imagen.*|icono.*|simbolo.*|ficha\d)$/.test(k);
function tpClave(nombre, usadas) {
  let k = quitaAcentos(nombre).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'campo';
  if (!/^[a-z]/.test(k) || tpReservado(k)) k = 'c_' + k; if (tpReservado(k)) k += '_1';
  let r = k; for (let i = 2; usadas.has(r); i++) r = k + '_' + i; return r;
}
const propioDe = kind => CARD_TYPES[kind]?.propio || null;
const esPropia = id => !!propioDe(baseDe(id)); // plantilla de un tipo propio (en cualquiera de sus dos orientaciones)
const campoPropio = (kind, k) => propioDe(kind)?.campos.find(c => c.k === k);
const tpMarca = def => def.id + '-' + crc32(new TextEncoder().encode(JSON.stringify(def))).toString(16);

// ---------- dar de alta los tipos ----------
// Los de la biblioteca y los que lleva el proyecto abierto (si están en los dos sitios, mandan los del proyecto)
function registraPropios() {
  const defs = new Map(), pon = (id, pl) => { const d = propioLimpio(pl?.propio); if (!d) return; TP_MARCOS.set(tpMarca(d), d); if (!defs.has(d.id) || id === d.id) defs.set(d.id, d); };
  const lib = Object.values(LIB), pro = Object.entries(P.tipos || {});
  lib.forEach(b => pon(b.id, b.plantilla)); pro.forEach(([id, t]) => pon(id, t.props));
  Object.keys(CARD_TYPES).filter(k => propioDe(k) && !defs.has(k)).forEach(quitaPropio);
  defs.forEach(altaPropio);
}
function altaPropio(d) {
  const k = d.id, hint = 'Tipo de carta tuyo.' + (d.campos.length ? ' Campos: ' + d.campos.map(c => c.nombre).join(', ') + '.' : '');
  CARD_TYPES[k] = { label: d.nombre, color: d.color, hint, propio: d };
  KINDS[k] = { label: d.nombre, color: d.color, out: 'carta', hint, card: true };
  if (d.orienta === 'h') APAISADAS.add(k); else APAISADAS.delete(k);
  delete TIPO_DE_OTRA[k + '_h']; delete TIPO_DE_OTRA[k + '_v']; TIPO_DE_OTRA[otraPl(k)] = k;
  GROUP_OF[k] = 'especiales'; COMP_ICO[k] = d.icono;
  [BOARD_KINDS.otras, BOARD_KINDS.col].forEach(l => { if (!l.includes(k)) l.push(k); });
}
function quitaPropio(k) {
  delete TIPO_DE_OTRA[otraPl(k)]; APAISADAS.delete(k); delete CARD_TYPES[k]; delete KINDS[k]; delete GROUP_OF[k]; delete COMP_ICO[k];
  [BOARD_KINDS.otras, BOARD_KINDS.col].forEach(l => { const i = l.indexOf(k); if (i >= 0) l.splice(i, 1); });
}
const tiposPropios = () => Object.keys(CARD_TYPES).filter(propioDe);
// Tipo de una carta en la hoja de cálculo: los de casa y, si no, uno propio por su nombre
const tipoImportado = txt => IMPORT_TIPOS[normName(txt)] || tiposPropios().find(k => normName(CARD_TYPES[k].label) === normName(txt));

// ---------- el dibujo del marco ----------
const tpMezcla = (c, con, t) => '#' + [1, 3, 5].map(i => { const a = parseInt(c.slice(i, i + 2), 16), b = parseInt(con.slice(i, i + 2), 16); return Math.round(a + (b - a) * t).toString(16).padStart(2, '0'); }).join('');
const tpCapa = (n, x, y, w, h, p) => ({ rot: 0, opacity: 1, visible: true, locked: false, name: n, x, y, w, h, ...p });
class CaraPropia { // las mismas formas que la clase Cara de herramientas/marcos.py
  constructor(o, color) { this.o = o; [this.W, this.H] = o === 'h' ? [1122, 822] : [822, 1122]; this.color = color; this.huecos = []; this.dibujo = []; this.fondo = []; this.capas = []; }
  pon(s) { this.dibujo.push(s); }
  arte(x, y, w, h) {
    this.huecos.push([x, y, w, h]); this.pon(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="none" stroke="${TP_ORO}" stroke-width="3"/>`);
    this.fondo.push(tpCapa('Ilustración', x - 6, y - 6, w + 12, h + 12, { type: 'image', src: '{ilustracion}', fit: 'cover', posX: 50, posY: 50, scale: 1, hideMissing: false }));
  }
  panel(x, y, w, h) {
    const p = m => { const a = x + m, b = y + m, c = x + w - m, d = y + h - m, k = 18 - m * .4; return `M${a + k} ${b}H${c - k}L${c} ${b + k}V${d - k}L${c - k} ${d}H${a + k}L${a} ${d - k}V${b + k}Z`; };
    this.pon(`<path d="${p(0)}" fill="url(#papel)" stroke="${TP_ORO}" stroke-width="3"/><path d="${p(8)}" fill="none" stroke="${this.color}" stroke-opacity=".55" stroke-width="1.6"/>`);
    [[x + 15, y + 15], [x + w - 15, y + 15], [x + 15, y + h - 15], [x + w - 15, y + h - 15]].forEach(([a, b]) => this.pon(`<path d="M${a} ${b - 5}L${a + 5} ${b}L${a} ${b + 5}L${a - 5} ${b}Z" fill="${this.color}"/>`));
  }
  txt(n, text, x, y, w, h, size, base, p = {}) {
    this.capas.push(tpCapa(n, x, y, w, h, { type: 'text', text, font: 'Crimson Pro', weight: 400, italic: false, size, color: '#231f20', align: 'center', valign: 'baseline', lineHeight: 1.15, letterSpacing: 0, uppercase: false, autofit: false, paraSpacing: .35, shadow: '', base, ...p }));
  }
  ico(n, x, y, s, src, p = {}) { this.capas.push(tpCapa(n, x, y, s, s, { type: 'icon', src, glyph: '', color: '#1d1a17', repeat: '1', gap: 4, ...p })); }
  titulo(x, y, w, h = 72, size = 50) {
    const q = m => `M${x + 22 + m * .6} ${y + m}H${x + w - 22 - m * .6}L${x + w - m * 1.5} ${y + h / 2}L${x + w - 22 - m * .6} ${y + h - m}H${x + 22 + m * .6}L${x + m * 1.5} ${y + h / 2}Z`;
    this.pon(`<path d="${q(0)}" fill="url(#cinta)" stroke="${TP_ORO}" stroke-width="3"/><path d="${q(6)}" fill="none" stroke="${this.color}" stroke-opacity=".5" stroke-width="1.5"/>`);
    this.txt('Nombre', '{titulo}', x + 32, y, w - 64, h, size, +(h * .69).toFixed(1), { font: 'Teutonic', autofit: true, escX: 106 });
  }
  pestana(x, y, w, h) { this.pon(`<path d="M${x + 10} ${y}H${x + w - 10}L${x + w} ${y + h / 2}L${x + w - 10} ${y + h}H${x + 10}L${x} ${y + h / 2}Z" fill="${TP_CREMA}" stroke="${this.color}" stroke-width="3"/>`); }
  tipo(cx, y) { // icono de colección y, debajo, el nombre del tipo
    this.pon(`<circle cx="${cx}" cy="${y - 46}" r="42" fill="${TP_CREMA}" stroke="${TP_ORO}" stroke-width="4"/><circle cx="${cx}" cy="${y - 46}" r="36" fill="none" stroke="${this.color}" stroke-width="1.6"/>`);
    this.ico('Icono de colección', cx - 26, y - 72, 52, '{icono_set}');
    this.pestana(cx - 130, y, 260, 38); this.txt('Tipo de carta', '{tipo}', cx - 116, y, 232, 38, 22, 26.2, { weight: 700, uppercase: true, letterSpacing: .6, autofit: true });
  }
  placa(cx, cy, r, c) {
    const q = m => { const a = 9 - m, k = +(a * Math.SQRT1_2).toFixed(2); return a > 0 ? `M${cx - k} ${cy - r - k}A${a} ${a} 0 0 1 ${cx + k} ${cy - r - k}L${cx + r + k} ${cy - k}A${a} ${a} 0 0 1 ${cx + r + k} ${cy + k}L${cx + k} ${cy + r + k}A${a} ${a} 0 0 1 ${cx - k} ${cy + r + k}L${cx - r - k} ${cy + k}A${a} ${a} 0 0 1 ${cx - r - k} ${cy - k}Z` : ''; };
    this.pon(`<path d="${q(0)}" fill="${c.color}" stroke="${TP_ORO}" stroke-width="3"/><path d="${q(7)}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.5"/>`);
    const s = Math.round(r * .93), blanco = { font: 'Belgrano', color: '#fffaf0', stroke: '#1b1718', strokeWidth: 5, glyphScale: .62, glyphRaise: .42 };
    this.txt(c.nombre, `{${c.k}}`, cx - r, +(cy - s * .75).toFixed(1), 2 * r, +(s * 1.5).toFixed(1), s, +(s * 1.103).toFixed(1), { ...blanco, autofit: true });
    if (c.icono) {
      const y = cy + r - 2; this.pon(`<circle cx="${cx}" cy="${y}" r="17" fill="${TP_CREMA}" stroke="${TP_ORO}" stroke-width="2"/>`);
      this.txt(`${c.nombre}: icono`, `[${c.icono}]`, cx - 17, y - 17, 34, 34, 23, 0, { valign: 'middle', color: c.color, lineHeight: 1 });
    } else {
      const w = Math.min(2 * r + 16, 116), y = cy + r - 8; this.pestana(cx - w / 2, y, w, 24);
      this.txt(`${c.nombre}: nombre`, c.nombre, cx - w / 2 + 10, y, w - 20, 24, 15.5, 17, { weight: 700, autofit: true, minSize: 8 });
    }
  }
  pie() {
    const y = this.H - 73, W = this.W, b = { color: '#ffffff', weight: 600 };
    this.txt('Autor', 'Ilus.: {ilustrador}', 66, y, 270, 30, 18, 20, { ...b, align: 'left', autofit: true }); this.txt('Copyright', '{copyright}', W / 2 - 80, y, 210, 30, 18, 20, { ...b, autofit: true });
    this.txt('Nº en la colección', '{posicion}', W - 242, y, 96, 30, 18, 20, b); this.ico('Icono de escenario', W - 138, y + 1, 26, '{icono_escenario}', { tint: '#ffffff' });
    this.txt('Nº único', '{numero}{cara}', W - 106, y, 56, 30, 18, 20, { ...b, align: 'left' });
  }
  svg() {
    const { W, H, color: c } = this, borde = `M0 0H${W}V${H}H0Z` + this.huecos.map(([x, y, w, h]) => `M${x + 10} ${y}h${w - 20}q10 0 10 10v${h - 20}q0 10 -10 10h${20 - w}q-10 0 -10 -10v${20 - h}q0 -10 10 -10Z`).join('');
    const g = (id, x, y, ps) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x}" y2="${y}">${ps.map(([o, s]) => `<stop offset="${o}" stop-color="${s}"/>`).join('')}</linearGradient>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${g('fondo', 1, 1, [[0, tpMezcla(c, '#ffffff', .1)], [.5, tpMezcla(c, '#000000', .18)], [1, tpMezcla(c, '#000000', .42)]])}${g('papel', 0, 1, [[0, '#f6eedb'], [1, '#e9dbbb']])}${g('cinta', 0, 1, [[0, '#fbf5e6'], [1, tpMezcla('#e6d5af', c, .12)]])}` +
      `<pattern id="trama" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M12 2L22 12L12 22L2 12Z" fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="1.5"/></pattern></defs><path fill="url(#fondo)" fill-rule="evenodd" d="${borde}"/><path fill="url(#trama)" fill-rule="evenodd" d="${borde}"/>` +
      `<rect x="46" y="46" width="${W - 92}" height="${H - 92}" rx="16" fill="none" stroke="${TP_ORO}" stroke-opacity=".55" stroke-width="1.8"/>${this.dibujo.join('')}</svg>`;
  }
}
// Coloca todo según la composición elegida: el dibujo y las capas salen del mismo sitio y siempre coinciden
function caraPropia(def, o) {
  const c = new CaraPropia(o, def.color), v = o === 'v', cifras = def.campos.filter(x => x.clase === 'cifra'), n = cifras.length;
  const cuerpo = (x, y, w, fin) => {
    c.txt('Rasgos', '{rasgos}', x + 20, y, w - 40, 42, 29.5, 31, { weight: 700, italic: true, autofit: true });
    const ls = def.campos.filter(f => f.clase === 'linea').map(f => `[si:${f.k}]**${f.nombre}:** {${f.k}}`), ps = def.campos.filter(f => f.clase === 'parrafo').map(f => `[si:${f.k}]**${f.nombre}.** {${f.k}}`);
    c.txt('Texto', [...ls, '{texto}', ...ps, '>{ambientacion}'].join('\n'), x, y + 40, w, fin - y - 40, 33.4, 33.4, { align: 'left', lineHeight: 1.02, paraSpacing: .27, autofit: true, minSize: 16, flavorSize: .92 });
  };
  const fila = (cx, cy, ancho) => { const paso = Math.min(140, ancho / Math.max(n, 1)), r = Math.min(54, Math.floor(paso * .4)); cifras.forEach((f, i) => c.placa(cx + (i - (n - 1) / 2) * paso, cy, r, f)); };
  const lados = (x1, x2, y, paso, porLado) => cifras.forEach((f, i) => c.placa(i < porLado ? x1 : x2, y + (i % porLado) * paso, 46, f)); // a los lados de la ilustración
  if (def.base === 'arriba') {
    if (v) { c.arte(56, 56, 710, 540); c.panel(56, 572, 710, 468); lados(126, 696, 128, 138, 3); c.tipo(411, 606); c.titulo(78, 652, 666); cuerpo(86, 728, 650, 1026); }
    else { c.arte(56, 56, 460, 682); c.panel(500, 56, 566, 682); lados(126, 432, 128, 138, 3); c.tipo(783, 146); c.titulo(522, 194, 522, 72, 46); cuerpo(530, 270, 506, 722); }
  } else if (def.base === 'abajo') {
    const y = n ? 176 : 84, t = n ? 262 : 128;
    if (v) { c.arte(56, 566, 710, 474); c.panel(56, y, 710, 588 - y); if (n) fila(411, 182, 690); c.titulo(78, 44, 666); c.tipo(411, 634); cuerpo(86, t, 650, 536); }
    else { c.arte(600, 128, 466, 610); c.panel(56, y, 566, 738 - y); if (n) fila(339, 182, 540); c.titulo(78, 44, 966); c.tipo(833, 692); cuerpo(86, t, 506, 722); }
  } else if (def.base === 'entera') {
    if (v) { c.arte(56, 56, 710, 984); c.panel(56, 676, 710, 364); lados(126, 696, 216, 138, 3); c.titulo(78, 72, 666); c.tipo(411, 712); cuerpo(86, 756, 650, 1026); }
    else { c.arte(56, 56, 1010, 682); c.panel(56, 438, 1010, 300); cifras.forEach((f, i) => c.placa(i < 3 ? 126 + i * 122 : 996 - (i - 3) * 122, 226, 46, f)); c.titulo(78, 72, 966); c.tipo(561, 474); cuerpo(86, 518, 950, 724); }
  } else {
    const t = n ? 392 : 250;
    if (v) { c.panel(56, 84, 710, 956); c.titulo(78, 44, 666); c.tipo(411, 208); if (n) fila(411, 312, 660); cuerpo(86, t, 650, 1026); }
    else { c.panel(56, 84, 1010, 654); c.titulo(78, 44, 966); c.tipo(561, 208); if (n) fila(561, 312, 900); cuerpo(86, t, 950, 724); }
  }
  c.pie(); return c;
}
// Pieza «propio_…_v»: el marco de un tipo propio, dibujado al pedirlo
const TP_SVG = new Map();
function marcoPropio(nombre) {
  if (TP_SVG.has(nombre)) return TP_SVG.get(nombre);
  const m = /^(propio_[a-z0-9]+-[0-9a-f]+)_([vh])$/.exec(nombre), d = m && TP_MARCOS.get(m[1]); if (!d) return null;
  const u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(caraPropia(d, m[2]).svg()); TP_SVG.set(nombre, u); return u;
}

// ---------- la plantilla ----------
const tpEjemplo = c => c.clase === 'cifra' ? '3' : c.clase === 'linea' ? 'dato' : 'Texto de este apartado.';
function plantillaPropia(def, o) {
  const c = caraPropia(def, o), H = { rot: 0, opacity: 1, visible: true, locked: true, type: 'image', x: 0, y: 0, w: c.W, h: c.H, fit: 'stretch', posX: 50, posY: 50, scale: 1 };
  TP_MARCOS.set(tpMarca(def), def);
  return {
    name: def.nombre + (o === def.orienta ? '' : o === 'h' ? ' (horizontal)' : ' (vertical)'), size: { w: c.W, h: c.H, bleed: 36 }, propio: clone(def),
    faces: [{ name: 'Anverso', nodes: [...c.fondo, { ...H, name: 'Marco', src: '{marco}', hideMissing: true }, ...c.capas].map((n, i) => ({ id: 'a' + (i + 1), ...n })) }, { name: 'Reverso', nodes: [{ id: 'b1', ...H, name: 'Trasera', src: '{trasera}', hideMissing: false }] }],
    defaults: { copyright: '© 2026 Tu nombre', posicion: '', numero: '1', copias: '1', icono_escenario: 'Icono escenario', icono_set: 'Icono conjunto', ilustrador: 'Nombre', ilustracion: '', trasera: `${def.trasera}_${o}`, tipo: def.nombre, titulo: 'Nombre de la carta', rasgos: 'Rasgo.', texto: 'Texto de reglas de la carta.', ambientacion: 'Frase de ambientación.', marco: `${tpMarca(def)}_${o}`, ...Object.fromEntries(def.campos.map(f => [f.k, tpEjemplo(f)])) },
  };
}
// La misma plantilla con la definición nueva. rehacer = volver a colocar las capas (se pierde lo movido a mano)
function plantillaAlDia(antes, def, o, rehacer) {
  const nueva = plantillaPropia(def, o), viejo = antes.propio, d = clone(antes.defaults);
  (viejo?.campos || []).forEach(c => { if (!def.campos.some(x => x.k === c.k)) delete d[c.k]; });
  const suya = d.tipo && d.tipo !== viejo?.nombre ? d.tipo : def.nombre;
  return { ...antes, name: antes.name.startsWith(viejo?.nombre) ? def.nombre + antes.name.slice(viejo.nombre.length) : antes.name, propio: clone(def), faces: rehacer ? nueva.faces : antes.faces,
    defaults: { ...nueva.defaults, ...d, marco: nueva.defaults.marco, trasera: def.trasera !== viejo?.trasera ? nueva.defaults.trasera : d.trasera, tipo: suya } };
}
const tpMovida = pl => { const d = propioLimpio(pl.propio); return !d || !igualCapas(pl.faces, plantillaPropia(d, orientacion(pl)).faces); };

// ---------- ventana «Tipo de carta» (MakeCard) ----------
let TP_ED = null;
function editorTipo(kind) {
  if (!SERVER) return alert('Abre el programa con Iniciar para poder guardar tipos.');
  const viejo = kind && propioDe(kind), ids = kind ? [kind, otraPl(kind)] : [];
  if (ids.some(id => P.tipos[id] && LIB[id] && sinGuardarPl(id))) return modal('Hay cambios sin guardar', '<p>Guarda la plantilla o descarta los cambios antes de cambiar el tipo.</p>');
  TP_ED = viejo ? clone(viejo) : { id: '', nombre: '', color: '#2f6a6e', icono: '●', base: 'arriba', orienta: 'v', trasera: 'trasera_escenario', campos: [{ k: '', nombre: 'Fuerza', clase: 'cifra', icono: 'fuerza', color: TP_COLORES[0] }, { k: '', nombre: 'Alcance', clase: 'linea' }] };
  const op = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const m = modal(viejo ? `Cambiar el tipo «${viejo.nombre}»` : 'Nuevo tipo de carta', `<div class="tped"><div class="tpform">
    <div class="row"><label class="crece">Nombre<input data-t="nombre" maxlength="32" placeholder="Hechizo, Nave, Vehículo…" value="${esc(TP_ED.nombre)}"></label><label>Color<input type="color" data-t="color" value="${TP_ED.color}"></label><label>Símbolo del botón<select data-t="icono">${TP_ICONOS.map(i => `<option ${i === TP_ED.icono ? 'selected' : ''}>${i}</option>`).join('')}</select></label></div>
    <div class="row"><label class="crece">Composición<select data-t="base">${op(TP_BASES, TP_ED.base)}</select></label><label>Al crear una carta<select data-t="orienta" ${viejo ? 'disabled title="Se elige al crear el tipo. Cada carta puede ir en vertical o en horizontal"' : ''}>${op({ v: 'Vertical', h: 'Horizontal' }, TP_ED.orienta)}</select></label><label>Reverso<select data-t="trasera">${op(TP_TRASERAS, TP_ED.trasera)}</select></label></div>
    <h4>Campos</h4><p class="suave">Todas las cartas llevan nombre, rasgos, texto, ambientación e ilustración. Añade aquí lo que necesite tu juego.</p>
    <div class="tpcampos"></div><div class="row">${Object.entries(TP_CLASES).map(([k, t]) => `<button data-mas="${k}">+ ${esc(t)}</button>`).join('')}</div>
    <p class="tpaviso" role="alert"></p><div class="row"><button class="primary" data-ok>${viejo ? 'Guardar los cambios' : 'Crear el tipo'}</button></div></div><div class="tpvista" aria-label="Vista previa"></div></div>`);
  m.querySelector('.mbox').classList.add('plancha');
  const caja = m.querySelector('.tpcampos'), aviso = t => { m.querySelector('.tpaviso').textContent = t; };
  const lista = () => {
    caja.innerHTML = TP_ED.campos.map((c, i) => `<div class="tpcampo" data-i="${i}"><input data-c="nombre" maxlength="32" aria-label="Nombre del campo" value="${esc(c.nombre)}"><select data-c="clase" aria-label="Cómo se ve">${op(TP_CLASES, c.clase)}</select>${c.clase === 'cifra' ? `<select data-c="icono" aria-label="Icono"><option value="">Sin icono: el nombre</option>${Object.keys(GLYPHS).map(g => `<option value="${g}" ${g === c.icono ? 'selected' : ''}>${esc(GLYPH_LBL[g] || g)}</option>`).join('')}</select><input type="color" data-c="color" aria-label="Color de la placa" value="${c.color}">` : ''}<span class="crece"></span><button data-sube title="Subir" ${i ? '' : 'disabled'}>↑</button><button data-quita title="Quitar" class="danger">✕</button></div>`).join('') || '<p class="suave">Sin campos propios.</p>';
  };
  const def = () => { // la definición tal como está en la ventana, con las claves puestas
    const usadas = new Set(TP_ED.campos.map(c => c.k).filter(Boolean));
    const campos = TP_ED.campos.filter(c => tpNombre(c.nombre)).map(c => { const k = c.k || tpClave(c.nombre, usadas); usadas.add(k); return { ...c, k }; });
    return propioLimpio({ ...TP_ED, id: TP_ED.id || 'propio_prueba', nombre: tpNombre(TP_ED.nombre) || 'Tipo nuevo', campos });
  };
  const vista = () => {
    const d = def(); m.querySelector('.tpvista').innerHTML = [d.orienta, d.orienta === 'v' ? 'h' : 'v'].map(o => { const pl = plantillaPropia(d, o), S = pl.size, z = 300 / Math.max(S.w, S.h); const ctx = { faces: pl.faces, data: pl.defaults, faceData: [pl.defaults, pl.defaults], size: S };
      return `<div style="width:${Math.round(S.w * z)}px;height:${Math.round(S.h * z)}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${z});transform-origin:0 0;pointer-events:none">${conMarcoClaro(() => cardHTML(ctx, 0))}</div></div>`; }).join('');
    m.querySelectorAll('.tpvista .card').forEach(autofit);
  };
  let espera; const luego = () => { clearTimeout(espera); espera = setTimeout(vista, 120); };
  m.querySelector('.tpform').oninput = e => {
    const t = e.target, i = t.closest('[data-i]')?.dataset.i; aviso('');
    if (t.dataset.t) TP_ED[t.dataset.t] = t.value;
    else if (t.dataset.c) {
      const c = TP_ED.campos[i]; if (t.dataset.c === 'clase' && t.value === 'cifra' && cifrasTP() >= TP_MAX_CIFRAS) { t.value = c.clase; return aviso(`Caben ${TP_MAX_CIFRAS} cifras como mucho.`); }
      c[t.dataset.c] = t.value; if (t.dataset.c === 'clase') { if (t.value === 'cifra') { c.icono ||= ''; c.color ||= TP_COLORES[cifrasTP() - 1]; } lista(); }
    }
    luego();
  };
  m.querySelector('.tpform').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const i = +b.closest('[data-i]')?.dataset.i, cs = TP_ED.campos; aviso('');
    if (b.dataset.ok != null) { if (!tpNombre(TP_ED.nombre)) { m.querySelector('[data-t="nombre"]').focus(); return aviso('Escribe el nombre del tipo.'); } b.disabled = true; const mal = await guardaTipo(def(), viejo); if (mal) { b.disabled = false; aviso(mal); } return; }
    if (b.dataset.mas) {
      if (cs.length >= TP_MAX) return aviso(`Caben ${TP_MAX} campos como mucho.`);
      if (b.dataset.mas === 'cifra' && cifrasTP() >= TP_MAX_CIFRAS) return aviso(`Caben ${TP_MAX_CIFRAS} cifras como mucho.`);
      cs.push({ k: '', nombre: `Campo ${cs.length + 1}`, clase: b.dataset.mas, ...(b.dataset.mas === 'cifra' ? { icono: '', color: TP_COLORES[cifrasTP()] } : {}) }); lista(); const x = caja.lastElementChild.querySelector('input'); x.focus(); x.select();
    }
    if (b.dataset.sube != null) { [cs[i - 1], cs[i]] = [cs[i], cs[i - 1]]; lista(); }
    if (b.dataset.quita != null) { cs.splice(i, 1); lista(); }
    luego();
  };
  lista(); vista(); m.querySelector('[data-t="nombre"]').focus();
}
const cifrasTP = () => TP_ED.campos.filter(c => c.clase === 'cifra').length;
// Mientras se elige el color no se pinta el tema: cada cambio tardaría. El marco sale con el dibujo liso
let TP_CLARO = false;
function conMarcoClaro(f) { TP_CLARO = true; try { return f(); } finally { TP_CLARO = false; } }

// Guarda el tipo en la biblioteca. Devuelve un texto si algo no va bien
async function guardaTipo(def, viejo) {
  const otro = Object.keys(CARD_TYPES).find(k => k !== viejo?.id && normName(CARD_TYPES[k].label) === normName(def.nombre)); if (otro) return `Ya hay un tipo que se llama «${CARD_TYPES[otro].label}». Pon otro nombre.`;
  const cambios = [];
  if (!viejo) {
    def.id = 'propio_' + (quitaAcentos(def.nombre).replace(/[^a-z0-9]+/g, '').slice(0, 30) || 'tipo') + Date.now().toString(36);
    cambios.push([def.id, plantillaPropia(def, def.orienta)], [def.id + (def.orienta === 'v' ? '_h' : '_v'), plantillaPropia(def, def.orienta === 'v' ? 'h' : 'v')]);
  } else {
    const suyas = [def.id, otraPl(def.id), ...miasDe(def.id)].filter(id => P.tipos[id]), sin = suyas.find(sinGuardarPl);
    if (sin && LIB[sin]) return `La plantilla «${nombrePl(sin)}» tiene cambios sin guardar. Guárdala o descártalos antes.`;
    const forma = d => JSON.stringify([d.base, d.campos.map(c => [c.k, c.clase, c.nombre, !!c.icono])]), otraForma = forma(def) !== forma(viejo), movidas = suyas.filter(id => tpMovida(P.tipos[id].props));
    if (otraForma && movidas.length && !confirm(`Has colocado capas a mano en ${movidas.map(id => `«${nombrePl(id)}»`).join(', ')}. Al cambiar la composición o los campos se vuelven a colocar todas. Lo que hay ahora queda guardado en «Versiones». ¿Seguir?`)) return 'No se ha cambiado nada.';
    suyas.forEach(id => { const pl = P.tipos[id].props; cambios.push([id, plantillaAlDia(pl, def, orientacion(pl), otraForma || !movidas.includes(id))]); });
  }
  for (const [id, plantilla] of cambios) {
    const r = await guardarEnBiblioteca({ id, tipo: def.id, ...(LIB[id] ? { base: LIB[id].modificada ?? null } : {}), plantilla }); if (!r.ok) return 'No se pudo guardar: ' + r.error;
  }
  registraPropios(); cambios.forEach(([id]) => { P.tipos[id] = buildTipo(id); }); registraPropios();
  $('#modal').style.display = 'none'; lastSnap = snapshot(); abrirPlantilla(def.id, true);
  status(viejo ? `Tipo «${def.nombre}» cambiado. Los proyectos que lo usan te avisarán.` : `Creado el tipo «${def.nombre}». En EscCard está en la pestaña «Historia y otras».`); return '';
}
async function borraTipo(kind) {
  const suyas = [kind, otraPl(kind), ...miasDe(kind)].filter(id => LIB[id]), mias = suyas.length - [kind, otraPl(kind)].filter(id => LIB[id]).length;
  if (!confirm(`¿Borrar el tipo «${CARD_TYPES[kind].label}»${mias ? ` y ${mias === 1 ? 'la plantilla que hiciste' : `las ${mias} plantillas que hiciste`} con él` : ''}? Los proyectos que lo usan conservan su copia. La última versión queda guardada por si la necesitas.`)) return;
  for (const id of suyas) { const r = await postJSON('api/plantilla-borrar', { id }); if (!r.ok) return modal('No se pudo borrar', esc(r.error)); delete LIB[id]; delete P.tipos[id]; }
  delete P.tipos[otraPl(kind)]; delete P.tipos[kind]; registraPropios(); history = []; future = []; lastSnap = snapshot(); abrirPlantilla('peligro', true); status('Tipo borrado');
}
// Un tipo en un archivo: sus dos plantillas juntas
async function cargaTipo(d) {
  const def = propioLimpio(d.plantilla.propio), otra = d.otra && propioLimpio(d.otra.propio)?.id === def?.id && Array.isArray(d.otra.faces) ? d.otra : null;
  if (!def) return modal('No se pudo cargar', '<p>El tipo de carta de ese archivo no es válido.</p>');
  const k = def.id, ya = CARD_TYPES[k];
  if (ya && !confirm(`Ya tienes el tipo «${ya.label}». ¿Sustituirlo por el del archivo? El que tienes queda en «Versiones».`)) return;
  if (!ya && Object.values(CARD_TYPES).some(t => normName(t.label) === normName(def.nombre))) return modal('No se pudo cargar', `<p>Ya tienes otro tipo que se llama «${esc(def.nombre)}». Cámbiale el nombre antes de cargar este.</p>`);
  const id2 = k + (def.orienta === 'h' ? '_v' : '_h');
  for (const [id, plantilla] of [[k, d.plantilla], [id2, otra || plantillaPropia(def, def.orienta === 'h' ? 'v' : 'h')]]) { const r = await guardarEnBiblioteca({ id, tipo: k, plantilla }); if (!r.ok) return modal('No se pudo cargar', esc(r.error)); }
  registraPropios(); [k, id2].forEach(id => { P.tipos[id] = buildTipo(id); }); registraPropios(); lastSnap = snapshot(); abrirPlantilla(k, true); status(`Cargado el tipo «${def.nombre}»`);
}
