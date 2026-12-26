// HeroCard (herocard.html, HERO en core.js): los personajes con sus cartas propias y sus defectos, y las cartas de cada clase con sus niveles.
// Pestañas: «Cartas por clase» (Objeto, Acción, Talento y Defecto) y «Personajes» (su carta, sus cartas propias y sus defectos).
//  - Familia de niveles: la carta básica y sus mejoras (props.mejoraDe). Una mejora solo guarda lo que cambia (datosFamilia, en model.js):
//    un campo «cambia en cada nivel» cuando alguna mejora lo tiene escrito; si no, es «igual en todos los niveles».
//  - Carta propia o defecto de un personaje: props.deInv = id de su carta. No tiene nivel. Un defecto sin deInv es básico.
//  - La Ficha de escenario está solo por dentro (icono, copyright y primer número): props.sinCarta, no es una carta ni cuenta.
//  - P.prog = 'herocard' distingue estos proyectos de los de EscCard. Los nombres, colores y símbolos de las clases están en clases.js.
const HC = { filtro: '', orden: ['objeto', 'accion', 'talento'], cache: new Map(), scroll: {} };
const HC_NUEVA = { // lo que se escribe en una carta nueva, para que no salgan los textos de ejemplo de la plantilla
  objeto: { titulo: 'Objeto nuevo', subtitulo: '', unico: '', rasgos: '', texto: '', iconos: '', ranura: '', ranura2: '', salud: '', animo: '', coste: '1', ambientacion: '' },
  accion: { titulo: 'Acción nueva', rasgos: '', texto: '', iconos: '', coste: '1', ambientacion: '' },
  talento: { titulo: 'Talento nuevo', subtitulo: '', unico: '', rasgos: '', texto: '', iconos: '', ambientacion: '' },
  personaje: { titulo: 'Personaje nuevo', subtitulo: '', rasgos: '', texto: '', ambientacion: '', historia: '' },
  defecto: { titulo: 'Defecto nuevo', rasgos: '', texto: '', ambientacion: '' },
  defecto_objeto: { titulo: 'Objeto nuevo', subtitulo: '', unico: '', rasgos: '', texto: '', ambientacion: '' },
  defecto_accion: { titulo: 'Acción nueva', subtitulo: '', rasgos: '', texto: '', ambientacion: '' },
  defecto_talento: { titulo: 'Talento nuevo', subtitulo: '', rasgos: '', texto: '', ambientacion: '' },
  defecto_adversario: { titulo: 'Adversario nuevo', rasgos: '', texto: '', ambientacion: '' },
};
const HC_DEB = [['defecto', 'Peligro'], ['defecto_objeto', 'Objeto'], ['defecto_accion', 'Acción'], ['defecto_talento', 'Talento'], ['defecto_adversario', 'Adversario']];
const DEB_BASICA = 'Defecto básico';
const esDeb = c => DEB_KINDS.includes(c?.kind), esClase = c => !!c && HC.orden.includes(c.kind) && !invDe(c);
const invDe = c => { const i = c?.props.deInv && gnode(c.props.deInv); return i?.kind === 'personaje' ? i : null; };
const heroes = () => P.nodes.filter(n => n.kind === 'personaje');
const nivelDe = c => { const v = invDe(c) ? '' : baseData(c).nivel; return v === '' || v == null ? null : +v; };
const claseDe = c => baseData(c).clase || 'Neutral';

// ---------- familias ----------
const basicaO = c => basicaDe(c) || c;
const porNivel = (a, b) => (nivelDe(a) ?? -1) - (nivelDe(b) ?? -1);
const nivelesDe = c => { const b = basicaO(c); return [b, ...P.nodes.filter(n => n.props.mejoraDe === b.id)].sort(porNivel); };
const nivelTxt = v => v == null ? 'sin nivel' : String(v);
// Copia en una mejora todo lo que cambia de «antes» (datos completos) a los de su carta básica
function soloCambios(datos, basica) { const o = {}; for (const k in datos) if (JSON.stringify(datos[k]) !== JSON.stringify(basica[k])) o[k] = datos[k]; return o; }
function nivelMas(c) {
  const fam = nivelesDe(c), b = basicaO(c), ult = fam[fam.length - 1], n = nivelDe(ult); if (n >= 5) return status('El nivel máximo es 5');
  const m = newGNode(b.kind, b.x, b.y, { data: { ...(ult === b ? {} : clone(ult.props.data)), nivel: String(n == null ? 1 : n + 1) }, mejoraDe: b.id });
  if (ult.props.en && ult !== b) { m.props.en = clone(ult.props.en); m.props.enDe = clone(ult.props.enDe || {}); }
  if (fam.length === 1) { // lo que suele cambiar en una mejora ya sale separado
    const d = baseData(b); ['coste', 'iconos', 'texto'].forEach(k => { if (k in tipoNode(b.kind).props.defaults) { m.props.data[k] = b.props.data[k] ??= d[k] ?? ''; if (b.props.en?.[k]) { ponEN(m, k, b.props.en[k]); } } });
  }
  P.nodes.push(m); hcCambio(m.id); status(`Añadido el nivel ${m.props.data.nivel}. Se puede deshacer con Ctrl+Z`);
}
// Quita un nivel. Si es la carta básica, la siguiente ocupa su sitio con todos sus datos
function nivelMenos(c) {
  const fam = nivelesDe(c); if (fam.length < 2) return hcBorrar(c.id);
  if (!c.props.mejoraDe) {
    const [b, ...otras] = [c, ...fam.filter(x => x !== c)], nueva = otras[0], entera = x => ({ ...b.props.data, ...x.props.data }), enB = b.props.en || {}, enDeB = b.props.enDe || {};
    // en los demás idiomas: una mejora con texto propio y sin traducir no hereda la traducción de la básica
    const conEN = x => Object.fromEntries(Object.entries({ ...enB, ...(x.props.en || {}) }).filter(([k]) => x.props.en?.[k] || !(k in x.props.data)));
    const datos = otras.map(entera), ens = otras.map(conEN), N = datos[0];
    for (const o of datos.slice(1)) for (const k in N) if (!(k in o)) o[k] = tipoNode(b.kind).props.defaults[k] ?? '';
    otras.forEach((x, i) => {
      x.props.data = i ? { ...soloCambios(datos[i], N), nivel: datos[i].nivel } : datos[i];
      const en = i ? soloCambios(ens[i], ens[0]) : ens[i]; delete x.props.en; if (Object.keys(en).length) x.props.en = en;
      if (x.props.en) x.props.enDe = Object.fromEntries(Object.keys(en).map(k => [k, x.props.enDe?.[k] ?? enDeB[k] ?? huellaTxt(datos[i][k])])); else delete x.props.enDe;
      if (i) x.props.mejoraDe = nueva.id; else delete x.props.mejoraDe;
      if (!x.props.maq && b.props.maq && !i) x.props.maq = clone(b.props.maq);
      if (!x.props.plantilla && b.props.plantilla && !i) x.props.plantilla = b.props.plantilla;
    });
    const i = P.nodes.indexOf(b); P.nodes = P.nodes.filter(x => x !== nueva); P.nodes.splice(i, 0, nueva); // conserva su sitio en el orden
  }
  removeNode(c.id); const queda = fam.find(x => x !== c); hcCambio(queda.id);
}
const mejorasDe = c => nivelesDe(c).filter(x => x.props.mejoraDe);
const cambiaEnNivel = (c, k) => mejorasDe(c).some(m => k in m.props.data || k in (m.props.en || {}));
function separarCampo(c, k) {
  const b = basicaO(c), v = b.props.data[k] ?? baseData(b)[k] ?? ''; b.props.data[k] = v;
  mejorasDe(c).forEach(m => { if (!(k in m.props.data)) { m.props.data[k] = v; if (b.props.en?.[k]) { ponEN(m, k, b.props.en[k]); } } }); hcCambio();
}
function igualarCampo(c, k) {
  const fam = nivelesDe(c), vs = new Set(fam.map(x => JSON.stringify([baseData(x)[k] ?? '']))), b = basicaO(c);
  if (vs.size > 1 && !confirm(`Todos los niveles quedarán como el nivel más bajo: «${String(baseData(b)[k] ?? '').slice(0, 80) || '(vacío)'}». ¿Seguir?`)) return;
  mejorasDe(c).forEach(m => { delete m.props.data[k]; ponEN(m, k, ''); }); hcCambio();
}

// ---------- orden y numeración ----------
// Personajes (cada uno con sus cartas propias y sus defectos), cartas de clase y, al final, defectos básicos.
// Mejoras (nivel 1 o más): todas detrás de las de nivel 0 o, con r.props.mejoras = 'juntas', cada una detrás de su carta básica.
const propiasDe = i => P.nodes.filter(n => n.props.deInv === i.id && !esDeb(n)).sort((a, b) => HC.orden.indexOf(a.kind) - HC.orden.indexOf(b.kind));
const defectosDe = i => P.nodes.filter(n => n.props.deInv === i.id && esDeb(n));
const defBasicos = () => P.nodes.filter(n => esDeb(n) && !invDe(n));
const familias = (clase, kind) => P.nodes.filter(n => esClase(n) && !basicaDe(n) && (!clase || claseDe(n) === clase) && (!kind || n.kind === kind)).sort((a, b) => HC.orden.indexOf(a.kind) - HC.orden.indexOf(b.kind));
function ordenHeroes(r) {
  const cl = Object.keys(CLASES).flatMap(c => familias(c)).flatMap(nivelesDe), mej = c => (nivelDe(c) || 0) > 0;
  const cs = [...heroes().flatMap(i => [i, ...propiasDe(i), ...defectosDe(i)]), ...(r.props.mejoras === 'juntas' ? cl : [...cl.filter(c => !mej(c)), ...cl.filter(mej)]), ...defBasicos()];
  return [...new Set([...cs, ...P.nodes.filter(n => isCard(n) && n.kind !== 'referencia')])];
}
// Un número por carta: las copias llevan todas el mismo
function planHeroes(r, num, pad) {
  const cards = ordenHeroes(r), nums = {}, ini = num;
  cards.forEach(c => { const k = copiasDe(c), n = String(num++).padStart(pad, '0'); nums[c.id] = { numero: n, numeros: Array(k).fill(n), rango: n, posicion: '', posiciones: Array(k).fill(''), escenarioId: r.id }; });
  const t = { b: r, cards, k: cards.length, ini, fin: num - 1, fijo: false };
  return { tramos: [t], nums, pisan: [], huecos: [], min: ini, max: num - 1 };
}
function proyectoHeroes(lib) {
  P = { prog: 'herocard', version: 9, tema: TEMA_NUEVO, library: lib || {}, nodes: [], links: [], view: { x: 40, y: 150, z: 0.75 }, tipos: {}, mapa: { pos: {}, edges: [] }, avance: { pos: {}, edges: [] } };
  ensureTipos(); const r = newGNode('referencia', 40, 120, { data: { titulo: '' }, sinCarta: true }); P.nodes.push(r);
  ensureGroups(true); invalidate();
}
// Proyecto de ejemplo: dos personajes con lo suyo, unas cuantas cartas de clase con niveles y dos defectos básicos. Lleva los textos en los dos idiomas
function exampleHeroes() {
  proyectoHeroes(); P.nombre = 'Gente del faro'; referencias()[0].props.icono = 'Escenario faro';
  const add = (kind, data, en, props = {}) => { const n = newGNode(kind, 0, 0, { data: { ...clone(HC_NUEVA[kind]), ...data }, ...props }); P.nodes.push(n); Object.entries(en).forEach(([k, v]) => ponEN(n, k, v)); return n; };
  const nora = add('personaje', { titulo: 'Nora Vidal', subtitulo: 'La cartógrafa', clase: 'Explorador', ilustracion: 'Retrato cartografa IA', ilustracion_b: 'Retrato cartografa IA', mente: '3', saber: '4', fuerza: '2', destreza: '3', salud: '7', animo: '7', rasgos: 'Viajera.', texto: '[reaccion] Después de entrar en un lugar por primera vez: roba 1 carta.\nEfecto de [exito]: +1. Puedes mirar la primera carta de tu mazo.', ambientacion: '«Todo mapa empieza con un paso.»', texto_b: '**Tamaño del mazo:** 30.\n**Opciones:** cartas de clase Explorador y Neutral, de nivel 0–5.\n**Obligatorias:** El cuaderno de Nora, Un hueco en el mapa y 1 defecto básico al azar.', historia: 'Nora dibuja costas que nadie ha pisado. Cuando el faro se apagó, su mapa dejó de coincidir con la orilla.' },
    { subtitulo: 'The mapmaker', rasgos: 'Traveler.', texto: '[reaccion] After you enter a location for the first time: draw 1 card.\n[exito] effect: +1. You may look at the top card of your deck.', ambientacion: '“Every map starts with one step.”', texto_b: '**Deck size:** 30.\n**Options:** Explorer and Neutral class cards, level 0–5.\n**Required:** Nora’s Notebook, A Gap in the Map and 1 random basic flaw.', historia: 'Nora draws coasts where nobody has set foot. When the lighthouse went dark, her map no longer matched the shore.' });
  const bruno = add('personaje', { titulo: 'Bruno Salas', subtitulo: 'El archivero', clase: 'Erudito', ilustracion: 'Retrato erudito IA', ilustracion_b: 'Retrato erudito IA', mente: '3', saber: '5', fuerza: '2', destreza: '2', salud: '5', animo: '9', rasgos: 'Estudioso.', texto: '[reaccion] Después de poner en juego un objeto *Libro*: descubre 1 pista en tu lugar.', ambientacion: '«Está todo escrito. Solo hay que encontrarlo.»', texto_b: '**Tamaño del mazo:** 30.\n**Opciones:** cartas de clase Erudito y Neutral, de nivel 0–5.\n**Obligatorias:** Nota al margen, El otro Bruno y 1 defecto básico al azar.', historia: 'Bruno guarda los diarios de todos los fareros. Al último le falta una página, y es la de anoche.' },
    { subtitulo: 'The archivist', rasgos: 'Scholar.', texto: '[reaccion] After you play a *Book* item: discover 1 clue at your location.', ambientacion: '“It is all written down. You just have to find it.”', texto_b: '**Deck size:** 30.\n**Options:** Scholar and Neutral class cards, level 0–5.\n**Required:** Note in the Margin, The Other Bruno and 1 random basic flaw.', historia: 'Bruno keeps the logs of every lighthouse keeper. The last one is missing a page: last night’s.' });
  add('objeto', { titulo: 'El cuaderno de Nora', unico: 'unico', coste: '2', iconos: 'saber saber comodin', ranura: 'Mano', ilustracion: 'Objeto brujula IA', rasgos: 'Objeto. Mapa.', texto: 'Solo en el mazo de Nora Vidal.\n[libre] Agota El cuaderno de Nora: muévete a un lugar conectado que ya hayas visitado.', ambientacion: 'Las esquinas huelen a sal.' }, { titulo: 'Nora’s Notebook', rasgos: 'Item. Map.', texto: 'Nora Vidal deck only.\n[libre] Exhaust Nora’s Notebook: move to a connected location you have already visited.', ambientacion: 'The corners smell of salt.' }, { deInv: nora.id });
  add('defecto', { titulo: 'Un hueco en el mapa', ilustracion: 'Objetivo llave IA', rasgos: 'Obsesión.', texto: '**Revelación** – Pon esta carta en tu zona de juego. No puedes descubrir pistas en los lugares que ya habías visitado.\n[accion][accion]: Descarta Un hueco en el mapa.' }, { titulo: 'A Gap in the Map', rasgos: 'Obsession.', texto: '**Revelation** – Put this card into play in your play area. You cannot discover clues at locations you had already visited.\n[accion][accion]: Discard A Gap in the Map.' }, { deInv: nora.id });
  add('talento', { titulo: 'Nota al margen', iconos: 'mente saber comodin', ilustracion: 'Talento libro IA', rasgos: 'Innato.', texto: 'Solo en el mazo de Bruno Salas.\nSi superas la prueba, busca un objeto *Libro* en las 6 primeras cartas de tu mazo y ponlo en tu mano.' }, { titulo: 'Note in the Margin', rasgos: 'Innate.', texto: 'Bruno Salas deck only.\nIf the test succeeds, search the top 6 cards of your deck for a *Book* item and add it to your hand.' }, { deInv: bruno.id });
  add('defecto_adversario', { titulo: 'El otro Bruno', ilustracion: 'Defecto espejo IA', rasgos: 'Reflejo.', combate: '3', vida: '3', evitar: '2', herida: '0', miedo: '2', texto: 'Presa: solo Bruno Salas.\nCazador.' }, { titulo: 'The Other Bruno', rasgos: 'Reflection.', texto: 'Prey: Bruno Salas only.\nHunter.' }, { deInv: bruno.id });
  const clase = (kind, data, en, ...mejoras) => { const c = add(kind, { nivel: '0', ...data }, en); mejoras.forEach(([d, e]) => { const m = newGNode(kind, 0, 0, { data: d, mejoraDe: c.id }); P.nodes.push(m); Object.entries(e).forEach(([k, v]) => ponEN(m, k, v)); }); };
  clase('accion', { titulo: 'Atrancar la puerta', clase: 'Guerrero', coste: '1', iconos: 'fuerza destreza', copias: '2', ilustracion: 'Accion puerta IA', rasgos: 'Táctica.', texto: 'Evita automáticamente a un adversario sin *Élite* que esté en tu lugar.', ambientacion: 'Aguantará. Un rato.' }, { titulo: 'Bar the Door', rasgos: 'Tactic.', texto: 'Automatically evade a non-*Elite* foe at your location.', ambientacion: 'It will hold. For a while.' });
  clase('talento', { titulo: 'Jugada pensada', clase: 'Erudito', iconos: 'saber', copias: '2', ilustracion: 'Talento ajedrez IA', rasgos: 'Práctica.', texto: 'Máximo 1 por prueba.\nSi superas la prueba, roba 1 carta.' }, { titulo: 'Planned Move', rasgos: 'Practiced.', texto: 'Max 1 per test.\nIf the test succeeds, draw 1 card.' },
    [{ nivel: '1', iconos: 'saber saber', texto: 'Máximo 1 por prueba.\nSi superas la prueba, roba 1 carta.' }, { texto: 'Max 1 per test.\nIf the test succeeds, draw 1 card.' }], [{ nivel: '3', iconos: 'saber saber comodin', texto: 'Máximo 1 por prueba.\nSi superas la prueba, roba 2 cartas.' }, { texto: 'Max 1 per test.\nIf the test succeeds, draw 2 cards.' }]);
  clase('accion', { titulo: 'Hoguera en la playa', clase: 'Mago', coste: '2', iconos: 'mente', copias: '2', ilustracion: 'Accion hoguera IA', rasgos: 'Hechizo.', texto: 'Cada jugador de tu lugar recupera 1 de ánimo.' }, { titulo: 'Fire on the Beach', rasgos: 'Spell.', texto: 'Each player at your location heals 1 spirit.' },
    [{ nivel: '2', coste: '1', iconos: 'mente comodin', texto: 'Cada jugador de tu lugar recupera 2 de ánimo.' }, { texto: 'Each player at your location heals 2 spirit.' }]);
  clase('objeto', { titulo: 'Linterna de aceite', clase: 'Explorador', coste: '2', iconos: 'saber', copias: '2', ranura: 'Mano', ilustracion: 'Objeto linterna IA', rasgos: 'Objeto. Herramienta.', texto: 'Usos (3 aceite).\n[accion] Gasta 1 aceite: **Buscar.** Tienes +2 [saber] en esta búsqueda.' }, { titulo: 'Oil Lantern', rasgos: 'Item. Tool.', texto: 'Uses (3 oil).\n[accion] Spend 1 oil: **Search.** You get +2 [saber] for this search.' },
    [{ nivel: '2', coste: '2', iconos: 'saber saber', texto: 'Usos (4 aceite).\n[accion] Gasta 1 aceite: **Buscar.** Tienes +3 [saber] en esta búsqueda. Si la superas por 2 o más, descubre 1 pista más.' }, { texto: 'Uses (4 oil).\n[accion] Spend 1 oil: **Search.** You get +3 [saber] for this search. If you succeed by 2 or more, discover 1 additional clue.' }]);
  add('defecto', { subtipo: DEB_BASICA, titulo: 'Miedo a las alturas', ilustracion: 'Defecto altura IA', rasgos: 'Fobia.', texto: '**Revelación** – Pon esta carta en tu zona de juego. Tienes –1 [destreza] en los lugares *Torre*.\n[accion][accion]: Descarta Miedo a las alturas.' }, { titulo: 'Fear of Heights', rasgos: 'Phobia.', texto: '**Revelation** – Put this card into play in your play area. You get –1 [destreza] at *Tower* locations.\n[accion][accion]: Discard Fear of Heights.' });
  invalidate();
}
// ¿Este archivo es del otro programa? Lo dice y no lo abre
const esDeHeroes = o => o?.prog === 'herocard';
function deOtroPrograma(o) {
  const suyo = esDeHeroes(o); if (suyo === HERO) return false;
  const m = modal(suyo ? 'Es un proyecto de personajes' : 'Es un proyecto de escenario', `<p>Este archivo se abre con <b>${suyo ? 'HeroCard' : 'EscCard'}</b>. No se ha cambiado nada.</p><div class="row"><button class="primary" data-otro>Abrir ${suyo ? 'HeroCard' : 'EscCard'} ↗</button></div>`);
  m.querySelector('[data-otro]').onclick = () => { m.style.display = 'none'; window.open(suyo ? 'herocard.html' : 'esccard.html', suyo ? 'herocard' : 'esccard'); };
  return true;
}
// Los proyectos guardados de este programa. r = respuesta de api/proyectos
const soloMios = r => { const s = new Set(r.heroes || []); return r.proyectos.filter(p => s.has(p) === HERO); };

// ---------- crear, duplicar, borrar y elegir ----------
function hcCambio(sel) { if (sel !== undefined) G.sel = sel; invalidate(); G.thumbCache.clear(); commit(); renderMain(); renderInspector(); }
function hcNueva(kind, extra = {}, props = {}) {
  const n = newGNode(kind, 0, 0, { data: { ...clone(HC_NUEVA[kind]), ...extra }, ...props }); P.nodes.push(n); hcCambio(n.id); hcVer(n.id); return n;
}
const nuevaDeClase = (kind, clase) => { if (HC.filtro && HC.filtro !== kind) HC.filtro = ''; hcNueva(kind, { clase, nivel: '0' }); };
const nuevaDeb = (kind, inv) => hcNueva(kind, inv ? {} : { subtipo: DEB_BASICA }, inv ? { deInv: inv } : {});
const nuevoHeroe = clase => {
  const n = nomClase(clase), en = IDIOMA === 'en', neu = nomClase('Neutral');
  hcNueva('personaje', { clase, texto_b: en ? `**Deck size:** 30.\n**Options:** ${clase === 'Neutral' ? '' : TR(n) + ' and '}${TR(neu)} class cards, level 0–5.\n**Required:** their own cards and 1 random basic flaw.`
    : `**Tamaño del mazo:** 30.\n**Opciones:** cartas de clase ${clase === 'Neutral' ? '' : n + ' y '}${neu}, de nivel 0–5.\n**Obligatorias:** sus cartas propias, su defecto y 1 defecto básico al azar.` });
};
function hcDuplicar(id) {
  const c = gnode(id); if (!c || c.kind === 'referencia') return; const mapa = {}, copia = x => { const m = clone(x); m.id = mapa[x.id] = uid(); delete m.props.notas; return m; };
  const cs = c.kind === 'personaje' ? [c, ...propiasDe(c), ...defectosDe(c)] : esClase(c) ? nivelesDe(c) : [c], jefe = c.kind === 'personaje' ? c : basicaO(c);
  const ns = cs.map(copia); ns.forEach(n => { if (mapa[n.props.mejoraDe]) n.props.mejoraDe = mapa[n.props.mejoraDe]; if (mapa[n.props.deInv]) n.props.deInv = mapa[n.props.deInv]; });
  const j = ns[cs.indexOf(jefe)]; j.props.data.titulo = cardTitle(jefe) + ' (copia)'; P.nodes.push(...ns); hcCambio(j.id); hcVer(j.id);
}
function hcBorrar(id) {
  const c = gnode(id); if (!c || !isCard(c) || c.kind === 'referencia') return;
  const cs = c.kind === 'personaje' ? [c, ...propiasDe(c), ...defectosDe(c)] : esClase(c) ? nivelesDe(c) : [c];
  if (cs.length > 1 && !confirm(c.kind === 'personaje' ? `¿Borrar «${cardTitle(c)}» con sus ${cs.length - 1} cartas propias y defectos?` : `¿Borrar «${cardTitle(c)}» con sus ${cs.length} niveles?`)) return;
  cs.forEach(x => removeNode(x.id)); hcCambio(null); status(`${cs.length === 1 ? 'Carta borrada' : cs.length + ' cartas borradas'} (Ctrl+Z para deshacer)`);
}
// Mueve una familia, o una carta de un personaje, dentro de su lista (la clase y el tipo no cambian)
function hcMover(c, d) {
  const b = basicaO(c), ls = b.kind === 'personaje' ? heroes() : esDeb(b) ? (invDe(b) ? defectosDe(invDe(b)) : defBasicos()) : invDe(b) ? propiasDe(invDe(b)).filter(x => x.kind === b.kind) : familias(claseDe(b), b.kind);
  const o = ls[ls.indexOf(b) + d]; if (!o) return status(d < 0 ? 'Ya es la primera' : 'Ya es la última');
  const i = P.nodes.indexOf(b), j = P.nodes.indexOf(o); P.nodes[i] = o; P.nodes[j] = b; hcCambio();
}
function hcElegir(id) { if (G.sel === id) return; G.sel = id; $$('#hero [data-c]').forEach(e => e.classList.toggle('sel', !!id && e.dataset.c === basicaO(gnode(id)).id)); renderInspector(); $('#inspector').scrollTop = 0; }
function hcVer(id) { const c = gnode(id); $(`#hero [data-c="${basicaO(c).id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
// Desde el buscador y «Revisar»
function hcIr(id) {
  const c = gnode(id); if (!c) return; HC.filtro = ''; G.sel = id; setTab(c.kind === 'personaje' || invDe(c) ? 'heroes' : 'clases'); hcVer(id);
}
function heroKey(e) {
  if (e.key === 'Escape') return hcElegir(null);
  if (!G.sel || !gnode(G.sel)) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const c = gnode(G.sel); return c.props.mejoraDe ? nivelMenos(c) : hcBorrar(c.id); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); hcDuplicar(G.sel); }
}

// ---------- miniaturas ----------
// zona: una misma carta puede salir a la vez en la pantalla y en el panel
function hcMini(c, w, f = 0, zona = '') {
  const r = resolveCard(c), S = sizeOf(r), k = w / S.w, ck = [zona, c.id, f].join(), key = JSON.stringify([w, r.faces[f], faceDataOf(r, f)]) + Object.keys(ASSETS).length + temaClave() + ajClave();
  let el = HC.cache.get(ck); if (el?.dataset.key === key) return el;
  el = document.createElement('div'); el.className = 'hcmini'; el.dataset.key = key; el.style.cssText = `width:${w}px;height:${Math.round(S.h * k)}px`;
  el.innerHTML = `<div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${k})">${cardHTML(r, f)}</div>`; el._fresh = true; HC.cache.set(ck, el); return el;
}
function hcPon(host) { // cada <i data-mini="id" data-w data-f> se cambia por su miniatura
  host.querySelectorAll('i[data-mini]').forEach(i => { const el = hcMini(gnode(i.dataset.mini), +i.dataset.w, +(i.dataset.f || 0), i.dataset.z || ''); i.replaceWith(el); if (el._fresh) { autofit(el.firstChild); el._fresh = false; } });
}
const iconoClase = c => { const ic = assetByName('clase_' + CLASES[c]); return ic ? `<img src="${ic}" alt="">` : ''; };
const cuantasHc = n => `${n} carta${n === 1 ? '' : 's'}`;

// ---------- pantalla ----------
function renderHero() {
  const box = $('#hero'); if (!box) return;
  const antes = box.querySelector('.hccuerpo'); if (antes && HC.de) HC.scroll[HC.de] = [antes.scrollLeft, antes.scrollTop];
  const vivas = new Set(P.nodes.map(n => n.id)); for (const k of HC.cache.keys()) if (!vivas.has(k.split(',')[1])) HC.cache.delete(k);
  const nb = numbering(); box.innerHTML = TAB === 'heroes' ? hcHeroesHTML(nb) : hcClasesHTML(nb); hcPon(box); HC.de = TAB;
  const c = box.querySelector('.hccuerpo'), s = HC.scroll[TAB]; if (c && s) { c.scrollLeft = s[0]; c.scrollTop = s[1]; }
}
const hcSel = c => G.sel && gnode(G.sel) && basicaO(gnode(G.sel)) === c ? ' sel' : '';
function hcCartaHTML(c, nb, w = 128) { // una carta suelta, sin niveles
  return `<div class="hcfam${hcSel(c)}" data-c="${c.id}"><div class="hcpila"><i data-mini="${c.id}" data-w="${w}"></i></div><b translate="no">${esc(cardTitle(c))}</b><small>nº ${esc(nb[c.id]?.numero || '—')} · ${esc(KINDS[c.kind].label.replace(/^Defecto \((.+)\)$/, '$1').replace(/^Defecto$/, 'Peligro').replace(/^./, x => x.toUpperCase()))}</small></div>`;
}
function hcFamHTML(b, nb) {
  const fam = nivelesDe(b), sep = 13;
  return `<div class="hcfam${hcSel(b)}" data-c="${b.id}"><div class="hcpila" style="padding:0 ${sep * (fam.length - 1)}px ${sep * (fam.length - 1)}px 0">${fam.map((c, i) => `<span style="z-index:${9 - i};${i ? `position:absolute;left:${sep * i}px;top:${sep * i}px` : 'position:relative;display:block'}"><i data-mini="${c.id}" data-w="128"></i></span>`).join('')}</div>
    <b translate="no">${esc(cardTitle(b))}</b><small>${fam.map(c => `<span class="hcniv" title="nº ${esc(nb[c.id]?.numero || '—')}">${nivelTxt(nivelDe(c))}</span>`).join(' → ')}</small></div>`;
}
function hcClasesHTML(nb) {
  const f = HC.filtro, F = [['', 'Todas'], ['objeto', 'Objeto'], ['accion', 'Acción'], ['talento', 'Talento'], ['deb', 'Defecto']];
  const n = k => k === 'deb' ? P.nodes.filter(esDeb).length : P.nodes.filter(c => k ? c.kind === k && esClase(c) : esClase(c) || esDeb(c)).length;
  const clases = Object.keys(CLASES).filter(c => usaClase(c) || familias(c).length);
  const cols = f === 'deb' ? '' : `<div class="hccols">${clases.map(c => { const fs = familias(c, f), t = fs.reduce((s, x) => s + nivelesDe(x).length, 0);
    return `<section class="hccol" style="--cl:${colClase(CLASES[c])}"><header>${iconoClase(c)}<b>${esc(nomClase(c))}</b><small>${t || ''}</small></header>
      <div class="hcmas">${(f ? [f] : HC.orden).map(k => `<button data-nueva="${k}" data-clase="${c}" title="Carta nueva de ${KINDS[k].label}, de nivel 0">+ ${KINDS[k].label}</button>`).join('')}</div>
      ${fs.map(x => hcFamHTML(x, nb)).join('')}</section>`; }).join('')}</div>`;
  const conDeb = heroes().filter(i => defectosDe(i).length), bas = defBasicos();
  const debs = `<section class="hcdebs"><h3>Defectos básicos</h3><div class="hcmas">${HC_DEB.map(([k, l]) => `<button data-nuevod="${k}">+ ${l}</button>`).join('')}</div>
    ${bas.length ? `<div class="hcfila">${bas.map(c => hcCartaHTML(c, nb)).join('')}</div>` : '<p class="suave">Aún no hay ninguno. No tienen clase ni nivel, y le pueden tocar a cualquier personaje.</p>'}
    ${conDeb.map(i => `<h3>Defectos de <span translate="no">${esc(cardTitle(i))}</span></h3><div class="hcfila">${defectosDe(i).map(c => hcCartaHTML(c, nb)).join('')}</div>`).join('')}</section>`;
  return `<div class="hcfiltros">${F.map(([k, l]) => `<button data-filtro="${k}" class="${f === k ? 'on' : ''}">${l} <small>${n(k)}</small></button>`).join('')}</div><div class="hccuerpo">${f === 'deb' ? debs : cols + (f ? '' : debs)}</div>`;
}
function hcHeroesHTML(nb) {
  const is = heroes();
  return `<div class="hcfiltros"><span>Personaje nuevo:</span>${Object.keys(CLASES).filter(usaClase).map(c => `<button data-nuevoheroe="${c}">${iconoClase(c)}<span>${esc(nomClase(c))}</span></button>`).join('')}</div>
    <div class="hccuerpo">${is.length ? is.map(i => { const ps = propiasDe(i), ds = defectosDe(i);
      return `<section class="hcinv" style="--cl:${colClase(CLASES[claseDe(i)] || 'neutral')}"><header>${iconoClase(claseDe(i))}<b translate="no">${esc(cardTitle(i))}</b><small>${cuantasHc(1 + ps.length + ds.length)}</small></header>
      <div class="hcinvg"><div class="hcfam hcper${hcSel(i)}" data-c="${i.id}"><i data-mini="${i.id}" data-w="300"></i><i data-mini="${i.id}" data-w="300" data-f="1"></i><small>nº ${esc(nb[i.id]?.numero || '—')} · anverso y reverso</small></div>
      <div class="hcsuyas"><h4>Sus cartas propias <small>sin nivel</small></h4><div class="hcfila">${ps.map(c => hcCartaHTML(c, nb)).join('')}<div class="hcmas">${HC.orden.map(k => `<button data-nuevap="${k}" data-inv="${i.id}">+ ${KINDS[k].label}</button>`).join('')}</div></div>
      <h4>Sus defectos</h4><div class="hcfila">${ds.map(c => hcCartaHTML(c, nb)).join('')}<div class="hcmas">${HC_DEB.map(([k, l]) => `<button data-nuevod="${k}" data-inv="${i.id}">+ ${l}</button>`).join('')}</div></div></div></div></section>`; }).join('')
    : '<p class="hcvacio">Aún no hay personajes. Elige una clase arriba para crear el primero: su carta, sus cartas propias y sus defectos van juntos.</p>'}</div>`;
}
function bindHero() {
  $('#btnHero').onclick = () => window.open('herocard.html', 'herocard'); $('#btnPrint4').onclick = () => window.open('printcard.html', 'printcard');
  $('#btnClases').onclick = abrirClases;
  if (!HERO) return;
  $('#hero').onclick = e => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (d) {
      if (d.filtro != null) { HC.filtro = d.filtro; HC.scroll = {}; HC.de = null; return renderHero(); }
      if (d.nueva) return nuevaDeClase(d.nueva, d.clase);
      if (d.nuevod) return nuevaDeb(d.nuevod, d.inv);
      if (d.nuevap) return hcNueva(d.nuevap, {}, { deInv: d.inv });
      if (d.nuevoheroe) return nuevoHeroe(d.nuevoheroe);
    }
    const c = e.target.closest('[data-c]'); hcElegir(c ? c.dataset.c : null);
  };
  $('#hero').ondblclick = e => { const c = e.target.closest('[data-c]'); if (c) openCardEditor(c.dataset.c); };
}

// ---------- panel derecho ----------
// Sin nada elegido: datos comunes, numeración y lista de cartas
function hcPanelProyecto(p) {
  const r = referencias()[0], nb = numbering(), cs = ordenHeroes(r), j = r.props.mejoras === 'juntas';
  const row = html => { p.insertAdjacentHTML('beforeend', html); return p.lastElementChild; };
  row(`<h3>Todas las cartas</h3><div class="hint">Clic en una carta: sus datos y sus niveles aquí. Doble clic: abrirla en grande.</div>`);
  const d = row(`<div><div class="field"><label>Icono de la colección (abajo, junto al número)</label><div class="row"><select data-ico>${assetOptions(r.props.icono || '', true, folderFor('icono_escenario'))}</select>${r.props.icono ? `<img class="thumb" src="${assetByName(r.props.icono) || ''}"/>` : ''}</div></div>
    <div class="field"><label>Copyright</label><input data-cop type="text" style="width:100%"></div>
    <h3>Numeración</h3><div class="field"><label>Primer número <input data-ini type="number" min="1" value="${esc(r.props.inicio ?? 1)}"></label></div>
    <div class="hcelige"><button data-mej="final" class="${j ? '' : 'on'}">Mejoras al final</button><button data-mej="juntas" class="${j ? 'on' : ''}">Cada mejora detrás de su carta básica</button></div>
    <div class="hint">Primero cada personaje con sus cartas, después las cartas por clase y al final los defectos básicos. Las copias de una carta llevan el mismo número.</div>
    <ol class="order hclista">${cs.map(c => `<li data-ir="${c.id}"><span><i class="dot" style="background:${KINDS[c.kind].color}"></i><span translate="no">${esc(cardTitle(c))}</span>${nivelDe(c) != null && esClase(c) ? ` <em>nivel ${nivelDe(c)}</em>` : ''}</span><small>nº ${esc(nb[c.id]?.numero || '')}${copiasDe(c) > 1 ? ' · ×' + copiasDe(c) : ''}</small></li>`).join('')}</ol></div>`);
  d.querySelector('[data-cop]').value = r.props.copyright || '';
  d.onchange = e => { const t = e.target.dataset; if (t.ico != null) r.props.icono = e.target.value; if (t.cop != null) r.props.copyright = e.target.value; if (t.ini != null) r.props.inicio = Math.max(1, parseInt(e.target.value) || 1); hcCambio(); };
  d.onclick = e => { const m = e.target.closest('[data-mej]'), i = e.target.closest('[data-ir]'); if (m) { r.props.mejoras = m.dataset.mej; hcCambio(); } if (i) hcIr(i.dataset.ir); };
}
// Una familia: sus niveles uno al lado de otro, lo que es igual en todos y lo que cambia
const HC_JUNTOS = new Set(['clase', 'marco', 'trasera', 'copias']); // siempre iguales en toda la familia
function hcPanelFamilia(p, c) {
  const b = basicaO(c), fam = nivelesDe(b), varios = fam.length > 1, w = fam.length === 1 ? 250 : fam.length === 2 ? 190 : 126;
  p.insertAdjacentHTML('beforeend', `<h3 style="color:${KINDS[b.kind].color}">${KINDS[b.kind].label}</h3><div class="hcniveles"></div>
    <div class="row"><button data-a="mas" class="primary" ${(nivelDe(fam[fam.length - 1]) ?? 0) >= 5 ? 'disabled' : ''} title="Copia el último nivel; después cambias solo lo que sea distinto">+ Añadir nivel</button><button data-a="dup" title="Crea otra carta igual, con todos sus niveles (Ctrl+D)">⧉ Duplicar</button><button data-a="png">PNG</button><button data-a="ant" title="Antes en su clase">▲</button><button data-a="sig" title="Después en su clase">▼</button></div>`);
  const tira = p.querySelector('.hcniveles');
  const pinta = () => {
    tira.innerHTML = fam.map(x => `<div class="hcnivel${varios && x === c ? ' sel' : ''}" data-n="${x.id}"><i data-mini="${x.id}" data-w="${w}" data-z="p"></i>
      <div class="hcpie"><label>Nivel <select data-nivel="${x.id}">${['', '0', '1', '2', '3', '4', '5'].map(v => `<option value="${v}" ${v === (nivelDe(x) == null ? '' : String(nivelDe(x))) ? 'selected' : ''}>${v === '' ? '–' : v}</option>`).join('')}</select></label>
      <button data-ed="${x.id}" title="Abrir en grande y mover textos solo de esta carta">✎</button>${varios ? `<button data-quita="${x.id}" class="danger" title="Quitar este nivel">✕</button>` : ''}</div></div>`).join(''); hcPon(tira);
  };
  pinta();
  const rep = nivelRepetido(fam); if (rep != null) p.insertAdjacentHTML('beforeend', `<div class="nav rv-aviso">⚠ Hay dos cartas de nivel ${rep} en esta familia</div>`);
  p.onchange = e => { const id = e.target.dataset?.nivel; if (!id) return; gnode(id).props.data.nivel = e.target.value; hcCambio(); };
  p.onclick = async e => {
    const q = e.target.closest('button'), d = q?.dataset || {};
    if (d.a === 'mas') return nivelMas(b); if (d.a === 'dup') return hcDuplicar(b.id); if (d.a === 'ant') return hcMover(b, -1); if (d.a === 'sig') return hcMover(b, 1);
    if (d.a === 'png') { for (const x of fam) download(await facePNG(resolveCard(x), 0, 1), fileBase(x) + '.png'); return; }
    if (d.a === 'del') return hcBorrar(b.id);
    if (d.ed) return openCardEditor(d.ed); if (d.quita) return nivelMenos(gnode(d.quita));
    if (d.sep) return separarCampo(b, d.sep); if (d.ig) return igualarCampo(b, d.ig);
    if (d.r0) { const x = gnode(d.r0); if (confirm('¿Quitar todos los ajustes de capas de esta carta y dejarla como su plantilla? Sus textos y datos se mantienen.')) { delete x.props.maq; hcCambio(); } }
  };
  tira.ondblclick = e => { const n = e.target.closest('[data-n]'); if (n && !e.target.closest('.hcpie')) openCardEditor(n.dataset.n); };
  fam.filter(x => x.props.maq).forEach(x => p.insertAdjacentHTML('beforeend', `<div class="auto">Nivel ${nivelTxt(nivelDe(x))}: esta carta tiene <b>ajustes propios</b> de capas. <button data-r0="${x.id}">↺ Resetear a la plantilla</button></div>`));
  plantillaPanel(b, html => { p.insertAdjacentHTML('beforeend', html); return p.lastElementChild; });
  if (IDIOMA === 'en') p.insertAdjacentHTML('beforeend', '<div class="avisoEN">Estás escribiendo los textos en <b>inglés</b>. Imágenes, números y capas son los mismos en los dos idiomas.</div>');
  iconPalette(p);
  const claves = hcOrden([...new Set(fieldsEditor(p, b, pinta, { claves: true }).flatMap(g => g.keys))].filter(k => k !== 'nivel'));
  const cambian = varios ? claves.filter(k => !HC_JUNTOS.has(k) && cambiaEnNivel(b, k)) : [], iguales = claves.filter(k => !cambian.includes(k));
  if (cambian.length) {
    const d = document.createElement('div'); d.className = 'hcbloque cambia'; d.innerHTML = '<h4>Cambia en cada nivel</h4>'; p.appendChild(d);
    cambian.forEach(k => {
      const g = document.createElement('div'); g.className = 'hccampo'; g.innerHTML = `<div class="hccab"><b>${esc(hcNombre(k))}</b><button data-ig="${k}">Igualar en todos</button></div>`; d.appendChild(g);
      fam.forEach(x => fieldsEditor(g, x, pinta, { keys: [k], prep: el => { el.querySelector('label').innerHTML = `Nivel ${nivelTxt(nivelDe(x))}`; el.classList.add('hcuno'); } }));
    });
  }
  const s = document.createElement('div'); s.className = 'hcbloque'; s.innerHTML = varios ? '<h4>Igual en todos los niveles</h4>' : ''; p.appendChild(s);
  fieldsEditor(s, b, pinta, { keys: iguales, prep: (el, k) => { const l = el.querySelector('label'); l.querySelector('.key')?.remove(); l.firstChild.nodeValue = hcNombre(k) + ' '; if (varios && !HC_JUNTOS.has(k)) l.insertAdjacentHTML('beforeend', `<button data-sep="${k}" title="Escribir un valor distinto en cada nivel">Separar</button>`); } });
  p.insertAdjacentHTML('beforeend', `<div class="row" style="margin-top:14px"><button class="danger" data-a="del">Borrar ${varios ? `la carta y sus ${fam.length} niveles` : 'carta'}</button></div>`);
}
const nivelRepetido = fam => { const v = fam.map(nivelDe).filter(x => x != null); return v.find((x, i) => v.indexOf(x) !== i) ?? null; };
const HC_ORDEN = ['titulo', 'subtitulo', 'unico', 'clase', 'coste', 'iconos', 'ranura', 'ranura2', 'salud', 'animo', 'rasgos', 'texto', 'ambientacion', 'ilustracion', 'ilustrador', 'copias'];
const hcOrden = ks => [...HC_ORDEN.filter(k => ks.includes(k)), ...ks.filter(k => !HC_ORDEN.includes(k))];
const hcNombre = k => k === 'iconos' ? 'Iconos de habilidad' : k === 'subtitulo' ? 'Subtítulo' : k === 'unico' ? 'Único (estrella)' : lblCampo(k);
// Selector de iconos de habilidad (hasta 5): clic para añadir, clic en uno puesto para quitarlo
function hcIconos(d, etiqueta, val, pon) {
  let hs = quitaAcentos(val).split(/[\s,;]+/).filter(h => HAB_COLOR[h]).slice(0, 5);
  const g = h => `<span class="hcg">${glifoHTML(h)}</span>`;
  const pinta = () => { d.innerHTML = `<label>${etiqueta}</label><div class="hcicos"><div class="puestos">${hs.map((h, i) => `<button data-q="${i}" title="Quitar ${esc(nomHab(h))}">${g(h)}</button>`).join('') || '<small class="suave">Sin iconos</small>'}</div><div class="poner">${Object.keys(HAB_COLOR).map(h => `<button data-h="${h}" title="Añadir ${esc(nomHab(h))}" ${hs.length > 4 ? 'disabled' : ''}>+${g(h)}</button>`).join('')}</div></div>`; };
  pinta();
  d.addEventListener('click', e => { const b = e.target.closest('.hcicos button'); if (!b) return; e.stopPropagation(); if (b.dataset.q != null) hs.splice(+b.dataset.q, 1); else hs.push(b.dataset.h); const l = d.querySelector('label').innerHTML; pinta(); d.querySelector('label').innerHTML = l; pon(hs.join(' ')); });
}
// De quién es una carta propia o un defecto (en el panel normal de una carta)
function hcDuenoPanel(n, row) {
  if (n.kind === 'personaje') { row(`<div class="row"><button data-a="ant" title="Antes en la lista">▲</button><button data-a="sig" title="Después en la lista">▼</button></div>`).onclick = e => { const a = e.target.dataset.a; if (a) hcMover(n, a === 'ant' ? -1 : 1); }; return; }
  const deb = esDeb(n), cur = invDe(n)?.id || '';
  const d = row(`<div class="field"><label>De quién es</label><div class="row"><select style="flex:1"><option value="">${deb ? 'Básico: para cualquier personaje' : 'De nadie: carta de clase, con niveles'}</option>${heroes().map(i => `<option value="${i.id}" ${i.id === cur ? 'selected' : ''} translate="no">${esc(cardTitle(i))}</option>`).join('')}</select><button data-a="ant" title="Antes en la lista">▲</button><button data-a="sig" title="Después en la lista">▼</button></div></div>`);
  d.onclick = e => { const a = e.target.dataset.a; if (a) hcMover(n, a === 'ant' ? -1 : 1); };
  d.querySelector('select').onchange = e => {
    const v = e.target.value, D = n.props.data;
    if (!deb && !v) { D.clase ||= claseDe(n); D.nivel = '0'; }
    if (v) n.props.deInv = v; else delete n.props.deInv;
    if (deb) { if (!v && (D.subtipo ?? 'Defecto') === 'Defecto') D.subtipo = DEB_BASICA; else if (v && D.subtipo === DEB_BASICA) delete D.subtipo; }
    invalidate(); commit(); hcIr(n.id);
  };
}
function hcCinta() {
  if (MODE === 'layout' && cardMode()) return null;
  return `<span class="pistaCinta">${TAB === 'heroes' ? 'Cada personaje, con su carta, sus cartas propias y sus defectos · clic: datos · doble clic: abrir en grande' : 'Cada carta con sus niveles · clic: datos y niveles · doble clic: abrir en grande · Supr: borrar · Ctrl+D: duplicar'}</span>`;
}
