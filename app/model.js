// Modelo: un tipo de nodo por cada tipo de carta, más Colección y los nodos de grupo («Amenaza y Objetivo», «Lugares»…).
// La FICHA DE ESCENARIO es la raíz: icono de escenario, numeración y total de cartas.
// La maquetación de cada tipo (capas de anverso y reverso) se guarda una sola vez en P.tipos[id de plantilla].

// Tipos de carta. sufijo = añade «a»/«b» al número único (texto en las dos caras) · inv = carta de jugador: lleva clase,
// iconos de talento… · marco / marco_b = pieza automática según {clase} (sin la orientación, que se añade sola)
const CARD_TYPES = {
  referencia: { label: 'Ficha de escenario', color: '#7a6a4a', sufijo: true, hint: 'Raíz del escenario: icono, copyright y numeración. Reúne las demás cartas y cuenta el total. Su carta: dificultad y efecto de las fichas.' },
  amenaza: { label: 'Amenaza', color: '#8a2f2f', sufijo: true, avance: true, hint: 'Lo que avanza en contra de los jugadores. Se encadena en la pestaña «Amenaza y Objetivo».' },
  objetivo: { label: 'Objetivo', color: '#2f5f86', sufijo: true, avance: true, hint: 'Lo que tienen que conseguir los jugadores. Se encadena en la pestaña «Amenaza y Objetivo».' },
  lugar: { label: 'Lugar', color: '#3c6e3c', hint: 'Anverso sin revelar y reverso revelado. Se crea y se conecta en la pestaña «Lugares».' },
  peligro: { label: 'Peligro', color: '#5b3c6e', hint: 'Carta del mazo de escenario: algo malo que les pasa a los jugadores.' },
  adversario: { label: 'Adversario', color: '#6e3c3c', hint: 'Combate, vida y evitar; hasta 3 iconos de daño y 3 de miedo.' },
  adversario_unico: { label: 'Adversario único', color: '#8a4a22', hint: 'Como Adversario, con nombre propio (estrella) y subtítulo.' },
  // personaje u objeto que se encuentra durante el escenario. reversos = el «Tipo de reverso» se elige entre REVERSOS
  apoyo_historia: { label: 'Apoyo Historia', color: '#2f5a8a', inv: true, reversos: true, marco: d => 'apoyo_historia_' + d._cl, hint: 'Personaje u objeto que se encuentra durante la historia y ayuda a los jugadores. Reverso: trasera de escenario o de jugador, Adversario único, Peligro o Historia.' },
  defecto: { label: 'Defecto', color: '#4a4a52', inv: true, hint: 'Defecto con forma de Peligro. Va en el mazo de un jugador.' },
  objeto: { label: 'Objeto', color: '#2f5a8a', inv: true, marco: d => 'objeto_' + d._cl, hint: 'Carta de jugador que se queda en la mesa: coste, iconos, ranuras y, si quieres, salud y ánimo (aliados).' },
  accion: { label: 'Acción', color: '#8a6a2f', inv: true, marco: d => 'accion_' + d._cl, hint: 'Carta de jugador que se usa y se descarta: coste e iconos.' },
  talento: { label: 'Talento', color: '#6e5a2f', inv: true, marco: d => 'talento_' + d._cl, hint: 'Carta de jugador para las pruebas: solo iconos, sin coste.' },
  personaje: { label: 'Personaje', color: '#7a2f4a', inv: true, marco: d => 'personaje_' + d._cl, marco_b: d => 'personaje_reverso_' + d._cl, hint: 'La carta del personaje: atributos, salud, ánimo y capacidad; en el reverso, construcción del mazo e historia.' },
  defecto_objeto: { label: 'Defecto (objeto)', color: '#4a4a52', inv: true, hint: 'Defecto con forma de Objeto.' },
  defecto_accion: { label: 'Defecto (acción)', color: '#4a4a52', inv: true, hint: 'Defecto con forma de Acción.' },
  defecto_talento: { label: 'Defecto (talento)', color: '#4a4a52', inv: true, hint: 'Defecto con forma de Talento.' },
  defecto_adversario: { label: 'Defecto (adversario)', color: '#4a4a52', inv: true, hint: 'Defecto con forma de Adversario.' },
  relato: { label: 'Historia', color: '#6b5a86', sufijo: true, hint: 'Carta de texto para contar la historia, por las dos caras. Su reverso es también el que usan otras cartas con «Tipo de reverso: Historia».' },
  // pestaña «Otras»: el anverso y el reverso se eligen en cada carta (campos cara_a y cara_b, ver CARAS)
  especial: { label: 'Carta especial', color: '#2f6a6e', sufijo: true, hint: 'Carta con el anverso y el reverso a elegir. Por defecto, texto libre en las dos caras.' },
};

// ---- orientación ----
// Cada tipo tiene dos plantillas oficiales: la suya de siempre (id = tipo) y la de la otra orientación (id = tipo + «_h» o «_v»).
const APAISADAS = new Set(['amenaza', 'objetivo']); // estos dos son horizontales por defecto; los demás, verticales
const otraPl = kind => kind + (APAISADAS.has(kind) ? '_v' : '_h');
const TIPO_DE_OTRA = Object.fromEntries(Object.keys(CARD_TYPES).map(k => [otraPl(k), k]));
const baseDe = id => CARD_TYPES[id] ? id : TIPO_DE_OTRA[id] || null; // tipo de una plantilla oficial; null si no es oficial
const esOficial = id => !!baseDe(id);
const orientacion = props => { const S = sizeOf(props); return S.w > S.h ? 'h' : 'v'; };
const oficialEn = (kind, o) => (APAISADAS.has(kind) ? 'h' : 'v') === o ? kind : otraPl(kind);
// Los marcos y las traseras acaban en «_v» o «_h»: la misma pieza en la otra orientación
const girada = (pieza, o) => String(pieza || '').replace(/_[vh]$/, '_' + o);

// Clases de las cartas de jugador: nombre en la carta → clave de las piezas (objeto_guerrero_v, coste_guerrero…)
const CLASES = { 'Guerrero': 'guerrero', 'Erudito': 'erudito', 'Pícaro': 'picaro', 'Mago': 'mago', 'Explorador': 'explorador', 'Neutral': 'neutral', 'Multiclase': 'multiclase', 'Especialista': 'especialista' };
const RANURAS = { 'Mano': 'ranura_mano', 'Dos manos': 'ranura_manos', 'Magia': 'ranura_magia', 'Dos magias': 'ranura_magias', 'Aliado': 'ranura_aliado', 'Cuerpo': 'ranura_cuerpo', 'Accesorio': 'ranura_accesorio', 'Amuleto': 'ranura_amuleto', 'Cabeza': 'ranura_cabeza', 'Pie': 'ranura_pie', 'Máscara': 'ranura_mascara', 'En blanco': 'ranura_vacia' };
const HAB_COLOR = { mente: '#235a8c', saber: '#6a3d86', fuerza: '#9b2a26', destreza: '#2f7a3a', comodin: '#5b4a2c' };
// Campos que se eligen de una lista (en vez de escribirlos)
const FIELD_OPTS = { reverso: ['Trasera', 'Historia'], clase: Object.keys(CLASES), nivel: ['', '0', '1', '2', '3', '4', '5'], ranura: ['', ...Object.keys(RANURAS)], ranura2: ['', ...Object.keys(RANURAS)], unico: ['', 'unico'] };
// Campos que se pueden dejar vacíos a propósito (sin nivel, sin iconos, sin ranura…): vacío no vuelve al valor de ejemplo
const VACIABLE = /^(nivel|iconos|ranura2?|unico)(_b)?$/;
// también los campos de los tipos propios y, en un Apoyo Historia, los que no tiene un objeto
const vaciable = (k, kind) => HERO || VACIABLE.test(k) || !!campoPropio(kind, k) || kind === 'apoyo_historia' && /^(subtitulo|salud|animo|coste)$/.test(k);
const quitaAcentos = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Datos automáticos: cinta del subtítulo y, en las cartas de jugador, marco, círculo de coste, cajas de iconos, ranuras, salud/animo, estrella de único
function autoInv(card, d, o = 'v') {
  const ct = CARD_TYPES[card.kind]; if (!ct) return;
  const own = card.props ? datosFamilia(card) : {};
  if (card.props?.deInv) { d.nivel = ''; if (!own.clase) d.clase = claseDeInv(card.props.deInv); } // cartas propias de un personaje: sin nivel y, si no se dice otra, de su clase
  d.cinta_sub = d.subtitulo ? 'cinta_subtitulo' : '';
  if (!ct.inv) return;
  d._cl = CLASES[d.clase] || 'neutral';
  const deb = /^defecto/.test(card.kind);
  if (ct.marco && !own.marco) d.marco = ct.marco(d) + '_' + o;
  if (ct.marco_b && !own.marco_b) d.marco_b = ct.marco_b(d) + '_' + o;
  d.estrella = d.unico ? '[unico]' : '';
  if (!own.coste_img) d.coste_img = 'coste_' + (deb ? 'defecto' : d._cl);
  if (!own.nivel_img) d.nivel_img = !deb && d.nivel !== '' && d.nivel != null ? 'nivel_' + d.nivel : '';
  const habs = quitaAcentos(d.iconos).split(/[\s,;]+/).filter(h => HAB_COLOR[h]).slice(0, 5);
  for (let i = 0; i < 5; i++) { const h = habs[i]; d['hab' + (i + 1)] = h ? `[c=${habColor(h)}][${h}][/c]` : ''; d['caja' + (i + 1)] = h ? `caja_${deb ? 'defecto' : d._cl}` : ''; }
  d.ranura_img = RANURAS[d.ranura] || ''; d.ranura2_img = RANURAS[d.ranura2] || '';
  d.salud_img = d.salud && card.kind !== 'personaje' ? 'salud' : ''; d.animo_img = d.animo && card.kind !== 'personaje' ? 'animo' : '';
}
const INV_AUTO = ['_cl', 'estrella', 'cinta_sub', 'coste_img', 'nivel_img', 'ranura_img', 'ranura2_img', 'salud_img', 'animo_img', ...[1, 2, 3, 4, 5].flatMap(i => ['hab' + i, 'caja' + i])];
const isCard = n => !!(n && CARD_TYPES[n.kind]);
const KINDS = {
  ...Object.fromEntries(Object.entries(CARD_TYPES).map(([k, t]) => [k, { label: t.label, color: t.color, out: 'carta', hint: t.hint, card: true }])),
  coleccion: { label: 'Colección', color: '#86742a', out: 'coleccion', tab: 'col', hint: 'Subgrupo de cartas del escenario con su icono (negro). Engancha a su izquierda nodos de Amenaza y Objetivo, Lugares, Peligros…: sus cartas son de esta colección. Da la numeración 1/4, 2/4… Doble clic: su pestaña.' },
  avance: { label: 'Amenaza y Objetivo', color: '#5d4a8a', out: 'carta', group: true, tab: 'avance', hint: 'Todas las Amenazas y todos los Objetivos. Se crean y se encadenan en la pestaña «Amenaza y Objetivo».' },
  lugares: { label: 'Lugares', color: '#2f6e4a', out: 'carta', group: true, tab: 'mapa', hint: 'Todos los Lugares. Se crean, se definen y se conectan en la pestaña «Lugares».' },
  peligros: { label: 'Peligros', color: '#5b3c6e', out: 'carta', group: true, tab: 'peligros', hint: 'Todos los Peligros, de cualquier colección. Se crean y se ven juntos en la pestaña «Peligros».' },
  adversarios: { label: 'Adversarios', color: '#6e3c3c', out: 'carta', group: true, tab: 'adversarios', hint: 'Todos los Adversarios y Adversarios únicos. Se crean y se ven juntos en la pestaña «Adversarios».' },
  apoyos: { label: 'Apoyos Historia', color: '#2f5a8a', out: 'carta', group: true, tab: 'apoyos', hint: 'Personajes y objetos que se encuentran durante la historia y ayudan a los jugadores. Se crean en la pestaña «Ap. Historia».' },
  defectos: { label: 'Defectos', color: '#4a4a52', out: 'carta', group: true, tab: 'defectos', hint: 'Todos los Defectos: Peligro, Objeto, Acción, Talento y Adversario. Se crean y se ven juntos en la pestaña «Defectos».' },
  personajes: { label: 'Personajes', color: '#7a2f4a', out: 'carta', group: true, tab: 'personajes', hint: 'Cartas de jugador: Personaje, Objeto, Acción y Talento (los defectos van en la pestaña «Defectos»). Se crean en la pestaña «Personajes».' },
  especiales: { label: 'Historia y otras', color: '#2f6a6e', out: 'carta', group: true, tab: 'otras', hint: 'Cartas de Historia y cartas especiales con cualquier combinación de anverso y reverso. Se crean en la pestaña «Historia y otras».' },
};
const TAB_LBL = { nodos: 'Nodos', avance: 'Amenaza y Objetivo', mapa: 'Lugares', peligros: 'Peligros', adversarios: 'Adversarios', apoyos: 'Ap. Historia', defectos: 'Defectos', personajes: 'Personajes', otras: 'Historia y otras' };
// Grupos básicos (a la derecha de la Ficha de escenario) y qué cartas acepta cada grupo de enganche
const GROUP_KINDS = ['avance', 'lugares', 'peligros', 'adversarios', 'apoyos', 'defectos', 'personajes', 'especiales'];
const GROUP_ACCEPTS = {};
const GROUP_FOR = {};
const isLinkGroup = n => false;
// Cartas que viven en una pestaña (no salen en el grafo general; las representa su nodo de grupo)
const GROUP_OF = { amenaza: 'avance', objetivo: 'avance', lugar: 'lugares', peligro: 'peligros', adversario: 'adversarios', adversario_unico: 'adversarios', apoyo_historia: 'apoyos', defecto: 'defectos', objeto: 'personajes', accion: 'personajes', talento: 'personajes', personaje: 'personajes', defecto_objeto: 'defectos', defecto_accion: 'defectos', defecto_talento: 'defectos', defecto_adversario: 'defectos', relato: 'especiales', especial: 'especiales' };
const grupoKind = c => GROUP_OF[c.kind];
const isGroup = n => !!(n && KINDS[n.kind]?.group);
const PORT_LBL = { coleccion: 'Colección', cartas: 'Cartas', colecciones: 'Colecciones' };
// Símbolos de lugar (piezas de la carpeta piezas/)
const SIMBOLOS = ['Círculo', 'Cuadrado', 'Triángulo', 'Rombo', 'Cruz', 'Luna', 'Estrella', 'Corazón', 'Hexágono', 'Gota', 'Flecha', 'Reloj', 'Onda', 'Anillo', 'Trébol'];
const MAX_CON = 6;

function newGNode(kind, x, y, props = {}) {
  let base;
  if (CARD_TYPES[kind]) base = { data: {} };
  else base = {
    coleccion: () => ({ nombre: 'Colección', icono: '' }),
    avance: () => ({ nombre: 'Amenaza y Objetivo' }),
    lugares: () => ({ nombre: 'Lugares', orden: [] }),
  }[kind]?.() || { nombre: KINDS[kind].label };
  if (propioDe(kind)) tipoNode(kind); // el proyecto se queda con una copia del tipo
  if (CARD_TYPES[kind] && tipoPartida(kind) !== kind) base.plantilla = tipoPartida(kind);
  if (kind === 'referencia') Object.assign(base, { copyright: '© 2026 Tu nombre', inicio: 1, cifras: 0, icono: '' });
  return { id: uid(), kind, x, y, props: Object.assign(base, props) };
}

// ---- maquetaciones por tipo (P.tipos) ----
// sale de la biblioteca plantillas/ (LIB, plantillas.js). Si faltara el archivo, una plantilla vacía de su tamaño.
function buildTipo(id) {
  const b = LIB[id]; if (b) return { id: 'tipo_' + id, kind: 'tipo', tipo: b.tipo, origen: { rev: b.rev }, props: clone(b.plantilla) };
  const pr = propioDe(baseDe(id)); if (pr) return { id: 'tipo_' + id, kind: 'tipo', tipo: pr.id, props: plantillaPropia(pr, id === pr.id ? pr.orienta : pr.orienta === 'v' ? 'h' : 'v') };
  const kind = baseDe(id) || id, h = APAISADAS.has(kind) === (id === kind);
  return { id: 'tipo_' + id, kind: 'tipo', tipo: kind, props: { name: CARD_TYPES[kind]?.label || id, size: { w: h ? 1122 : 822, h: h ? 822 : 1122, bleed: 36 }, faces: [{ name: 'Anverso', nodes: [] }, { name: 'Reverso', nodes: [] }], defaults: { titulo: '', numero: '1', copias: '1' } } };
}
function ensureTipos() {
  P.tipos = P.tipos || {};
  for (const k in CARD_TYPES) if (!P.tipos[k] && !propioDe(k)) P.tipos[k] = buildTipo(k);
}
// La de la otra orientación solo entra en el proyecto cuando alguna carta la usa
const tipoNode = id => { ensureTipos(); return P.tipos[id] || (esOficial(id) ? P.tipos[id] = buildTipo(id) : undefined); };
// Plantilla de un tipo en una orientación: la de partida del proyecto si coincide; si no, la oficial
const tipoEn = (kind, o) => { const t = tipoNode(tipoPartida(kind)); return orientacion(t.props) === o ? t : tipoNode(oficialEn(kind, o)); };
// Plantilla que usa una carta (P.tipos[id]) y plantilla de partida de un tipo en este proyecto
const tipoIdDe = c => { const p = c.props?.plantilla || basicaDe(c)?.props.plantilla; return p && P.tipos?.[p] ? p : c.kind; };
const tipoDe = c => tipoNode(tipoIdDe(c));
const tipoPartida = kind => { const id = P.plantillaDe?.[kind]; return id && P.tipos?.[id] ? id : kind; };

// Maquetación propia de una carta (props.maq): se presenta como un «tipo» que solo usa esa carta
function cardTpl(c) {
  const t = tipoDe(c);
  return { id: 'carta_' + c.id, kind: 'tipo', tipo: c.kind, carta: c.id, props: { name: t.props.name, size: t.props.size, faces: c.props.maq.faces, defaults: t.props.defaults } };
}
const gnode = id => {
  if (typeof id === 'string' && id.startsWith('tipo_')) return tipoNode(id.slice(5));
  if (typeof id === 'string' && id.startsWith('carta_')) { const c = P.nodes.find(n => n.id === id.slice(6)); return c && c.props.maq ? cardTpl(c) : null; }
  return P.nodes.find(n => n.id === id);
};
const linksTo = (id, port) => P.links.filter(l => l.to === id && (port == null || l.port === port)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const linksFrom = id => P.links.filter(l => l.from === id);
const srcOf = (id, port) => { const l = linksTo(id, port)[0]; return l ? gnode(l.from) : null; };
function templateOf(card) { if (!isCard(card)) return null; const b = !card.props.maq && basicaDe(card); return card.props.maq ? cardTpl(card) : b?.props.maq ? cardTpl(b) : tipoDe(card); }
// ---- cartas con niveles y cartas de un personaje (HeroCard, herocard.js) ----
// Una mejora es otra carta con props.mejoraDe = id de su carta básica. En props.data solo guarda lo que cambia; lo demás sale de la básica.
// props.deInv = id del personaje al que pertenece una carta propia o un defecto.
const basicaDe = c => c?.props?.mejoraDe ? P.nodes.find(n => n.id === c.props.mejoraDe) : null;
const datosFamilia = c => { const b = basicaDe(c); return b ? { ...b.props.data, ...c.props.data } : c.props.data || {}; };
const claseDeInv = id => { const i = P.nodes.find(n => n.id === id && n.kind === 'personaje'); return i ? i.props.data.clase || tipoDe(i).props.defaults.clase : 'Neutral'; };

function inputsOf(n) {
  if (n.kind === 'referencia') return [{ id: 'colecciones', type: 'coleccion', multi: true }, { id: 'cartas', type: 'carta', multi: true }];
  if (n.kind === 'coleccion') return [{ id: 'cartas', type: 'carta', multi: true }];
  if (isLinkGroup(n)) return [{ id: 'cartas', type: 'carta', multi: true }];
  if (isCard(n)) return [{ id: 'coleccion', type: 'coleccion' }];
  return [];
}
function canLink(fromNode, toNode, port) {
  if (!fromNode || !toNode || fromNode === toNode) return false;
  if (port === 'cartas') {
    if (fromNode.kind === 'referencia' || GROUP_OF[fromNode.kind]) return false;
    if ((toNode.kind === 'referencia' || toNode.kind === 'coleccion') && !isGroup(fromNode)) return false; // a la Ficha de escenario y a las Colecciones se enganchan grupos
    if (isLinkGroup(toNode)) { const acc = GROUP_ACCEPTS[toNode.kind]; if (!isCard(fromNode) || (acc && !acc.includes(fromNode.kind))) return false; }
  }
  const inp = inputsOf(toNode).find(p => p.id === port);
  return inp && KINDS[fromNode.kind]?.out === inp.type;
}
function addLink(from, to, port) {
  const fn = gnode(from), tn = gnode(to);
  if (!canLink(fn, tn, port)) return false;
  const inp = inputsOf(tn).find(p => p.id === port);
  if (P.links.some(l => l.from === from && l.to === to && l.port === port)) return false;
  if (!inp.multi) P.links = P.links.filter(l => !(l.to === to && l.port === port));
  if (port === 'cartas') P.links = P.links.filter(l => !(l.from === from && l.port === 'cartas'));
  if (port === 'colecciones' || port === 'coleccion' && tn.kind === 'referencia') P.links = P.links.filter(l => !(l.from === from && (l.port === 'colecciones' || l.port === 'coleccion' && gnode(l.to)?.kind === 'referencia')));
  const order = Math.max(0, ...linksTo(to, port).map(l => (l.order ?? 0) + 1));
  P.links.push({ id: uid(), from, to, port, order });
  return true;
}
function removeNode(id) {
  P.nodes = P.nodes.filter(n => n.id !== id); P.links = P.links.filter(l => l.from !== id && l.to !== id);
  for (const b of [P.mapa, P.avance]) if (b) { delete b.pos[id]; b.edges = b.edges.filter(e => e.from !== id && e.to !== id); }
}

// ---- tableros (pestañas Mapa de lugares y Amenaza y Objetivo) ----
function board(name) { P[name] = P[name] || { pos: {}, edges: [] }; return P[name]; }

// Símbolo de cada lugar: el propio o uno libre asignado automáticamente (se guarda).
function ensureSimbolos() {
  const lugares = P.nodes.filter(n => n.kind === 'lugar');
  const used = new Set(lugares.map(n => n.props.data.simbolo).filter(Boolean));
  lugares.forEach(n => { if (!n.props.data.simbolo) { const s = SIMBOLOS.find(s => !used.has(s)) || SIMBOLOS[0]; n.props.data.simbolo = s; used.add(s); } });
}
// Lugares a los que se puede ir desde «id» (flecha de id a otro, o doble)
function conexionesDe(id) {
  const out = [];
  board('mapa').edges.forEach(e => {
    if (e.from === id) out.push(e.to);
    else if (e.to === id && e.both !== false) out.push(e.from);
  });
  return [...new Set(out)].map(gnode).filter(Boolean);
}
// Orden en la historia: cadenas de amenazas y de objetivos (1, 2, 3…) siguiendo las flechas
function ordenHistoria() {
  const h = board('avance'), res = {};
  for (const kind of ['amenaza', 'objetivo']) {
    const cards = P.nodes.filter(n => n.kind === kind);
    const next = {}, hasPrev = new Set();
    h.edges.forEach(e => { const a = gnode(e.from), b = gnode(e.to); if (a?.kind === kind && b?.kind === kind) { (next[e.from] = next[e.from] || []).push(e.to); hasPrev.add(e.to); } });
    const pos = id => h.pos[id] || { x: 0, y: 0 };
    const roots = cards.filter(c => !hasPrev.has(c.id)).sort((a, b) => pos(a.id).x - pos(b.id).x);
    const seen = new Set(); let n = 0;
    const walk = (id, k) => { if (seen.has(id)) return; seen.add(id); res[id] = k; (next[id] || []).forEach(t => walk(t, k + 1)); };
    roots.forEach(r => { if (!seen.has(r.id)) walk(r.id, 1); });
    cards.forEach(c => { if (!(c.id in res)) res[c.id] = ++n; });
  }
  return res;
}

// ---- grupos y referencia ----
// Puede haber varios nodos de un mismo grupo (uno suelto en la Ficha de escenario y otros dentro de Colecciones).
// El grupo «principal» de un tipo es el enganchado a la Ficha de escenario (o uno sin enganchar).
const groupsOf = kind => P.nodes.filter(n => n.kind === kind);
const parentOf = g => { const l = g && linksFrom(g.id).find(l => l.port === 'cartas'); return l ? gnode(l.to) : null; };
const groupNode = kind => { const gs = groupsOf(kind); return gs.find(g => parentOf(g)?.kind === 'referencia') || gs.find(g => !parentOf(g)) || gs[0]; };
// Grupo al que pertenece una carta de pestaña (props.grupo; si no, el principal de su tipo)
function grupoDe(card) {
  const k = grupoKind(card); if (!k) return null;
  const g = card.props.grupo && gnode(card.props.grupo);
  return g && g.kind === k ? g : groupNode(k);
}
// Colección de una carta: la del nodo de grupo en el que está (la Ficha de escenario: su enlace «Colección»)
function colOf(card) {
  if (!card) return null;
  if (GROUP_OF[card.kind]) { const p = parentOf(grupoDe(card)); return p && p.kind === 'coleccion' ? p : null; }
  return srcOf(card.id, 'coleccion');
}
// Ficha de escenario de una colección: la enlazada; si solo hay una Ficha de escenario, esa
function refOfCol(col) {
  const l = linksFrom(col.id).find(l => (l.port === 'colecciones' || l.port === 'coleccion') && gnode(l.to)?.kind === 'referencia');
  if (l) return gnode(l.to);
  const rs = referencias(); return rs.length === 1 ? rs[0] : null;
}
// Mete la carta en la colección: en su nodo de grupo de ese tipo (se crea si no existe); sin colección = grupo principal
function setCardColeccion(card, colId) {
  const k = grupoKind(card); if (!k) { P.links = P.links.filter(l => !(l.to === card.id && l.port === 'coleccion')); if (colId) addLink(colId, card.id, 'coleccion'); return; }
  if (!colId) { delete card.props.grupo; return; }
  const col = gnode(colId); if (!col) return;
  let g = groupsOf(k).find(x => parentOf(x) === col);
  if (!g) {
    const n = linksTo(col.id, 'cartas').length;
    g = newGNode(k, col.x - 330, col.y + n * 150); P.nodes.push(g); addLink(g.id, col.id, 'cartas');
  }
  card.props.grupo = g.id;
}
const referencias = () => P.nodes.filter(n => n.kind === 'referencia');
// Pone el grupo nuevo «g» justo antes de «v» en la numeración, para que ningún número cambie al pasar cartas de uno a otro,
// y su nodo debajo de los demás grupos
function junto(g, v) {
  const lg = linksFrom(g.id).find(l => l.port === 'cartas'), lv = linksFrom(v.id).find(l => l.port === 'cartas' && l.to === lg?.to);
  if (lv) {
    const o = lv.order ?? 0; linksTo(lg.to, 'cartas').forEach(l => { if (l !== lg && (l.order ?? 0) >= o) l.order = (l.order ?? 0) + 1; }); lg.order = o;
    const bl = gnode(lg.to).props.bloques, i = bl ? bl.indexOf(v.id) : -1; if (i >= 0) bl.splice(i, 0, g.id);
  }
  const gs = P.nodes.filter(n => isGroup(n) && n !== g && parentOf(n)?.kind !== 'coleccion');
  g.x = v.x; g.y = Math.max(...gs.map(n => n.y + 110 + 20 * Math.min(9, membersOf(n).length)));
}
// Cambia una carta entre «Objeto» (de jugador) y «Apoyo Historia». Lo que no tenía escrito sigue diciendo lo mismo
// aunque la otra plantilla traiga otro valor de ejemplo (p. ej. un objeto sin salud ni ánimo).
function cambiaTipoApoyo(card, kind) {
  const id = tipoIdDe(card), de = card.kind, antes = tipoDe(card).props.defaults, own = card.props.data;
  card.kind = kind; if (!esOficial(id)) return; // con una plantilla mía no cambia nada
  const nueva = id === de ? tipoPartida(kind) : otraPl(kind); // conserva la orientación
  tipoNode(nueva); delete card.props.plantilla; if (nueva !== kind) card.props.plantilla = nueva;
  const ahora = tipoDe(card).props.defaults;
  for (const k of new Set([...Object.keys(antes), ...Object.keys(ahora)])) {
    if (k === 'tipo' || AUTO_FIELDS.includes(k) || own[k] != null && own[k] !== '') continue;
    const v = own[k] === '' && vaciable(k, de) ? '' : antes[k] ?? ''; if (v !== (ahora[k] ?? '') && (v !== '' || vaciable(k, kind))) own[k] = v;
    else if (k === 'ambientacion' && v === '' && ahora[k]) own[k] = ' '; // sin ambientación: un espacio, para que no salga la de ejemplo
  }
}
// Pasa una carta de Objeto a la pestaña «Ap. Historia» (si) o a «Personajes», sin sacarla de su colección
function ponApoyo(card, si) {
  if (card.kind !== (si ? 'objeto' : 'apoyo_historia')) return false;
  const col = colOf(card), tab = KINDS[grupoKind(card)].tab;
  cambiaTipoApoyo(card, si ? 'apoyo_historia' : 'objeto');
  delete card.props.grupo; ensureGroups(); if (col) setCardColeccion(card, col.id);
  delete board(tab).pos[card.id]; delete board(tab).fija?.[card.id]; return true;
}
// Los Objetos que un proyecto anterior tenía en «Apoyos» (props.deEscenario) son ahora Apoyos Historia. Siguen en su grupo y con su número
function migraApoyos() {
  P.nodes.filter(n => n.kind === 'objeto' && n.props.deEscenario).forEach(c => { ensureTipos(); delete c.props.deEscenario; cambiaTipoApoyo(c, 'apoyo_historia'); });
  P.nodes.filter(n => n.kind === 'apoyos' && n.props.nombre === 'Apoyos').forEach(g => { g.props.nombre = KINDS.apoyos.label; });
}
// Crea los nodos de grupo que falten, a la derecha de la Ficha de escenario, y los enlaza a ella si solo hay una.
// todos = también Peligros, Adversarios y Otros (proyecto nuevo); si no, solo Amenaza y Objetivo y Lugares.
function ensureGroups(todos) {
  migraApoyos();
  const refs = referencias(), r = refs[0];
  GROUP_KINDS.forEach(k => {
    let g = groupNode(k);
    if (g && parentOf(g)?.kind === 'coleccion') g = null; // el principal no puede ser el de una colección
    const vecino = !g && k === 'apoyos' && groupNode('personajes'); // proyecto anterior a la pestaña «Apoyos»
    if (!g) { const i = GROUP_KINDS.indexOf(k); g = newGNode(k, r ? r.x + 340 : 400, (r ? r.y - 120 : 0) + [0, 170, 340, 560, 780, 1000, 1220, 1440][i]); P.nodes.push(g); }
    if (refs.length === 1 && !linksFrom(g.id).some(l => l.port === 'cartas')) addLink(g.id, refs[0].id, 'cartas');
    if (vecino) junto(g, vecino);
  });
}
// Cartas de un grupo, en orden: amenazas y objetivos siguiendo las flechas; lugares en el orden de su lista
function membersOf(g) {
  if (g.kind === 'avance') {
    if (!HISTCACHE) HISTCACHE = ordenHistoria();
    const by = k => P.nodes.filter(n => n.kind === k && grupoDe(n) === g).sort((a, b) => (HISTCACHE[a.id] || 0) - (HISTCACHE[b.id] || 0));
    return [...by('amenaza'), ...by('objetivo')];
  }
  if (g.kind !== 'avance') { // lugares, peligros, adversarios, defectos: en el orden de su lista
    const ls = P.nodes.filter(n => grupoKind(n) === g.kind && grupoDe(n) === g), ord = g.props.orden || [];
    return [...ord.map(id => ls.find(l => l.id === id)).filter(Boolean), ...ls.filter(l => !ord.includes(l.id))];
  }
  if (isLinkGroup(g)) return linksTo(g.id, 'cartas').map(l => gnode(l.from)).filter(isCard);
  return [];
}
// Ficha de escenario (escenario) a la que pertenece una carta
function refOf(card) {
  if (!card) return null;
  if (card.kind === 'referencia') return card;
  if (card.kind === 'coleccion') return refOfCol(card);
  const g = GROUP_OF[card.kind] ? grupoDe(card) : isGroup(card) ? card : null; if (!g) return null;
  const p = parentOf(g);
  return !p ? null : p.kind === 'referencia' ? p : p.kind === 'coleccion' ? refOfCol(p) : null;
}
// ---- bloques de numeración ----
// Un bloque es un grupo enganchado a la Ficha de escenario o una Colección entera. Orden: r.props.bloques (ids); los que no
// estén ahí van detrás, en el orden de siempre (grupos por su enlace y después colecciones). b.props.inicioFijo = empieza en ese nº.
function bloquesDe(r) {
  const cols = P.nodes.filter(n => n.kind === 'coleccion' && refOfCol(n) === r)
    .sort((a, b) => ((linksTo(r.id, 'colecciones').find(l => l.from === a.id)?.order ?? 999) - (linksTo(r.id, 'colecciones').find(l => l.from === b.id)?.order ?? 999)) || a.y - b.y);
  const nat = [...linksTo(r.id, 'cartas').map(l => gnode(l.from)).filter(isGroup), ...cols], ord = r.props.bloques || [];
  return [...ord.map(id => nat.find(b => b.id === id)).filter(Boolean), ...nat.filter(b => !ord.includes(b.id))];
}
// Pone «orden» en los sitios que esos mismos ids ocupan dentro de «ids» (los demás no se mueven)
function enSuSitio(ids, orden) { const s = new Set(orden), q = [...orden]; return ids.map(id => s.has(id) ? q.shift() : id); }
// Cartas de un bloque, en orden. Colección: col.props.orden si se ha ordenado a mano (las Amenazas y los Objetivos siguen sus flechas)
function cardsOfBloque(b) {
  if (isGroup(b)) return membersOf(b);
  const gs = linksTo(b.id, 'cartas').map(l => gnode(l.from)).filter(isGroup), cs = gs.flatMap(membersOf), ord = b.props.orden;
  if (!ord) return cs;
  const vivas = cs.map(c => c.id), ids = [...ord.filter(id => vivas.includes(id)), ...vivas.filter(id => !ord.includes(id))];
  return enSuSitio(ids, gs.filter(g => g.kind === 'avance').flatMap(membersOf).map(c => c.id)).map(id => cs.find(c => c.id === id));
}
// Cambia el orden de un bloque; el de una colección se guarda también en sus grupos para que las pestañas coincidan
function ordenarBloque(b, ids) {
  b.props.orden = ids;
  if (b.kind === 'coleccion') linksTo(b.id, 'cartas').map(l => gnode(l.from)).filter(isGroup).forEach(g => { const ms = new Set(membersOf(g).map(c => c.id)); g.props.orden = ids.filter(id => ms.has(id)); });
}
function ordenarGrupo(g, ids) {
  g.props.orden = ids; const col = parentOf(g);
  if (col?.kind === 'coleccion' && col.props.orden) col.props.orden = enSuSitio(cardsOfBloque(col).map(c => c.id), ids);
}
// Cartas de un escenario en orden: la Ficha de escenario y después sus bloques
const cardsOfRef = r => r.props.sinCarta ? ordenHeroes(r) : [r, ...bloquesDe(r).flatMap(cardsOfBloque)];
const copiasDe = c => Math.max(1, parseInt(baseData(c).copias) || 1);
// Cada copia física de las cartas (una entrada por copia: cambia su posición 1/4, 2/4…)
const copyList = cards => cards.flatMap(c => Array.from({ length: copiasDe(c) }, (_, i) => [c, i]));
const copySuffix = () => '';  // cada copia ya tiene su propio nº en el nombre de archivo
const totalCartas = r => cardsOfRef(r).reduce((s, c) => s + copiasDe(c), 0);

// ---- numeración de cada escenario ----
// Reparte los números: cada bloque sigue al anterior salvo que tenga inicio fijo.
// tramos: {b, cards, k (con copias), ini, fin, fijo} · pisan: [a, b, desde, hasta] · huecos: {de, a, antes}
function planNumeros(r) {
  let num = parseInt(r.props.inicio) || 1; const pad = parseInt(r.props.cifras) || 0, nums = {};
  if (r.props.sinCarta) return planHeroes(r, num, pad); // en HeroCard la Ficha de escenario no es una carta (herocard.js)
  const tramos = [{ b: r, cards: [r] }, ...bloquesDe(r).map(b => ({ b, cards: cardsOfBloque(b) }))];
  tramos.forEach(t => {
    t.k = t.cards.reduce((s, c) => s + copiasDe(c), 0); t.fijo = t.b !== r && parseInt(t.b.props.inicioFijo) > 0;
    if (t.fijo && t.k) num = parseInt(t.b.props.inicioFijo); // un bloque vacío no mueve a los siguientes
    t.ini = num; t.fin = num + t.k - 1; let pos = 0; const col = t.b.kind === 'coleccion';
    t.cards.forEach(c => {
      const k = copiasDe(c), numeros = Array.from({ length: k }, (_, i) => String(num + i).padStart(pad, '0'));
      // con colección: posición dentro de la colección; sin colección y con varias copias: 1/k … k/k
      const posiciones = col || k > 1 ? Array.from({ length: k }, (_, i) => `${(col ? pos : 0) + i + 1}/${col ? t.k : k}`) : [''];
      nums[c.id] = { numero: numeros[0], numeros, rango: k > 1 ? `${numeros[0]}-${numeros[k - 1]}` : numeros[0], posicion: k > 1 ? `${posiciones[0].split('/')[0]}-${posiciones[k - 1]}` : posiciones[0], posiciones, escenarioId: r.id };
      num += k; pos += k;
    });
  });
  const llenos = tramos.filter(t => t.k), pisan = [], huecos = [];
  llenos.forEach((a, i) => llenos.slice(i + 1).forEach(b => { const de = Math.max(a.ini, b.ini), h = Math.min(a.fin, b.fin); if (de <= h) pisan.push([a.b, b.b, de, h]); }));
  let max = null; [...llenos].sort((a, b) => a.ini - b.ini).forEach(t => { if (max != null && t.ini > max + 1) huecos.push({ de: max + 1, a: t.ini - 1, antes: t.b }); max = Math.max(max ?? t.fin, t.fin); });
  return { tramos, nums, pisan, huecos, min: Math.min(...llenos.map(t => t.ini)), max };
}
const numbering = () => Object.assign({}, ...referencias().map(r => planNumeros(r).nums));
let NUMCACHE = null, HISTCACHE = null;
function invalidate() { NUMCACHE = null; HISTCACHE = null; }

// Datos antes de numerar: tipo < colección < escenario < propios < automáticos (símbolos, conexiones, orden)
function baseData(card) {
  const t = templateOf(card);
  const d = Object.assign({}, t ? t.props.defaults : {});
  const g = colOf(card);
  if (g) { d.coleccion = g.props.nombre; if (g.props.icono) d.icono_set = g.props.icono; }
  const el = refOf(card);
  if (el) { d.escenario = propiosDe(el).titulo || tipoNode('referencia').props.defaults.titulo; if (el.props.copyright) d.copyright = el.props.copyright; if (el.props.icono && !CARD_TYPES[card.kind]?.iconoPropio) d.icono_escenario = el.props.icono; }
  if (!g && el && el.props.icono && GROUP_OF[card.kind]) d.icono_set = el.props.icono; // carta del escenario (sin colección): icono grande = el del escenario
  const bas = basicaDe(card), own = bas ? { ...propiosDe(bas), ...propiosDe(card) } : propiosDe(card); // en el idioma que se ve (idioma.js)
  for (const [k, v] of Object.entries(own)) if (v != null && (v !== '' || vaciable(k, card.kind))) d[k] = v;
  if (card.kind === 'especial') return traduceFijos(card, datosCaras(card, d, own));
  if (conReversos(card.kind)) datosReverso(card, d, own);
  autoInv(card, d, t ? orientacion(t.props) : 'v');
  if (card.kind === 'lugar') {
    const cs = conexionesDe(card.id).map(n => n.props.data.simbolo).filter(Boolean);
    for (let i = 1; i <= MAX_CON; i++) d['con' + i] = cs[i - 1] || '';
  }
  if (CARD_TYPES[card.kind].avance) {
    if (!HISTCACHE) HISTCACHE = ordenHistoria();
    if (!card.props.data.orden) d.orden = String(HISTCACHE[card.id] || 1);
  }
  if (HERO && card.kind === 'personaje' && !d.ilustracion_b) d.ilustracion_b = d.ilustracion; // sin otra, el retrato es el mismo en las dos caras
  return traduceFijos(card, d);
}
// ---- cartas especiales (kind especial): cada cara es la de un tipo de carta, con su marco y sus textos ----
// Al elegir otra cara cambian juntos el marco y la maquetación, así los textos siempre encajan. Las caras salen en la orientación de la carta.
// CARAS: nombre → { kind, i } = cara i de ese tipo · { trasera } = imagen de trasera, sin la orientación (solo reverso)
const CARAS = {
  'Texto libre': { kind: 'especial' }, 'Historia': { kind: 'relato', i: 0 },
  'Ficha de escenario': { kind: 'referencia', i: 0 }, 'Peligro': { kind: 'peligro', i: 0 }, 'Adversario': { kind: 'adversario', i: 0 }, 'Adversario único': { kind: 'adversario_unico', i: 0 },
  'Lugar (sin revelar)': { kind: 'lugar', i: 0 }, 'Lugar (revelado)': { kind: 'lugar', i: 1 },
  'Amenaza': { kind: 'amenaza', i: 0 }, 'Objetivo': { kind: 'objetivo', i: 0 },
  'Objeto': { kind: 'objeto', i: 0 }, 'Apoyo Historia': { kind: 'apoyo_historia', i: 0 }, 'Acción': { kind: 'accion', i: 0 }, 'Talento': { kind: 'talento', i: 0 }, 'Personaje': { kind: 'personaje', i: 0 },
  'Defecto (peligro)': { kind: 'defecto', i: 0 }, 'Defecto (objeto)': { kind: 'defecto_objeto', i: 0 }, 'Defecto (acción)': { kind: 'defecto_accion', i: 0 }, 'Defecto (talento)': { kind: 'defecto_talento', i: 0 }, 'Defecto (adversario)': { kind: 'defecto_adversario', i: 0 },
  'Trasera de escenario': { trasera: 'trasera_escenario' }, 'Trasera de jugador': { trasera: 'trasera_jugador' }, 'Otra trasera (imagen)': { trasera: '{trasera}' },
};
FIELD_OPTS.cara_a = Object.keys(CARAS).filter(k => !CARAS[k].trasera); FIELD_OPTS.cara_b = Object.keys(CARAS);
// Campos comunes a las dos caras; los demás llevan «_b» en el reverso
const COMUNES = new Set(['numero', 'cara', 'posicion', 'copyright', 'icono_escenario', 'icono_set', 'coleccion', 'escenario', 'copias', 'orden', 'trasera', 'cara_a', 'cara_b']);
const sinB = k => k.replace(/_b$/, '');
const campoCara = (k, s) => COMUNES.has(k) ? k : sinB(k) + (s === 'b' ? '_b' : '');
const caraDe = (card, s) => { const v = card.props.data['cara_' + s]; return FIELD_OPTS['cara_' + s].includes(v) ? v : 'Texto libre'; };
const nombreCara = (card, s) => `${s === 'a' ? 'Anverso' : 'Reverso'} (${caraDe(card, s)})`;
const orientaDe = card => orientacion(tipoDe(card).props);
const caraEspecial = (card, s) => ({ name: nombreCara(card, s), nodes: nodosCara(caraDe(card, s), s, card) });
function nodosCara(nombre, s, card) {
  const c = CARAS[nombre], S = tipoDe(card).props.size, o = orientaDe(card);
  if (c.trasera) return [Object.assign(N('image', 'Trasera', 0, 0, S.w, S.h, { src: c.trasera[0] === '{' ? c.trasera : c.trasera + '_' + o, fit: 'stretch', locked: true }), { id: 'trasera_esp' })];
  const t = c.kind === 'especial' ? tipoDe(card) : tipoEn(c.kind, o), nodes = t.props.faces[c.i ?? (s === 'b' ? 1 : 0)].nodes;
  return clone(nodes).map(n => { ['text', 'src', 'repeat'].forEach(p => { if (typeof n[p] === 'string') n[p] = n[p].replace(/\{(\w+)\}/g, (_, k) => `{${campoCara(k, s)}}`); }); if (n.sube) n.sube = campoCara(n.sube, s); return n; });
}
// Datos de las dos caras: valores de ejemplo del tipo elegido < propios de esa cara (en el reverso, con «_b») < automáticos (marco, coste…)
function datosCaras(card, d, own) {
  const out = {};
  for (const k in d) if (COMUNES.has(k)) out[k] = d[k];
  ['a', 'b'].forEach(s => ponDatosCara(card, out, s, CARAS[caraDe(card, s)], own));
  return out;
}
function ponDatosCara(card, out, s, c, own) {
  if (c.trasera) return;
  const o = orientaDe(card), t = c.kind === 'especial' ? tipoDe(card) : tipoEn(c.kind, o), def = t.props.defaults, ds = {}, mio = {};
  for (const k in out) if (COMUNES.has(k)) ds[k] = out[k];
  for (const k in def) if (!COMUNES.has(k) && !/_b$/.test(k)) ds[k] = def[k];
  fieldsIn(t.props.faces[c.i ?? (s === 'b' ? 1 : 0)].nodes).forEach(k => { if (!COMUNES.has(k)) ds[sinB(k)] = def[k] ?? ''; });
  for (const k in own) if (!COMUNES.has(k) && /_b$/.test(k) === (s === 'b') && own[k] != null && (own[k] !== '' || VACIABLE.test(k))) mio[sinB(k)] = ds[sinB(k)] = own[k];
  autoInv({ kind: c.kind, props: { data: mio } }, ds, o);
  for (const k in ds) if (!COMUNES.has(k)) out[campoCara(k, s)] = ds[k];
}
// ---- reversos de un Apoyo Historia ----
// { trasera } = solo imagen (sin la orientación) · { cara } = la cara de ese tipo de carta, con sus textos en los campos «_b» · Historia = caraHistoria
const REVERSOS = {
  'Trasera de escenario': { trasera: 'trasera_escenario', txt: 'Solo imagen. Lo más común: la carta es de un único escenario.' },
  'Trasera de jugador': { trasera: 'trasera_jugador', txt: 'Solo imagen. Para campañas largas: la carta puede entrar en el mazo del jugador en el siguiente escenario.' },
  'Adversario único': { cara: 'Adversario único', txt: 'El apoyo ayuda al principio, pero puede convertirse en un adversario.' },
  'Peligro': { cara: 'Peligro', txt: 'El apoyo ayuda al principio, pero puede acabar en un peligro.' },
  'Historia': { txt: 'Al hacer lo que pide la carta (por ejemplo, negociar) se le da la vuelta y cuenta algo de la trama.' },
};
const conReversos = kind => !!CARD_TYPES[kind]?.reversos;
const opcReverso = kind => conReversos(kind) ? Object.keys(REVERSOS) : FIELD_OPTS.reverso;
const reversoDeTrasera = t => /^trasera_jugador/.test(t || '') ? 'Trasera de jugador' : 'Trasera de escenario';
// Tipo de reverso de una carta: el elegido, el de su plantilla o, si no hay ninguno, el que dice su trasera
function reversoDe(card) {
  const v = card.props.data.reverso; if (!conReversos(card.kind)) return v === 'Historia' ? v : 'Trasera';
  const def = tipoDe(card).props.defaults, t = card.props.data.trasera;
  return REVERSOS[v] ? v : t ? reversoDeTrasera(t) : REVERSOS[def.reverso] ? def.reverso : reversoDeTrasera(def.trasera);
}
// Guarda el tipo de reverso (carta o valores de la plantilla). Las traseras de imagen también se eligen en «Reverso (trasera)»
function ponReverso(store, v, kind, o) { store.reverso = v; if (conReversos(kind) && REVERSOS[v]?.trasera) store.trasera = REVERSOS[v].trasera + '_' + o; }
function datosReverso(card, d, own) {
  const r = REVERSOS[reversoDe(card)], def = tipoDe(card).props.defaults;
  if (r.trasera) { if (!d.trasera || /^trasera_(escenario|jugador)_/.test(d.trasera)) d.trasera = r.trasera + '_' + orientaDe(card); return; }
  if (r.cara) ponDatosCara(card, d, 'b', CARAS[r.cara], own);
  // el mismo personaje por detrás: nombre, ilustración… del anverso mientras no se escriban otros
  ['titulo', 'subtitulo', 'rasgos', 'ilustracion', 'ilustrador'].forEach(k => { const b = k + '_b'; if (!own[b]) d[b] = def[b] || d[k]; });
  if (!own.texto_b) d.texto_b = def.texto_b || 'Escribe aquí el texto del reverso.';
  if (!own.ambientacion_b) d.ambientacion_b = def.ambientacion_b || '';
  d.cinta_sub_b = d.subtitulo_b ? 'cinta_subtitulo' : '';
}
// Campos de la carta que no se ven en ninguna capa pero cambian la cara (clase, iconos de habilidad, ranuras…)
const camposInv = kind => !CARD_TYPES[kind]?.inv ? [] : ['clase', 'nivel', 'unico', 'iconos', 'ranura', 'ranura2'].filter(k => k in tipoNode(kind).props.defaults && !(k === 'unico' && kind === 'defecto_adversario')); // esa plantilla no lleva estrella
const camposOcultos = nombre => { const c = CARAS[nombre]; return c.trasera ? [] : camposInv(c.kind); };
// ¿Número con «a»/«b»? (texto en las dos caras)
const llevaSufijo = card => card.kind === 'especial' ? !CARAS[caraDe(card, 'b')].trasera : !!CARD_TYPES[card.kind]?.sufijo || !!reversoTexto(card);
// Capas de partida de una carta (las de su tipo o, en «Otras», las de las caras elegidas) y puesta al día de su maquetación propia
const carasBase = card => card.kind === 'especial' ? ['a', 'b'].map(s => caraEspecial(card, s)) : basicaDe(card)?.props.maq?.faces || tipoDe(card).props.faces; // una mejora parte de los ajustes de su carta básica
// Lo mismo, contando el reverso con texto (Historia, Adversario único o Peligro): es a lo que vuelve una carta al resetearla
const facesBase = card => reversoTexto(card) ? [carasBase(card)[0], caraTexto(card)] : carasBase(card);
function syncCarasMaq(c) {
  if (c && c.kind === 'especial' && c.props.maq) ['a', 'b'].forEach((s, i) => { if (c.props.maq.faces[i]?.name !== nombreCara(c, s)) c.props.maq.faces[i] = clone(caraEspecial(c, s)); });
}
// ¿la carta usa el reverso de Historia? (solo cartas cuya cara de atrás es una trasera común)
const usaTrasera = t => !!t && imageFieldsIn(t.props.faces[1]?.nodes || []).includes('trasera');
const esHistoria = card => reversoDe(card) === 'Historia' && usaTrasera(tipoDe(card));
// Tipo de reverso si lleva texto ('' = trasera de imagen) y cómo se llama esa cara
const reversoTexto = card => { if (card.kind === 'especial') return ''; const r = reversoDe(card); return (r === 'Historia' || conReversos(card.kind) && REVERSOS[r].cara) && usaTrasera(tipoDe(card)) ? r : ''; };
const nombreReverso = r => `Reverso (${r})`;
const esCaraTexto = f => !!f && ['Historia', 'Adversario único', 'Peligro'].some(r => f.name === nombreReverso(r));
const caraTexto = card => { const r = reversoTexto(card); return r === 'Historia' ? caraHistoria(card) : { name: nombreReverso(r), nodes: nodosCara(REVERSOS[r].cara, 'b', card) }; };
// El reverso de Historia es la cara de atrás de la plantilla «Historia», en la orientación de la carta
const caraHistoria = card => ({ name: 'Reverso (Historia)', nodes: tipoEn('relato', orientaDe(card)).props.faces[1].nodes });
function carasDe(card, t) {
  if (card.kind === 'especial') return ['a', 'b'].map((s, i) => { const f = card.props.maq?.faces[i], n = nombreCara(card, s); return f && f.name === n ? f : caraEspecial(card, s); });
  const fs = t.props.faces, tipoT = tipoDe(card);
  const r = reversoTexto(card);
  if (r) return t !== tipoT && fs[1]?.name === nombreReverso(r) ? fs : [fs[0], caraTexto(card)];
  if (t !== tipoT && esCaraTexto(fs[1])) return [fs[0], tipoT.props.faces[1]]; // volvió a «Trasera»
  return fs;
}
// En el editor de una carta: la cara de atrás sigue al «Tipo de reverso» (editable solo en esa carta)
function syncReversoMaq(c) {
  if (!c || !c.props.maq || !usaTrasera(tipoDe(c)) && !esCaraTexto(c.props.maq.faces[1])) return;
  const fs = c.props.maq.faces, r = reversoTexto(c);
  if (r) { if (fs[1]?.name !== nombreReverso(r)) fs[1] = clone(caraTexto(c)); }
  else if (esCaraTexto(fs[1])) fs[1] = clone(tipoDe(c).props.faces[1]);
}
function resolveCard(card, copia = 0) {
  const t = templateOf(card);
  const d = baseData(card);
  if (!NUMCACHE) NUMCACHE = numbering();
  const nb = NUMCACHE[card.id];
  if (nb) { if (!card.props.data.numero) d.numero = (nb.numeros && nb.numeros[Math.min(copia, nb.numeros.length - 1)]) || nb.numero; if (!card.props.data.posicion) d.posicion = (nb.posiciones && nb.posiciones[Math.min(copia, nb.posiciones.length - 1)]) || ''; }
  const hist = esHistoria(card);
  if (hist) d.marco_b = card.props.data.marco_b || 'historia_' + orientaDe(card); // el reverso de Historia trae su marco
  const suf = llevaSufijo(card);
  const faceData = [{ ...d, cara: suf ? 'a' : '' }, { ...d, cara: suf ? 'b' : '' }];
  const faces = t ? carasDe(card, t) : [{ name: 'Anverso', nodes: [] }];
  return { faces, data: faceData[0], faceData, tpl: t, size: t && t.props.size };
}
// Datos de los valores por defecto de un tipo (para previsualizar la maquetación sin carta)
function tipoCtx(t) { const d = { ...t.props.defaults }; autoInv({ kind: t.tipo, props: { data: t.props.defaults } }, d, orientacion(t.props)); return { faces: t.props.faces, data: d, faceData: [{ ...d, cara: 'a' }, { ...d, cara: 'b' }], size: t.props.size }; }

const AUTO_FIELDS = [...INV_AUTO, 'numero', 'posicion', 'cara', 'orden', 'coleccion', 'escenario', 'icono_escenario', 'copyright', 'icono_set', ...Array.from({ length: MAX_CON }, (_, i) => 'con' + (i + 1))];
function originOf(card, k) {
  if (HERO && k === 'ilustracion_b' && card.kind === 'personaje' && !card.props.data[k]) return 'la del anverso';
  if (card.props.data[k] || card.props.data[k] === '' && vaciable(k, card.kind)) return 'propio';
  if (basicaDe(card)?.props.data[k] != null) return 'de su carta básica';
  if (k === 'clase' && card.props.deInv) return 'la de su personaje';
  if (['numero', 'posicion'].includes(k) && (NUMCACHE || numbering())[card.id]) return 'Ficha de escenario (automático)';
  if (/^con\d$/.test(k)) return 'Lugares (automático)';
  if (k === 'orden') return 'Amenaza y Objetivo (automático)';
  if ((k === 'marco' && CARD_TYPES[card.kind]?.marco) || (k === 'marco_b' && CARD_TYPES[card.kind]?.marco_b)) return 'según la clase (automático)';
  if (k === 'coleccion' || k === 'icono_set') { if (colOf(card)) return 'Colección'; }
  if (['escenario', 'copyright', 'icono_escenario'].includes(k) && !(k === 'icono_escenario' && CARD_TYPES[card.kind]?.iconoPropio)) { const r = refOf(card); if (r && (k !== 'icono_escenario' || r.props.icono) && (k !== 'copyright' || r.props.copyright)) return 'Ficha de escenario'; }
  return 'por defecto';
}
const cardTitle = c => { const r = resolveCard(c); return r.data.titulo || CARD_TYPES[c.kind].label; };
// «5 cartas (2 distintas)»: cuenta las copias
const cuentaCartas = cs => { const t = cs.reduce((s, c) => s + copiasDe(c), 0); return `${t} carta${t === 1 ? '' : 's'}${t !== cs.length ? ` (${cs.length} distinta${cs.length === 1 ? '' : 's'})` : ''}`; };
const nodeTitle = n => isCard(n) ? cardTitle(n) : n.kind === 'tipo' ? n.props.name : isGroup(n) ? cuentaCartas(membersOf(n)) : n.props.nombre;

const lblCampo = (k, kind) => campoPropio(kind, k)?.nombre || HAB_COLOR[k] && ajusteDe(k).nombre || FIELD_LBL[k] || k;
const FIELD_LBL = { titulo: 'Título', titulo_b: 'Título (reverso)', tipo: 'Tipo', subtipo: 'Subtipo', rasgos: 'Rasgos', texto: 'Texto de reglas', texto_b: 'Texto (reverso)', ilustracion: 'Ilustración', ilustracion_b: 'Ilustración (reverso)', icono_set: 'Icono de la colección',
  ilustrador: 'Ilustrador', copyright: 'Copyright', posicion: 'Posición en la colección (1/4…)', numero: 'Nº único en el escenario', coleccion: 'Colección', copias: 'Copias',
  marco: 'Marco (pieza con hueco)', marco_b: 'Marco del reverso', ambientacion: 'Texto de ambientación', ambientacion_b: 'Ambientación (reverso)', trasera: 'Reverso (trasera)', reverso: 'Tipo de reverso', combate: 'Combate', vida: 'Vida', evitar: 'Evitar',
  herida: 'Daño (nº de iconos)', miedo: 'Miedo (nº de iconos)', subtitulo: 'Subtítulo', victoria: 'Victoria', dificultad: 'Dificultad (anverso)', dificultad_b: 'Dificultad (reverso)',
  efecto1: 'Efecto de la ficha 1', efecto2: 'Efecto de la ficha 2', efecto3: 'Efecto de la ficha 3', efecto4: 'Efecto de la ficha 4',
  ficha1: 'Icono de la ficha 1', ficha2: 'Icono de la ficha 2', ficha3: 'Icono de la ficha 3', ficha4: 'Icono de la ficha 4',
  escenario: 'Escenario', icono_escenario: 'Icono del escenario', simbolo: 'Símbolo del lugar', esfuerzo: 'Esfuerzo', pistas: 'Pistas', limite: 'Límite para avanzar', umbral: 'Pistas para avanzar', orden: 'Nº de orden',
  etiqueta: 'Etiqueta (Amenaza/Objetivo)', rasgos_b: 'Rasgos (reverso)',
  clase: 'Clase', nivel: 'Nivel (vacío = sin nivel)', coste: 'Coste', iconos: 'Iconos de habilidad (p. ej. «mente fuerza comodín»)', ranura: 'Ranura', ranura2: 'Segunda ranura', salud: 'Salud', animo: 'Ánimo',
  mente: 'Mente', saber: 'Saber', fuerza: 'Fuerza', destreza: 'Destreza', unico: 'Único (estrella delante del nombre)', historia: 'Historia (reverso, todo el ancho)',
  cara_a: 'Anverso: tipo de cara', cara_b: 'Reverso: tipo de cara', encabezado: 'Encabezado (centrado, en negrita)', nota: 'Nota (centrada, en cursiva)', ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => ['con' + i, `Conexión ${i} (símbolo)`])) };
// en las cartas de «Otras» cualquier campo puede ir también en el reverso
Object.keys(FIELD_LBL).forEach(k => { if (!/_b$/.test(k) && !FIELD_LBL[k + '_b']) FIELD_LBL[k + '_b'] = FIELD_LBL[k] + ' (reverso)'; });
['clase', 'nivel', 'ranura', 'ranura2', 'unico'].forEach(k => FIELD_OPTS[k + '_b'] = FIELD_OPTS[k]);

// Proyecto nuevo: solo la Ficha de escenario, con los grupos básicos a su derecha
function newProject(lib) {
  P = { version: 9, tema: TEMA_NUEVO, library: lib || {}, nodes: [], links: [], view: { x: 40, y: 150, z: 0.75 }, tipos: {}, mapa: { pos: {}, edges: [] }, avance: { pos: {}, edges: [] } };
  ensureTipos();
  P.nodes.push(newGNode('referencia', 40, 120, { data: { titulo: 'Mi escenario' } }));
  ensureGroups(true);
  invalidate();
}
// Proyecto de ejemplo: la Ficha de escenario a la izquierda, grupos en medio y cartas a la derecha.
function exampleProject() {
  P = { version: 9, tema: TEMA_NUEVO, nombre: 'El faro apagado', library: {}, nodes: [], links: [], view: { x: 30, y: 140, z: 0.55 }, tipos: {}, mapa: { pos: {}, edges: [] }, avance: { pos: {}, edges: [] } };
  ensureTipos();
  const add = (k, x, y, data = {}, extra = {}) => { const n = newGNode(k, x, y, CARD_TYPES[k] ? { data, ...extra } : data); P.nodes.push(n); return n; };
  const ref = add('referencia', 40, 120, { titulo: 'El faro apagado', efecto1: '–X. X es el número de adversarios en tu lugar.', efecto2: '–2. Si fallas, recibe 1 de miedo.', efecto3: '–3. Coloca 1 pista tuya en tu lugar.', efecto4: '–4. Si fallas, recibe 1 de daño.' }, { copyright: '© 2026 Tu nombre', inicio: 1, cifras: 0, icono: 'Escenario faro' });
  ensureGroups(true);
  const g = k => groupNode(k);
  const p1 = add('amenaza', 0, 0, { titulo: 'La luz se ha ido', ilustracion: 'Escena noche IA', titulo_b: 'Un barco se acerca', limite: '5', ambientacion: 'El faro lleva tres noches apagado y nadie contesta a la radio.', texto: '**Obligado** – Al final de la ronda: cada adversario se mueve una vez hacia la Sala de la lámpara.', ambientacion_b: 'Desde el acantilado se oye una sirena.', texto_b: 'Pon en juego el adversario **Capitán Ferro** en el Embarcadero.' });
  const p2 = add('amenaza', 0, 0, { titulo: 'La marea sube', ilustracion: 'Amenaza barco IA', titulo_b: 'Contra las rocas', limite: '7', ambientacion: 'El agua ya cubre los primeros escalones.', texto: 'El Embarcadero no se puede abandonar.', ambientacion_b: 'El casco cruje y después, silencio.', texto_b: 'Los jugadores pierden la partida.' });
  const a1 = add('objetivo', 0, 0, { titulo: 'Buscar al farero', ilustracion: 'Escena escalera IA', titulo_b: 'Una nota mojada', umbral: '2[porjugador]', ambientacion: 'La puerta está abierta y la cena, sin tocar.', texto: 'Al final de la ronda, los jugadores pueden gastar el número de pistas indicado para avanzar.', ambientacion_b: '«He bajado a por aceite. No tardo.»', texto_b: 'Revela la **Sala de la lámpara**.' });
  const l1 = add('lugar', 0, 0, { titulo: 'Embarcadero', ilustracion: 'Escena costa IA', rasgos: 'Costa.', ambientacion: 'Tablas húmedas y olor a sal.', texto_b: '[accion]: Roba 1 carta.', esfuerzo: '2', pistas: '1[porjugador]' });
  const l2 = add('lugar', 0, 0, { titulo: 'Casa del farero', ilustracion: 'Escena noche IA', rasgos: 'Interior.', ambientacion: 'Una luz tras la cortina.', texto_b: 'Tienes +1 [saber] al buscar pistas aquí.', esfuerzo: '3', pistas: '2' });
  const l3 = add('lugar', 0, 0, { titulo: 'Sala de la lámpara', ilustracion: 'Escena escalera IA', rasgos: 'Interior. Torre.', ambientacion: 'Ciento doce escalones.', texto_b: '[accion] Gasta 3 pistas: enciende la lámpara.', esfuerzo: '4', pistas: '1', victoria: 'Victoria 1.' });
  const X = g('avance').x + 320;
  const tr = add('peligro', 0, 0, { titulo: 'Escalón roto', ilustracion: 'Peligro escalon IA', rasgos: 'Accidente.', texto: 'Haz una prueba de [destreza] (3). Si fallas, recibe 2 de daño.', ambientacion: 'La madera cede justo a mitad de camino.' });
  const en = add('adversario', 0, 0, { titulo: 'Gaviota furiosa', ilustracion: 'Adversario gaviota IA', rasgos: 'Animal.', combate: '2', vida: '2', evitar: '3', herida: '1', miedo: '1', texto: 'Cazador.', victoria: '', ambientacion: 'Defiende el nido y no atiende a razones.' });
  const eu = add('adversario_unico', 0, 0, { titulo: 'Capitán Ferro', ilustracion: 'Unico capitan IA', subtitulo: 'Contrabandista', rasgos: 'Humano. Élite.', combate: '4', vida: '4[porjugador]', evitar: '3', herida: '2', miedo: '1', texto: '**Obligado** – Cuando Capitán Ferro ataque: descarta 1 objeto de tu zona de juego.', victoria: 'Victoria 1.' });
  add('apoyo_historia', 0, 0, { titulo: 'La brújula del farero', ilustracion: 'Objeto brujula IA', subtitulo: '', salud: '', animo: '', rasgos: 'Objeto. Herramienta.', texto: 'Ponla en juego en la **Casa del farero**, sin que la lleve nadie.\n[accion] En su lugar, haz una prueba de [saber] (2): si la superas, la llevas tú.\n[reaccion] Después de entrar con ella en la **Sala de la lámpara**: dale la vuelta.', reverso: 'Historia', titulo_b: 'No marca el norte', texto_b: '> En la tapa hay un nombre grabado: «Tomás, farero». La aguja tiembla, gira y se queda quieta apuntando al mar.\nLa brújula señala el barco del **Capitán Ferro**: el farero está a bordo.\nHasta el final de la partida, quien la lleve tiene +1 [fuerza] contra el **Capitán Ferro**.' });
  add('defecto', 0, 0, { titulo: 'Miedo a las alturas', ilustracion: 'Defecto altura IA', rasgos: 'Fobia.' });
  const pj = add('personaje', 0, 0, { titulo: 'Nora Vidal', ilustracion: 'Retrato cartografa IA', ilustracion_b: 'Retrato cartografa IA', subtitulo: 'La cartógrafa', clase: 'Explorador', mente: '3', saber: '4', fuerza: '2', destreza: '3', salud: '7', animo: '7', rasgos: 'Viajera.', texto: '[reaccion] Después de entrar en un lugar por primera vez: roba 1 carta.', ambientacion: '«Todo mapa empieza con un paso.»', historia: 'Nora dibuja costas que nadie ha pisado. Cuando el faro se apagó, su último mapa quedó a medias.' });
  add('personaje', 0, 0, { titulo: 'Bruno Salas', ilustracion: 'Retrato erudito IA', ilustracion_b: 'Retrato erudito IA', subtitulo: 'El archivero', clase: 'Erudito', mente: '3', saber: '5', fuerza: '2', destreza: '2', salud: '5', animo: '9', rasgos: 'Estudioso.', texto: '[reaccion] Después de poner en juego un objeto Libro: descubre 1 pista en tu lugar.', ambientacion: '«Está todo escrito. Solo hay que encontrarlo.»', historia: 'Bruno guarda los diarios de todos los fareros. Falta uno, el del último invierno.' });
  add('personaje', 0, 0, { titulo: 'Amara Oyá', ilustracion: 'Retrato guerrera IA', ilustracion_b: 'Retrato guerrera IA', subtitulo: 'La capitana', clase: 'Guerrero', mente: '2', saber: '2', fuerza: '5', destreza: '3', salud: '9', animo: '5', rasgos: 'Soldado. Veterana.', texto: '[reaccion] Después de derrotar a un adversario: recupera 1 de ánimo.', ambientacion: '«Detrás de mí. Siempre.»', historia: 'Amara defendió esta costa durante veinte años. Conoce cada cala y a cada contrabandista.' });
  add('personaje', 0, 0, { titulo: 'Ilan', ilustracion: 'Retrato guardabosques IA', ilustracion_b: 'Retrato guardabosques IA', subtitulo: 'El guardabosques', clase: 'Pícaro', mente: '2', saber: '3', fuerza: '3', destreza: '5', salud: '6', animo: '7', rasgos: 'Elfo. Cazador.', texto: 'Una vez por ronda, puedes moverte a un lugar conectado sin gastar una acción.', ambientacion: '«El bosque avisa a quien escucha.»', historia: 'Ilan bajó del bosque cuando los pájaros dejaron de volar hacia el mar.' });
  add('personaje', 0, 0, { titulo: 'Sela', ilustracion: 'Retrato hechicera IA', ilustracion_b: 'Retrato hechicera IA', subtitulo: 'La hechicera', clase: 'Mago', mente: '5', saber: '3', fuerza: '1', destreza: '3', salud: '6', animo: '8', rasgos: 'Bruja.', texto: '[reaccion] Después de usar una carta de Acción: recupera 1 de ánimo.', ambientacion: '«No es una maldición. Es una herencia.»', historia: 'Sela enciende velas con los dedos. Una lámpara de faro es otra cosa.' });
  add('personaje', 0, 0, { titulo: 'Grum', ilustracion: 'Retrato orco IA', ilustracion_b: 'Retrato orco IA', subtitulo: 'El guía de la cueva', clase: 'Neutral', mente: '3', saber: '1', fuerza: '5', destreza: '2', salud: '10', animo: '5', rasgos: 'Orco. Minero.', texto: 'Ignora el primer punto de daño que recibas en cada lugar.', ambientacion: '«Grum conoce el camino. Casi siempre.»', historia: 'Bajo el faro hay túneles que no salen en los mapas. Grum excavó la mitad.' });
  add('objeto', 0, 0, { titulo: 'Linterna de aceite', ilustracion: 'Objeto linterna IA', clase: 'Explorador', coste: '2', iconos: 'saber', ranura: 'Mano', rasgos: 'Herramienta.', texto: 'Usos (3 aceite).\n[accion] Gasta 1 aceite: **Buscar.** Tienes +2 [saber] en esta búsqueda.' });
  const hi = add('relato', 0, 0, { titulo: 'La última carta', texto: 'Lee esta carta cuando los jugadores enciendan la lámpara.\n> La luz barre el mar y, por un instante, se ve el barco dar la vuelta.' });
  const col = add('coleccion', X, g('defectos').y + 200, { nombre: 'Costa brava', icono: 'Conjunto ola' });
  addLink(col.id, ref.id, 'colecciones');
  [tr, en, eu].forEach(c => setCardColeccion(c, col.id));
  const h = board('avance');
  h.edges.push({ id: uid(), from: p1.id, to: p2.id });
  const m = board('mapa'); m.pos[l1.id] = { x: 300, y: 40 }; m.pos[l2.id] = { x: 60, y: 480 }; m.pos[l3.id] = { x: 540, y: 480 };
  m.edges.push({ id: uid(), from: l1.id, to: l2.id, both: true }, { id: uid(), from: l1.id, to: l3.id, both: true }, { id: uid(), from: l2.id, to: l3.id, both: false });
  // De izquierda a derecha: grupos de la colección, colección, Ficha de escenario y grupos generales
  const pon = (n, x, y) => { n.x = x; n.y = y; };
  pon(col, 340, 120); pon(ref, 720, 40);
  let yc = 40, yg = 40;
  P.nodes.filter(n => KINDS[n.kind].group).forEach(n => { if (P.links.some(l => l.from === n.id && l.to === col.id)) { pon(n, 0, yc); yc += 170; } else { pon(n, 1120, yg); yg += 150; } });
  ensureSimbolos();
  invalidate();
}
