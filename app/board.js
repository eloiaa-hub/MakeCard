// Pestañas del grafo: «Nodos», «Amenaza y Objetivo» y «Lugares».
// Los dos tableros muestran las cartas tal cual se imprimen; se conectan arrastrando desde el «+» de una carta a otra.
let TAB = 'nodos';
const BD = { sel: null, multi: new Set(), selEdge: null, face: { mapa: 1, avance: 0 }, cache: new Map(), drag: null, space: false };
const INV_KINDS = ['personaje', 'objeto', 'accion', 'talento'];
const DEB_KINDS = ['defecto', 'defecto_objeto', 'defecto_accion', 'defecto_talento', 'defecto_adversario'];
const BOARD_KINDS = { mapa: ['lugar'], avance: ['amenaza', 'objetivo'], peligros: ['peligro'], adversarios: ['adversario', 'adversario_unico'], apoyos: ['apoyo_historia'], defectos: DEB_KINDS, personajes: INV_KINDS, otras: ['relato', 'especial'], col: ['amenaza', 'objetivo', 'lugar', 'peligro', 'adversario', 'adversario_unico', 'defecto', 'personaje', 'objeto', 'apoyo_historia', 'accion', 'talento', 'defecto_objeto', 'defecto_accion', 'defecto_talento', 'defecto_adversario', 'relato', 'especial'] };
// Pestañas de solo reunir cartas (sin flechas): se ordenan solas, en filas por colección
const GALERIA = { peligros: 'peligros', adversarios: 'adversarios', apoyos: 'apoyos', defectos: 'defectos', personajes: 'personajes', otras: 'especiales', col: 'col' };
// ¿Esta carta sale en esta pestaña?
const enPestana = (n, t) => !!(n && BOARD_KINDS[t]?.includes(n.kind) && (t === 'col' || KINDS[grupoKind(n)].tab === t));
// Pestaña de una Colección: todas sus cartas, de cualquier tipo (una fila por tipo)
function openColTab(id) { BD.col = id; BD.grupo = null; setTab('col'); }
// Doble clic en un nodo de grupo: su pestaña, solo con las cartas de ese nodo
function openGroupTab(id) { const g = gnode(id); if (!g) return; BD.grupo = id; setTab(KINDS[g.kind].tab); fitBoard(); }
const grupoFiltro = () => { const g = BD.grupo && gnode(BD.grupo); return g && KINDS[g.kind].tab === TAB ? g : null; };
// Nombre del bloque de una carta: «Escenario» o el de su colección
const bloqueDe = c => { const col = colOf(c); return col ? col.props.nombre || 'Colección' : 'Escenario'; };
// Marco al que pertenece una carta en el tablero: su bloque o, en la pestaña de una colección, su tipo
const zonaDe = c => TAB === 'col' ? KINDS[grupoKind(c)].label : bloqueDe(c);
const galeriaGrupo = () => TAB === 'col' ? null : groupNode(GALERIA[TAB]);
const BW = { portrait: 230, landscape: 320 }; // ancho de las cartas en el tablero

function renderMain() { if (HERO) return renderHero(); if (TAB === 'nodos') renderGraph(); else if (TAB === 'registro') renderRegistro(); else if (TAB === 'guia') renderGuia(); else renderBoard(); }

function markTabs() {
  const cur = MODE === 'layout' ? 'carta' : TAB;
  $$('#gtabs button[data-tab]').forEach(b => b.classList.toggle('activo', b.dataset.tab === cur));
  const tk = $('#tabCol'), col = BD.col && gnode(BD.col); if (tk) { tk.style.display = col ? '' : 'none'; if (col) tk.textContent = '◈ ' + (col.props.nombre || 'Colección'); }
  const tc = $('#tabCarta'), c = L.lastCard && P.nodes.find(n => n.id === L.lastCard);
  if (tc) { tc.style.display = c ? '' : 'none'; if (c) tc.textContent = '✎ ' + cardTitle(c); }
  renderCinta();
}
function setTab(t) {
  if (t === 'carta') return L.lastCard && openCardEditor(L.lastCard);
  leaveCardEdit();
  if (!HERO && TAB !== t) BD.multi = new Set(BD.sel && enPestana(gnode(BD.sel), t) ? [BD.sel] : []);
  TAB = t; BD.selEdge = null;
  if (MODE !== 'graph') { MODE = 'graph'; $('#vgraph').style.display = ''; $('#vlayout').style.display = 'none'; }
  markTabs(); if (HERO) { renderMain(); renderInspector(); return; }
  $('#graph').style.display = t === 'nodos' ? '' : 'none';
  $('#board').style.display = t === 'nodos' || t === 'registro' || t === 'guia' ? 'none' : '';
  $('#registro').style.display = t === 'registro' ? '' : 'none'; $('#guia').style.display = t === 'guia' ? '' : 'none';
  if (G.sel && t !== 'nodos' && !enPestana(gnode(G.sel), t)) G.sel = null;
  renderMain(); renderInspector();
}
function bindTabs() {
  $('#gtabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { BD.grupo = null; setTab(b.dataset.tab); } };
  bindBoard(); bindAncho();
}

// ---------- tablero ----------
const bview = () => { const b = board(TAB); b.view = b.view || { x: 30, y: 30, z: 0.75 }; return b.view; };
function cardsOfBoard() { const gf = grupoFiltro(); return P.nodes.filter(n => enPestana(n, TAB) && (TAB !== 'col' || colOf(n)?.id === BD.col) && (!gf || grupoDe(n) === gf)); }
function cardBoxSize(n) { const S = sizeOf(tipoDe(n).props); const w = S.w > S.h ? BW.landscape : BW.portrait; return { w, h: Math.round(w * S.h / S.w), k: w / S.w }; }
// Colocación a mano en las galerías. b.fija[id] = la carta se queda donde está. Al arrastrar la primera carta
// se fijan todas las de la pestaña; mover cartas no cambia su número (el orden de numeración es props.orden) salvo que se pulse «№ Numerar así» (numeracion.js).
const cardsOfTab = () => P.nodes.filter(n => enPestana(n, TAB) && (TAB !== 'col' || colOf(n)?.id === BD.col)); // sin el filtro de grupo
const esLibre = () => { const f = board(TAB).fija; return !!(GALERIA[TAB] && f && cardsOfTab().some(c => f[c.id])); };
function fijarGaleria() { const b = board(TAB); b.fija = b.fija || {}; cardsOfBoard().forEach(c => { if (b.pos[c.id]) b.fija[c.id] = 1; }); }
function recolocarGaleria() {
  const b = board(TAB); cardsOfTab().forEach(c => { delete b.fija?.[c.id]; });
  commit(); renderBoard(); fitBoard(); status('Cartas colocadas en filas (Ctrl+Z para volver a tu colocación)');
}
// Hueco sin cartas más cercano a (x, y) para una carta de tamaño sz
function huecoLibre(sz, x, y) {
  const b = board(TAB), ocup = cardsOfTab().filter(c => b.fija?.[c.id] && b.pos[c.id]).map(c => boxOf(c.id));
  const cabe = (px, py) => ocup.every(o => px + sz.w + 20 <= o.x || o.x + o.w + 20 <= px || py + sz.h + 40 <= o.y || o.y + o.h + 40 <= py);
  const dx = sz.w + 50, dy = sz.h + 70;
  for (let r = 0; r < 40; r++) {
    const c = [];
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) c.push([x + i * dx, y + j * dy, Math.hypot(i * dx, j * dy) - (i > 0 && !j ? 1 : 0)]);
    const h = c.sort((p, q) => p[2] - q[2]).find(p => cabe(p[0], p[1])); if (h) return { x: Math.round(h[0]), y: Math.round(h[1]) };
  }
  return { x, y };
}
// Cartas nuevas en una pestaña colocada a mano: junto a la última de su bloque o, si no hay, debajo de todas
function colocarNuevas() {
  const b = board(TAB), todas = cardsOfTab();
  todas.filter(c => !b.fija[c.id]).forEach(c => {
    const fijas = todas.filter(x => b.fija[x.id] && b.pos[x.id]), mias = fijas.filter(x => zonaDe(x) === zonaDe(c)), sz = cardBoxSize(c), u = mias.length && boxOf(mias[mias.length - 1].id);
    b.pos[c.id] = u ? huecoLibre(sz, u.x, u.y) : { x: Math.min(...fijas.map(x => b.pos[x.id].x)), y: Math.max(...fijas.map(x => boxOf(x.id).y + boxOf(x.id).h)) + 120 };
    b.fija[c.id] = 1;
  });
}
// Galería: una fila por colección (en el orden del grupo); devuelve las etiquetas de fila
function galeriaPlace() {
  if (esLibre()) { colocarNuevas(); return []; }
  const b = board(TAB), g = galeriaGrupo(), rows = new Map();
  const ms = TAB === 'col' ? cardsOfBloque(gnode(BD.col)).sort((a, b) => GROUP_KINDS.indexOf(grupoKind(a)) - GROUP_KINDS.indexOf(grupoKind(b))) : cardsOfBoard().sort((a, b) => P.nodes.indexOf(a) - P.nodes.indexOf(b));
  if (TAB !== 'col') { const ord = groupsOf(GALERIA[TAB]).flatMap(membersOf); ms.sort((a, b) => ord.indexOf(a) - ord.indexOf(b)); }
  ms.forEach(c => { const col = TAB === 'col' ? null : colOf(c); const k = TAB === 'col' ? grupoKind(c) : col ? col.id : ''; if (!rows.has(k)) rows.set(k, { col, kind: TAB === 'col' ? k : null, cards: [] }); rows.get(k).cards.push(c); });
  const keys = [...rows.keys()].sort((a, b) => (a === '') - (b === '')); let y = 130; const labels = [];
  keys.forEach(k => {
    const r = rows.get(k), n = r.cards.reduce((s, c) => s + copiasDe(c), 0); labels.push({ y: y - 44, txt: r.kind ? `${KINDS[r.kind].label} (${n})` : r.col ? `${r.col.props.nombre} (${n})` : `Escenario (${n})`, icon: r.col && assetByName(r.col.props.icono) });
    let x = 40, h = 0;
    r.cards.forEach((c, i) => { const sz = cardBoxSize(c); if (i && i % 6 === 0) { x = 40; y += h + 70; h = 0; } b.pos[c.id] = { x, y }; x += sz.w + 50; h = Math.max(h, sz.h); });
    y += h + 120;
  });
  return labels;
}
// Amenaza y Objetivo en vertical, como un libro abierto: Amenazas a la izquierda y Objetivos a la derecha, cada número en su
// fila. Se colocan solos siguiendo las flechas; al arrastrar una carta la pestaña queda a mano (b.libre).
const HIST = { x: 80, y: 60, lomo: 8, sep: 84, zona: 110, desvio: 30 };
// Los proyectos de antes se colocaban en dos filas: si las cartas siguen ahí, pasan a vertical; si se han movido a mano, se quedan como están
function pasaVertical() {
  const b = board('avance'); if (b.vertical) return false; b.vertical = 1;
  const cs = cardsOfTab().filter(c => b.pos[c.id]), enFila = c => { const p = b.pos[c.id], sz = cardBoxSize(c); return p.y === (c.kind === 'amenaza' ? 40 : 160 + sz.h) && (p.x - 40) % (sz.w + 100) === 0; };
  if (cs.length && !cs.every(enFila)) { b.libre = 1; return false; }
  return true;
}
function colocarAvance() {
  const b = board('avance'), zonas = new Map(), num = ordenHistoria(), conFlecha = new Set(b.edges.flatMap(e => [e.from, e.to]));
  cardsOfTab().forEach(c => { const k = zonaDe(c); if (!zonas.has(k)) zonas.set(k, { amenaza: [], objetivo: [] }); zonas.get(k)[c.kind].push(c); });
  let y = HIST.y;
  [...zonas.entries()].sort((p, q) => (q[0] === 'Escenario') - (p[0] === 'Escenario')).forEach(([, z]) => {
    // niveles: nivel → cartas de ese número (varias si hay Objetivos alternativos); las cartas sin flechas van detrás, una por fila
    const niveles = cs => {
      const m = new Map(), sueltas = []; cs.forEach(c => { if (!conFlecha.has(c.id)) return sueltas.push(c); const k = num[c.id]; m.set(k, [...(m.get(k) || []), c]); });
      let n = Math.max(0, ...m.keys()); sueltas.forEach(c => m.set(++n, [c])); return m;
    };
    const izq = niveles(z.amenaza), der = niveles(z.objetivo), alto = cs => cs.reduce((s, c) => s + cardBoxSize(c).h + HIST.sep, 0);
    const ancho = Math.max(BW.landscape, ...z.amenaza.map(c => cardBoxSize(c).w));
    [...new Set([...izq.keys(), ...der.keys()])].sort((p, q) => p - q).forEach(k => {
      const P1 = izq.get(k) || [], A1 = der.get(k) || [], h = Math.max(alto(P1), alto(A1));
      [[P1, 0], [A1, 1]].forEach(([cs, lado]) => {
        let cy = y + (h - alto(cs)) / 2;
        cs.forEach(c => { const sz = cardBoxSize(c); b.pos[c.id] = { x: HIST.x + (lado ? ancho + HIST.lomo : ancho - sz.w), y: Math.round(cy) }; cy += sz.h + HIST.sep; });
      });
      y += h;
    });
    y += HIST.zona;
  });
}
function recolocarAvance() { delete board('avance').libre; commit(); renderBoard(); fitBoard(); status('Amenazas y Objetivos colocados en vertical (Ctrl+Z para volver a tu colocación)'); }
// Lleva la vista hasta una carta si no se ve entera
function verCarta(id) {
  const p = boxOf(id), v = bview(), r = $('#board').getBoundingClientRect(), x = p.x * v.z + v.x, y = p.y * v.z + v.y;
  if (x >= 0 && y >= 40 && x + p.w * v.z <= r.width && y + p.h * v.z <= r.height) return;
  v.x = r.width / 2 - p.cx * v.z; v.y = r.height / 2 - p.cy * v.z; applyBView(); save();
}
function autoPlace() {
  const b = board(TAB), cards = cardsOfBoard();
  if (TAB === 'avance' && !b.libre) return colocarAvance();
  cards.forEach(c => {
    if (b.pos[c.id]) return;
    const sz = cardBoxSize(c);
    if (TAB === 'avance') { // colocada a mano: debajo de la última de su tipo
      const same = cards.filter(x => x.kind === c.kind && b.pos[x.id]).map(x => boxOf(x.id)).sort((p, q) => p.y - q.y).pop();
      b.pos[c.id] = same ? { x: same.x, y: same.y + same.h + HIST.sep } : { x: HIST.x + (c.kind === 'objetivo' ? BW.landscape + HIST.lomo : 0), y: HIST.y };
    } else {
      const placed = cards.filter(x => b.pos[x.id]).length;
      b.pos[c.id] = { x: 40 + (placed % 4) * (sz.w + 140), y: 40 + Math.floor(placed / 4) * (sz.h + 120) };
    }
  });
}
function boardThumb(n) {
  const r = resolveCard(n), f = Math.min(BD.face[TAB] || 0, r.faces.length - 1);
  const key = JSON.stringify([r.faces[f], faceDataOf(r, f)]) + Object.keys(ASSETS).length + temaClave();
  const ck = n.id + ':' + f;
  let el = BD.cache.get(ck);
  if (el && el.dataset.key === key) return el;
  const sz = cardBoxSize(n), S = sizeOf(r);
  el = document.createElement('div'); el.className = 'card'; el.dataset.key = key;
  el.style.cssText = `width:${S.w}px;height:${S.h}px;transform:scale(${sz.k});transform-origin:0 0;pointer-events:none`;
  el.innerHTML = cardHTML(r, f); el._fresh = true;
  BD.cache.set(ck, el);
  return el;
}
function renderBoard() {
  const host = $('#bworld'); if (!host) return;
  ensureSimbolos(); const encajar = TAB === 'avance' && pasaVertical(); const gal = GALERIA[TAB], glabels = gal ? galeriaPlace() : []; if (!gal) autoPlace();
  const b = board(TAB), cards = cardsOfBoard().filter(c => b.pos[c.id]);
  const label = n => { const r = resolveCard(n); return n.kind === 'lugar' ? '' : gal ? `<span class="bord">nº ${esc(r.data.numero || '')}</span>` : `<span class="bord">${esc(r.data.etiqueta || KINDS[n.kind].label)} ${esc(r.data.orden || '')}</span>`; };
  host.innerHTML = `<svg id="bedges"><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker>
    <marker id="arrS" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ffcf6a"/></marker></defs></svg>` +
    cards.map(n => { const p = b.pos[n.id], sz = cardBoxSize(n), sim = n.kind === 'lugar' && assetByName(resolveCard(n).data.simbolo);
      return `<div class="bcard ${isSelB(n.id) ? 'sel' : ''} k-${n.kind}" data-id="${n.id}" style="left:${p.x}px;top:${p.y}px;width:${sz.w}px;height:${sz.h}px">
        <div class="bthumb"></div><div class="bname">${sim ? `<img src="${sim}"/>` : ''}${label(n)}${esc(cardTitle(n))}</div>${gal ? '' : '<b class="bplus" title="Arrastra hasta otra carta para conectar">+</b>'}</div>`; }).join('') +
    glabels.map(l => `<div class="bfila" style="top:${l.y}px">${l.icon ? `<img src="${l.icon}"/>` : ''}${esc(l.txt)}</div>`).join('') +
    `<div id="bzonas">${gal && !esLibre() ? '' : zonasHTML(cards)}</div>` +
    (cards.length ? '' : `<div class="bempty">${TAB === 'mapa' ? 'Aún no hay cartas de Lugar. Pulsa «+ Lugar».' : gal ? (TAB === 'personajes' ? 'Aún no hay cartas de personaje. Pulsa el botón de una clase (Guerrero, Erudito…) y elige el tipo de carta.' : TAB === 'apoyos' ? 'Aún no hay Apoyos Historia. Pulsa arriba «Personaje no jugador» u «Objeto del escenario».' : TAB === 'otras' ? 'Aún no hay cartas especiales. Pulsa arriba «Carta de Escenario» o «Elegir anverso y reverso…».' : TAB === 'defectos' ? 'Aún no hay defectos. Pulsa arriba el tipo: Peligro, Objeto, Objeto único, Acción, Talento o Adversario.' : `Aún no hay cartas. Pulsa ${BOARD_KINDS[TAB].map(k => '«+ ' + KINDS[k].label + '»').join(' o ')}.`) : 'Aún no hay Amenazas ni Objetivos. Pulsa «+ Amenaza» o «+ Objetivo».'}</div>`);
  host.querySelectorAll('.bcard').forEach(d => { const el = boardThumb(gnode(d.dataset.id)); d.querySelector('.bthumb').appendChild(el); if (el._fresh) { autofit(el); el._fresh = false; } });
  applyBView(); drawEdges(); markSelB(); pintaNotas(); if (encajar) fitBoard();
  $('#btools .bface').innerHTML = TAB === 'mapa' ? `<button data-face="0" class="${BD.face.mapa === 0 ? 'on' : ''}">Sin revelar</button><button data-face="1" class="${BD.face.mapa === 1 ? 'on' : ''}">Revelado</button><button data-mapapdf title="PDF de ayuda para colocar los lugares al jugar: página 1 con las cartas y las flechas, página 2 del tamaño de una carta con los símbolos y las flechas">🗺 PDF del mapa</button>`
    : `<button data-face="0" class="${(BD.face[TAB] || 0) === 0 ? 'on' : ''}">Anverso</button><button data-face="1" class="${BD.face[TAB] === 1 ? 'on' : ''}">Reverso</button>`;
  { const h = TAB === 'avance', a = $('#bauto'); a.style.display = esLibre() || h && b.libre ? '' : 'none'; a.textContent = h ? '▥ Recolocar en vertical' : '▤ Recolocar en filas'; a.title = h ? 'Vuelve a colocar solas las Amenazas (izquierda) y los Objetivos (derecha), de arriba abajo siguiendo las flechas' : 'Vuelve a colocar las cartas en filas, en su orden'; }
  $('#bnumera').style.display = esLibre() || TAB === 'mapa' && cards.length > 1 ? '' : 'none';
  const gf = grupoFiltro();
  $('#btools .badd').innerHTML = (gf ? `<span class="bfiltro" style="--c:${KINDS[gf.kind].color}">Solo «${esc(KINDS[gf.kind].label)}» de ${esc(parentOf(gf)?.kind === 'coleccion' ? parentOf(gf).props.nombre : 'Escenario')} <button data-todas title="Ver todas las cartas de esta pestaña">✕ Ver todas</button></span>` : '') + '';
  $('#bhelp').textContent = grupoFiltro() ? 'Solo las cartas de este nodo. «✕ Ver todas» o la pestaña de arriba: todas, separadas por Escenario y colecciones. Las cartas nuevas entran en este nodo.' : TAB === 'col' ? 'Todas las cartas de esta colección, de cualquier tipo (una fila por tipo). Arrastra las cartas para colocarlas como quieras. Doble clic: editarla. Para quitar una carta, elige otra colección en su panel.' : gal ? 'Arrastra las cartas para ordenarlas y agruparlas como quieras: su número solo cambia si pulsas «№ Numerar así»; Mayús + arrastrar en el fondo: seleccionar varias y moverlas juntas. La colección se elige en el panel de la carta; el orden de numeración, en el panel de la derecha (▲▼). Doble clic en una carta: editarla.'
    : TAB === 'mapa'
    ? 'Arrastra el «+» de un lugar hasta otro para conectarlos (doble sentido). Clic en una flecha: cambiar sentido o borrar. Los iconos de conexión se ponen solos en los círculos de abajo.'
    : 'Arrastra el «+» de una Amenaza (o de un Objetivo) hasta la carta siguiente para encadenarlos. La numeración 1a/1b, 2a/2b… sigue las flechas, y las cartas se colocan solas de arriba abajo: Amenazas a la izquierda, Objetivos a la derecha.';
  $('#bhelp').style.display = cards.length ? '' : 'none';
}
// Marcos «Escenario» / colección alrededor de sus cartas (Lugares y Amenaza y Objetivo)
function zonasHTML(cards) {
  const mx = TAB === 'avance' ? 48 : 24; // sitio para las flechas que rodean cartas
  const zs = new Map(); cards.forEach(c => { const k = zonaDe(c); if (!zs.has(k)) zs.set(k, { col: TAB === 'col' ? null : colOf(c), cs: [] }); zs.get(k).cs.push(c); });
  if (zs.size < 2 && !(zs.size === 1 && [...zs.keys()][0] !== 'Escenario')) return '';
  return [...zs.entries()].map(([k, z]) => { const bs = z.cs.map(c => boxOf(c.id)); const x0 = Math.min(...bs.map(b => b.x)) - mx, y0 = Math.min(...bs.map(b => b.y)) - 52, x1 = Math.max(...bs.map(b => b.x + b.w)) + mx, y1 = Math.max(...bs.map(b => b.y + b.h)) + 48; const ic = z.col && assetByName(z.col.props.icono);
    return `<div class="bzona${z.col ? ' col' : ''}" style="left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px"><span>${ic ? `<img src="${ic}"/>` : ''}${esc(k)} (${z.cs.reduce((s, c) => s + copiasDe(c), 0)})</span></div>`; }).join('');
}
function renderZonas() { const z = $('#bzonas'); if (z && (!GALERIA[TAB] || esLibre())) z.innerHTML = zonasHTML(cardsOfBoard().filter(c => board(TAB).pos[c.id])); }
function applyBView() { const v = bview(); $('#bworld').style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`; $('#bzoom').textContent = Math.round(v.z * 100) + '%'; }
function boxOf(id) { const n = gnode(id), p = board(TAB).pos[id], sz = cardBoxSize(n); return { x: p.x, y: p.y, w: sz.w, h: sz.h, cx: p.x + sz.w / 2, cy: p.y + sz.h / 2 }; }
// punto donde la recta centro-centro sale del rectángulo
function clip(bx, tx, ty) {
  const dx = tx - bx.cx, dy = ty - bx.cy; if (!dx && !dy) return [bx.cx, bx.cy];
  const s = Math.min(dx ? (bx.w / 2 + 8) / Math.abs(dx) : Infinity, dy ? (bx.h / 2 + 8) / Math.abs(dy) : Infinity);
  return [bx.cx + dx * s, bx.cy + dy * s];
}
// Flecha de Amenaza y Objetivo entre dos cartas de la misma columna: sale por debajo del nombre y, si hay otra carta en medio
// (Objetivos alternativos), la rodea por fuera. null = flecha recta normal.
function flechaAvance(e, A, B) {
  if (Math.abs(A.cx - B.cx) > 60 || B.y < A.y + A.h + 40) return null;
  const y0 = A.y + A.h + 30, y1 = B.y - 8;
  const medio = cardsOfBoard().some(c => { if (c.id === e.from || c.id === e.to || !board(TAB).pos[c.id]) return false; const q = boxOf(c.id); return q.y < B.y && q.y + q.h > A.y + A.h && q.x < B.cx && q.x + q.w > B.cx; });
  if (!medio) return `M${A.cx},${y0} L${B.cx},${y1}`;
  const der = gnode(e.from).kind === 'objetivo', a = der ? A.x + A.w : A.x, b = der ? B.x + B.w : B.x, s = der ? 1 : -1, x = (der ? Math.max(a, b) : Math.min(a, b)) + s * HIST.desvio, ya = A.y + A.h * 0.75, yb = B.y + B.h * 0.25;
  return `M${a + s * 4},${ya} L${x},${ya} L${x},${yb} L${b + s * 6},${yb}`;
}
function drawEdges(temp) {
  const svg = $('#bedges'); if (!svg) return;
  const defs = svg.querySelector('defs').outerHTML; let html = '';
  board(TAB).edges.forEach(e => {
    if (!gnode(e.from) || !gnode(e.to) || !board(TAB).pos[e.from] || !board(TAB).pos[e.to]) return;
    const A = boxOf(e.from), B = boxOf(e.to), a = clip(A, B.cx, B.cy), b = clip(B, A.cx, A.cy);
    const both = TAB === 'mapa' && e.both !== false, sel = BD.selEdge === e.id;
    const d = TAB === 'avance' && flechaAvance(e, A, B) || `M${a[0]},${a[1]} L${b[0]},${b[1]}`;
    html += `<path class="ehit" data-edge="${e.id}" d="${d}"/><path class="edge ${sel ? 'sel' : ''} ${TAB}" d="${d}" marker-end="url(#${sel ? 'arrS' : 'arr'})" ${both ? `marker-start="url(#${sel ? 'arrS' : 'arr'})"` : ''}/>`;
  });
  if (temp) html += `<path class="edge tmp" d="M${temp[0][0]},${temp[0][1]} L${temp[1][0]},${temp[1][1]}" marker-end="url(#arrS)"/>`;
  svg.innerHTML = defs + html;
}
function toBWorld(e) { const r = $('#board').getBoundingClientRect(), v = bview(); return [(e.clientX - r.left - v.x) / v.z, (e.clientY - r.top - v.y) / v.z]; }
// Selección: BD.sel = la carta principal (la del panel); BD.multi = todas las seleccionadas (Mayús + clic añade o quita)
const isSelB = id => BD.multi.has(id) || BD.sel === id;
const selB = () => [...new Set([...BD.multi, ...(BD.sel ? [BD.sel] : [])])].filter(id => gnode(id));
function markSelB() { $$('.bcard').forEach(d => d.classList.toggle('sel', isSelB(d.dataset.id))); const b = $('#bdel'); if (b) { const n = selB().length; b.disabled = !n; b.textContent = n > 1 ? `🗑 Borrar (${n})` : '🗑 Borrar'; } }
function selectB(id, add) {
  if (add) { if (BD.multi.has(id) || BD.sel === id) { BD.multi.delete(id); if (BD.sel === id) BD.sel = [...BD.multi].pop() || null; } else { if (BD.sel) BD.multi.add(BD.sel); BD.multi.add(id); BD.sel = id; } }
  else { BD.sel = id; BD.multi = new Set(id ? [id] : []); }
  BD.selEdge = null; G.sel = BD.sel; G.selLink = null; markSelB(); drawEdges(); renderInspector();
}
function clearSelB() { BD.sel = null; BD.multi = new Set(); BD.selEdge = null; G.sel = null; markSelB(); drawEdges(); renderInspector(); }
// Borra las cartas seleccionadas (pregunta si son varias)
function deleteSelB() {
  const ids = selB(); if (!ids.length) return;
  if (ids.length > 1 && !confirm(`¿Borrar ${ids.length} cartas?`)) return;
  ids.forEach(id => removeNode(id));
  Object.keys(BOARD_KINDS).forEach(t => { const b = P[t]; if (b && b.pos) ids.forEach(id => { delete b.pos[id]; delete b.fija?.[id]; }); });
  BD.sel = null; BD.multi = new Set(); G.sel = null; invalidate(); commit(); renderBoard(); renderInspector(); status(ids.length > 1 ? `${ids.length} cartas borradas (Ctrl+Z para deshacer)` : 'Carta borrada (Ctrl+Z para deshacer)');
}
// Panel de varias cartas seleccionadas: moverlas de colección o borrarlas
function boardMultiPanel(p) {
  const ids = selB(), cols = P.nodes.filter(n => n.kind === 'coleccion');
  const cs = new Set(ids.map(id => colOf(gnode(id))?.id || ''));
  p.innerHTML = `<h3>${ids.length} cartas seleccionadas</h3>
    <div class="hint">Mayús + clic: añadir o quitar una carta · Mayús + arrastrar en el fondo: seleccionar un área · Arrastra una de ellas para mover todas.</div>
    <ul class="multilist">${ids.map(id => `<li>${esc(cardTitle(gnode(id)))}</li>`).join('')}</ul>
    <label>Mover a la colección<select data-mcol><option value="" disabled ${cs.size > 1 ? 'selected' : ''}>— varias —</option><option value="-" ${cs.size === 1 && cs.has('') ? 'selected' : ''}>(ninguna · Escenario)</option>${cols.map(c => `<option value="${c.id}" ${cs.size === 1 && cs.has(c.id) ? 'selected' : ''}>${esc(c.props.nombre)}</option>`).join('')}</select></label>
    ${ids.every(id => esApoyo(gnode(id))) ? `<div class="row">${[true, false].filter(si => ids.some(id => (gnode(id).kind === 'objeto') === si)).map(pasarBtn).join('')}</div>` : ''}
    <div class="row" style="margin-top:14px"><button data-mx="none">Quitar selección</button><button data-mx="del" class="danger">🗑 Borrar ${ids.length} cartas (Supr)</button></div>`;
  p.querySelector('[data-mcol]').onchange = e => { const v = e.target.value; ids.forEach(id => setCardColeccion(gnode(id), v === '-' ? null : v)); invalidate(); commit(); renderBoard(); renderInspector(); };
  p.onclick = e => { const ap = e.target.closest('[data-apoyos]'); if (ap) return pasarApoyos(ids, ap.dataset.apoyos === '1'); const x = e.target.closest('[data-mx]')?.dataset.mx; if (x === 'del') deleteSelB(); if (x === 'none') clearSelB(); };
}

function addBoardEdge(from, to) {
  const b = board(TAB), A = gnode(from), B = gnode(to);
  if (!A || !B || from === to) return false;
  if (TAB === 'avance' && A.kind !== B.kind) { status('Una Amenaza se encadena con otra Amenaza, y un Objetivo con otro Objetivo.'); return false; }
  const ex = b.edges.find(e => (e.from === from && e.to === to) || (e.from === to && e.to === from));
  if (ex) { if (TAB === 'mapa' && ex.from === to && ex.both === false) { ex.both = true; return true; } return false; }
  if (TAB === 'mapa') { const lim = [from, to].find(id => conexionesDe(id).length >= MAX_CON); if (lim) status(`«${cardTitle(gnode(lim))}» ya tiene ${MAX_CON} conexiones: solo caben ${MAX_CON} iconos.`); }
  b.edges.push({ id: uid(), from, to, ...(TAB === 'mapa' ? { both: true } : {}) });
  return true;
}

function bindBoard() {
  const bv = $('#board');
  bv.addEventListener('contextmenu', e => e.preventDefault());
  bv.addEventListener('pointerdown', e => {
    if (e.target.closest('#btools')) return;
    const v = bview();
    if (e.button === 2 || e.button === 1 || G.space) { BD.drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y }; bv.setPointerCapture(e.pointerId); return; }
    const plus = e.target.closest('.bplus');
    if (plus) { const id = plus.parentNode.dataset.id, bx = boxOf(id); BD.drag = { mode: 'link', from: id, a: [bx.cx, bx.cy] }; bv.setPointerCapture(e.pointerId); return; }
    const ed = e.target.closest('[data-edge]');
    if (ed) { BD.selEdge = ed.dataset.edge; BD.sel = null; BD.multi = new Set(); G.sel = null; markSelB(); drawEdges(); renderInspector(); return; }
    const c = e.target.closest('.bcard');
    if (c && e.shiftKey) { selectB(c.dataset.id, true); return; }
    if (c) {
      if (!isSelB(c.dataset.id) || selB().length < 2) selectB(c.dataset.id); else if (GALERIA[TAB]) { BD.sel = c.dataset.id; G.sel = BD.sel; renderInspector(); }
      const b = board(TAB), ids = selB().filter(id => b.pos[id]);
      BD.drag = { mode: 'move', id: c.dataset.id, sx: e.clientX, sy: e.clientY, items: ids.map(id => ({ id, el: $(`.bcard[data-id="${id}"]`), ox: b.pos[id].x, oy: b.pos[id].y })) }; bv.setPointerCapture(e.pointerId); return;
    }
    if (e.shiftKey) { const a = toBWorld(e); BD.drag = { mode: 'rect', a, base: new Set(selB()) }; bv.setPointerCapture(e.pointerId); return; }
    BD.drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y, clear: true }; bv.setPointerCapture(e.pointerId);
  });
  bv.addEventListener('pointermove', e => {
    const d = BD.drag; if (!d) return;
    if (d.mode === 'pan') { const v = bview(); v.x = d.vx + e.clientX - d.sx; v.y = d.vy + e.clientY - d.sy; if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) d.moved = true; applyBView(); }
    else if (d.mode === 'move') {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return; // un clic no mueve la carta
      const b = board(TAB), z = bview().z; let dx = (e.clientX - d.sx) / z, dy = (e.clientY - d.sy) / z;
      if (!d.moved) { if (GALERIA[TAB]) fijarGaleria(); if (TAB === 'avance') b.libre = 1; d.items.forEach(it => it.el?.classList.add('mov')); }
      if (GALERIA[TAB]) { // se alinea con las cartas cercanas
        const it = d.items.find(i => i.id === d.id), mv = new Set(d.items.map(i => i.id)), otras = cardsOfBoard().filter(c => !mv.has(c.id) && b.pos[c.id]).map(c => b.pos[c.id]);
        const iman = (v, eje) => { let m = 8 / z, r = 0; otras.forEach(o => { const q = o[eje] - v; if (Math.abs(q) < m) { m = Math.abs(q); r = q; } }); return r; };
        if (it) { dx += iman(it.ox + dx, 'x'); dy += iman(it.oy + dy, 'y'); }
      }
      d.items.forEach(it => { const p = b.pos[it.id]; p.x = Math.round(it.ox + dx); p.y = Math.round(it.oy + dy); if (it.el) { it.el.style.left = p.x + 'px'; it.el.style.top = p.y + 'px'; } }); d.moved = true; drawEdges(); renderZonas(); }
    else if (d.mode === 'rect') {
      const q = toBWorld(e), x0 = Math.min(d.a[0], q[0]), y0 = Math.min(d.a[1], q[1]), x1 = Math.max(d.a[0], q[0]), y1 = Math.max(d.a[1], q[1]);
      let el = $('#bmarq'); if (!el) { el = document.createElement('div'); el.id = 'bmarq'; $('#bworld').appendChild(el); }
      Object.assign(el.style, { left: x0 + 'px', top: y0 + 'px', width: (x1 - x0) + 'px', height: (y1 - y0) + 'px' });
      const dentro = cardsOfBoard().filter(c => { const bx = boxOf(c.id); return bx && bx.x < x1 && bx.x + bx.w > x0 && bx.y < y1 && bx.y + bx.h > y0; }).map(c => c.id);
      BD.multi = new Set([...d.base, ...dentro]); BD.sel = dentro.length ? dentro[dentro.length - 1] : (BD.sel && BD.multi.has(BD.sel) ? BD.sel : [...BD.multi].pop() || null); markSelB();
    }
    else if (d.mode === 'link') { drawEdges([d.a, toBWorld(e)]); $$('.bcard').forEach(x => x.classList.toggle('target', x.dataset.id !== d.from && !!document.elementFromPoint(e.clientX, e.clientY)?.closest(`.bcard[data-id="${x.dataset.id}"]`))); }
  });
  bv.addEventListener('pointerup', e => {
    const d = BD.drag; BD.drag = null; if (!d) return;
    if (d.mode === 'link') {
      $$('.bcard').forEach(x => x.classList.remove('target'));
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.bcard');
      if (t && addBoardEdge(d.from, t.dataset.id)) { invalidate(); commit(); renderBoard(); renderInspector(); } else drawEdges();
    } else if (d.mode === 'move' && d.moved) { d.items.forEach(it => it.el?.classList.remove('mov')); invalidate(); commit(); if (TAB === 'avance' || GALERIA[TAB]) renderBoard(); }
    else if (d.mode === 'rect') { $('#bmarq')?.remove(); G.sel = BD.sel; drawEdges(); renderInspector(); }
    else if (d.mode === 'pan') { if (d.clear && !d.moved && selB().length) clearSelB(); save(); }
  });
  bv.addEventListener('wheel', e => {
    e.preventDefault();
    const r = bv.getBoundingClientRect(), v = bview(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const z = Math.max(0.15, Math.min(2.5, v.z * Math.exp(-e.deltaY * 0.0015)));
    v.x = mx - (mx - v.x) * z / v.z; v.y = my - (my - v.y) * z / v.z; v.z = z; applyBView(); save();
  }, { passive: false });
  bv.addEventListener('dblclick', e => { const c = (document.elementFromPoint(e.clientX, e.clientY) || e.target).closest('.bcard'); if (c) openCardEditor(c.dataset.id); });
  $('#btools').addEventListener('click', e => {
    const f = e.target.closest('[data-face]'); if (f) { BD.face[TAB] = +f.dataset.face; renderBoard(); return; }
    if (e.target.closest('[data-mapapdf]')) { mapaPDFMenu(); return; }
    if (e.target.closest('[data-invmenu]')) { invMenu(); return; }
    { const bc = e.target.closest('[data-invcl]'); if (bc) { INV_CLASE = bc.dataset.invcl; invMenu(false, INV_CLASE); return; } }
    if (e.target.closest('[data-debmenu]')) { invMenu(true); return; }
    if (e.target.closest('[data-todas]')) { BD.grupo = null; renderBoard(); renderCinta(); fitBoard(); return; }
    const a = e.target.closest('[data-addk]');
    if (a) boardAdd(a.dataset.addk);
    if (e.target.id === 'bfit') fitBoard();
    if (e.target.id === 'bauto') TAB === 'avance' ? recolocarAvance() : recolocarGaleria();
    if (e.target.id === 'bnumera') numerarPestana();
    if (e.target.id === 'bdel') deleteSelB();
  });
}
// Añade una carta en el centro del tablero
function boardAdd(kind) {
  const n = addCardNode(kind, 0, 0);
  if (TAB === 'col' && BD.col) setCardColeccion(n, BD.col);
  const gf = grupoFiltro(); if (gf && grupoKind(n) === gf.kind) n.props.grupo = gf.id;
  const [wx, wy] = (() => { const r = $('#board').getBoundingClientRect(), v = bview(); return [(r.width / 2 - v.x) / v.z - 100, (r.height / 2 - v.y) / v.z - 140]; })();
  const libre = esLibre();
  board(TAB).pos[n.id] = libre ? huecoLibre(cardBoxSize(n), Math.round(wx), Math.round(wy)) : { x: Math.round(wx), y: Math.round(wy) };
  if (libre) board(TAB).fija[n.id] = 1;
  invalidate(); commit(); renderBoard(); selectB(n.id); if (TAB === 'avance') verCarta(n.id);
}
// Cinta de componentes (debajo de las pestañas): lo que se puede añadir en la pestaña actual
const COMP_ICO = { referencia: '☰', amenaza: '⧗', objetivo: '➤', lugar: '⌂', peligro: '✠', adversario: '⚔', adversario_unico: '★', defecto: '✖', personaje: '☺', objeto: '⚒', apoyo_historia: '☻', accion: '✦', talento: '◆', defecto_objeto: '✖', defecto_accion: '✖', defecto_talento: '✖', defecto_adversario: '✖', relato: '✎', especial: '❖', especiales: '❖', apoyos: '⚒', personajes: '☺', coleccion: '◈', avance: '⇶', lugares: '⌘', peligros: '✠', adversarios: '⚔', defectos: '✖' };
function renderCinta() {
  const box = $('#comps'); if (!box) return; box.classList.remove('solo');
  if (HERO) { const h = hcCinta(); if (h != null) { box.innerHTML = h; box.classList.add('solo'); return; } }
  const comp = (k, extra = '') => `<button class="comp" data-comp="${k}" style="--c:${KINDS[k].color}" title="${esc(KINDS[k].hint)}"><span class="ico">${COMP_ICO[k] || '●'}</span>${KINDS[k].label}${extra}</button>`;
  let html = '', pista = '';
  if (MODE === 'layout' && cardMode()) {
    const c = gnode(L.cardId);
    html = `<span class="cartaCinta" style="--c:${KINDS[c.kind].color}"><span class="ico">${COMP_ICO[c.kind]}</span>${esc(KINDS[c.kind].label)} · <b>${esc(cardTitle(c))}</b></span>` +
      `<button class="comp" data-cx="tipo" ${cartaCambiada() ? '' : 'disabled'} title="Quita todos los ajustes de capas de esta carta y la deja como su plantilla. Sus textos y datos no cambian"><span class="ico">↺</span>Resetear a la plantilla</button>`;
    pista = 'Los ajustes solo afectan a esta carta: la plantilla no cambia';
  } else if (MODE === 'layout') {
    html = cintaMaq();
  } else if (TAB === 'registro') {
    pista = 'Hoja de registro de campaña: edita las secciones a la derecha y escribe en la hoja si quieres · «Crear PDF A4» para imprimir';
  } else if (TAB === 'guia') {
    pista = 'Guía de campaña en A4: escribe las secciones a la derecha · «Crear PDF A4» para imprimir';
  } else if (TAB === 'nodos') {
    html = referencias().length ? '' : comp('referencia');
    pista = '+ Añadir: nodos · doble clic: abrir su pestaña · ▶: ver cartas';
  } else {
    html = TAB === 'personajes' ? invClaseBtns('comp') : TAB === 'apoyos' ? apoyosBtns() : TAB === 'defectos' ? DEB_OPC.map(([k, lbl, txt], i) => `<button class="comp" data-debi="${i}" style="--c:${KINDS.defectos.color}" title="${esc(txt)}"><span class="ico">${i === 2 ? '★' : '✖'}</span>${esc(lbl)}</button>`).join('') : TAB === 'otras' ? otrasBtns() : BOARD_KINDS[TAB].map(k => k === 'apoyo_historia' ? apoyosBtns() : k === 'especial' || propioDe(k) ? '' : k === 'relato' ? otrasBtns() : comp(k)).join('');
    pista = TAB === 'apoyos' ? 'Personajes y objetos que se encuentran durante la historia. El tipo de reverso se elige en el panel de la carta' : TAB === 'otras' ? 'Cartas especiales: el anverso y el reverso se eligen en cada carta' : TAB === 'col' ? 'Cartas de la colección, de cualquier tipo' : TAB === 'mapa' ? 'Añade lugares, defínelos a la derecha y conéctalos con el «+»' : GALERIA[TAB] ? 'Todas las cartas de este grupo, de cualquier colección' : 'Añade Amenazas y Objetivos y encadénalos con el «+»';
  }
  box.innerHTML = html + `<span class="pistaCinta">${pista}</span>`; box.classList.toggle('solo', !html);
}
function bindCinta() {
  $('#comps').onclick = e => {
    if (e.target.closest('[data-tiponuevo]')) { editorTipo(); return; }
    const t = e.target.closest('[data-tipo]'); if (t) { abrirPlantilla(t.dataset.tipo); return; }
    const cx = e.target.closest('[data-cx]'); if (cx) { cardLayoutAction(cx.dataset.cx); return; }
    if (e.target.closest('[data-invmenu]')) { invMenu(); return; }
    { const bc = e.target.closest('[data-invcl]'); if (bc) { INV_CLASE = bc.dataset.invcl; invMenu(false, INV_CLASE); return; } }
    if (e.target.closest('[data-debmenu]')) { invMenu(true); return; }
    { const di = e.target.closest('[data-debi]'); if (di) { debAdd(+di.dataset.debi); return; } }
    { const ap = e.target.closest('[data-apoyo]'); if (ap) { apoyoAdd(+ap.dataset.apoyo); return; } }
    { const ot = e.target.closest('[data-otra]'); if (ot) { if (ot.dataset.otra === 'elegir') otrasMenu(); else if (ot.dataset.otra === 'relato') boardAdd('relato'); else otraAdd('Texto libre', 'Texto libre'); return; } }
    const c = e.target.closest('[data-comp]'); if (!c) return;
    const k = c.dataset.comp;
    if (TAB === 'nodos') addAtCenter(k); else boardAdd(k);
    renderCinta();
  };
}
function fitBoard() {
  const cards = cardsOfBoard(); if (!cards.length) return;
  const bs = cards.map(c => boxOf(c.id)), r = $('#board').getBoundingClientRect();
  const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y)) - (GALERIA[TAB] ? 60 : 80), x0m = Math.min(...bs.map(b => b.x)) - 30, x1 = Math.max(...bs.map(b => b.x + b.w)), y1 = Math.max(...bs.map(b => b.y + b.h + 30));
  const z = Math.max(0.15, Math.min(1.2, Math.min(r.width / (x1 - x0 + 80), (r.height - 50) / (y1 - y0 + 80))));
  Object.assign(bview(), { x: -x0 * z + 40, y: -y0 * z + 50, z }); applyBView(); drawEdges(); save();
}
function boardKey(e) {
  if (isTyping()) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && BD.sel && gnode(BD.sel)) { e.preventDefault(); duplicateG(BD.sel); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !BD.selEdge && selB().length) { e.preventDefault(); deleteSelB(); return; }
  if (e.key === 'Escape' && selB().length) { clearSelB(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && BD.selEdge) {
    e.preventDefault(); board(TAB).edges = board(TAB).edges.filter(x => x.id !== BD.selEdge); BD.selEdge = null; invalidate(); commit(); renderBoard(); renderInspector();
  }
}
function boardEdgePanel(p) {
  const e = board(TAB).edges.find(x => x.id === BD.selEdge); if (!e) { BD.selEdge = null; return renderInspector(); }
  const A = cardTitle(gnode(e.from)), B = cardTitle(gnode(e.to));
  const both = TAB === 'mapa' && e.both !== false;
  p.innerHTML = `<h3>${TAB === 'mapa' ? 'Conexión entre lugares' : 'Encadenamiento'}</h3>
    <div class="hint">${TAB === 'mapa' ? (both ? `Se puede ir de <b>${esc(A)}</b> a <b>${esc(B)}</b> y al revés: cada uno muestra el icono del otro.` : `Solo se puede ir de <b>${esc(A)}</b> a <b>${esc(B)}</b>: solo «${esc(A)}» muestra el icono de «${esc(B)}».`) : `<b>${esc(A)}</b> → <b>${esc(B)}</b>`}</div>
    <div class="row">${TAB === 'mapa' ? `<button data-x="both" class="${both ? 'on' : ''}">⟷ Doble sentido</button><button data-x="one" class="${both ? '' : 'on'}">→ Un sentido</button>` : ''}<button data-x="rev">⇄ Invertir</button></div>
    <div class="row"><button data-x="del" class="danger">Borrar (Supr)</button></div>`;
  p.onclick = ev => {
    const x = ev.target.dataset.x; if (!x) return;
    if (x === 'both') e.both = true; if (x === 'one') e.both = false;
    if (x === 'rev') [e.from, e.to] = [e.to, e.from];
    if (x === 'del') { board(TAB).edges = board(TAB).edges.filter(y => y !== e); BD.selEdge = null; }
    p.onclick = null; invalidate(); commit(); renderBoard(); renderInspector();
  };
}
function boardHelp(p) {
  p.onclick = null;
  if (GALERIA[TAB]) {
    const g = galeriaGrupo(), col = TAB === 'col' && gnode(BD.col); p.innerHTML = `<h3>${col ? esc(col.props.nombre) : TAB_LBL[TAB]}</h3><div class="hint">${col ? `Colección: ${cuentaCartas(cardsOfBoard())}.` : esc(KINDS[GALERIA[TAB]].hint)} Clic en una carta: sus datos aquí. Doble clic: abrirla en grande.</div>`;
    if (g) groupPanel(g, html => { p.insertAdjacentHTML('beforeend', html); return p.lastElementChild; });
    return;
  }
  if (TAB === 'mapa') {
    const ls = P.nodes.filter(n => n.kind === 'lugar');
    p.innerHTML = `<h3>Lugares</h3><div class="hint">Coloca los lugares como quieras que se vean en la mesa y une con flechas los que están conectados. Cada lugar recibe un <b>símbolo</b> propio (se asigna solo; cámbialo en sus datos) y en los círculos de abajo aparecen, solos, los símbolos de los lugares a los que se puede ir.<br><br>Doble clic en una carta: abrir su editor (solo cambia esa carta). Clic: sus datos aquí.</div>
      <h3>Lugares (${ls.length})</h3><ol class="order">${ls.map(l => { const r = resolveCard(l); const cs = conexionesDe(l.id); const s = assetByName(r.data.simbolo);
        return `<li><span>${s ? `<img src="${s}" style="height:16px;vertical-align:middle"/> ` : ''}${esc(cardTitle(l))}</span><small>${cs.length} conexión(es)${cs.length > MAX_CON ? ' ⚠' : ''}</small></li>`; }).join('')}</ol>`;
  } else {
    p.innerHTML = `<h3>Amenaza y Objetivo</h3><div class="hint">Une con flechas cada Amenaza con la siguiente, y cada Objetivo con el siguiente. El número de cada carta (Amenaza 1a/1b, 2a/2b…) se calcula siguiendo las flechas, empezando por la que no tiene ninguna antes.<br><br>Se leen como un libro: Amenazas a la izquierda y Objetivos a la derecha, de arriba abajo. Se colocan solas al unirlas; si arrastras una carta, se quedan donde las pongas hasta que pulses «▥ Recolocar en vertical».<br><br>Puedes ver el anverso o el reverso de todas a la vez con los botones de arriba.</div>`;
  }
}

// Ventana para elegir qué carta de personaje crear
// Ventanas «Nueva carta de personaje» (primero la clase) y «Nuevo defecto». Opción: [tipo, nombre, explicación, datos iniciales]
const INV_MENU = [
  ['Personaje', [['personaje', 'Personaje', 'Carta principal: anverso con atributos, salud y ánimo; reverso con la construcción del mazo y la historia.']]],
  ['Cartas de jugador', [['objeto', 'Objeto', 'Coste, iconos de habilidad, ranuras y, si quieres, salud y ánimo (aliados).', { unico: '', subtitulo: '' }],
    ['objeto', 'Objeto único', 'Objeto con ★ y subtítulo.', { unico: 'unico', subtitulo: 'Subtítulo' }],
    ['accion', 'Acción', 'Coste e iconos de habilidad.'], ['talento', 'Talento', 'Solo iconos de habilidad (sin coste).']]],
];
const DEB_OPC = [['defecto', 'Peligro', 'Defecto de tipo Peligro.'],
  ['defecto_objeto', 'Objeto', 'Defecto de tipo Objeto.', { unico: '', subtitulo: '' }],
  ['defecto_objeto', 'Objeto único', 'Con ★ y subtítulo.', { unico: 'unico', subtitulo: 'Subtítulo' }],
  ['defecto_accion', 'Acción', 'Defecto de tipo Acción.'], ['defecto_talento', 'Talento', 'Defecto de tipo Talento.'],
  ['defecto_adversario', 'Adversario', 'Defecto de tipo Adversario.']];
const DEB_MENU = [['Defectos', DEB_OPC]];
const INV_CLASES = ['Guerrero', 'Erudito', 'Pícaro', 'Mago', 'Explorador', 'Neutral'];
let INV_CLASE = 'Guerrero';
// Botones de clase (con su símbolo) para la cinta y la barra de la pestaña Personaje
// Crea un defecto del tipo elegido en la cinta (con sus datos iniciales)
function debAdd(i) {
  const [k, , , pre] = DEB_OPC[i]; if (TAB !== 'defectos') setTab('defectos');
  boardAdd(k); const n = gnode(BD.sel); if (!n) return;
  Object.assign(n.props.data, pre || {}); invalidate(); commit(); renderBoard(); renderInspector();
}
function invClaseBtns(cls) {
  return INV_CLASES.map(c => { const ic = assetByName('clase_' + CLASES[c]);
    return `<button class="${cls}" data-invcl="${esc(c)}" title="Nueva carta de personaje de la clase ${esc(c)}"><span class="ico">${ic ? `<img src="${ic}"/>` : '✚'}</span>${esc(c)}</button>`; }).join('');
}
function invThumb(k, pre) {
  const t = tipoNode(tipoPartida(k)), S = sizeOf(t.props), w = S.w > S.h ? 150 : 104, z = w / S.w;
  const raw = { ...t.props.defaults, ...(pre || {}) }, d = { ...raw }; autoInv({ kind: k, props: { data: raw } }, d, orientacion(t.props));
  const ctx = { faces: t.props.faces, data: d, faceData: [{ ...d, cara: 'a' }, { ...d, cara: 'b' }], size: t.props.size };
  return `<div class="invthumb" style="width:${w}px;height:${Math.round(S.h * z)}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${z});transform-origin:0 0;pointer-events:none">${cardHTML(ctx, 0)}</div></div>`;
}
function invMenu(deb, clase) {
  // Personaje: primero se elige la clase
  if (!deb && !clase) {
    const m = modal('Nueva carta de personaje', `<div class="hint">Elige la clase. Cambia el marco, el círculo de coste y las cajas de iconos.</div>
      <div class="invclases">${INV_CLASES.map(c => { const ic = assetByName('clase_' + CLASES[c]); return `<button class="invclase${c === INV_CLASE ? ' on' : ''}" data-clase="${esc(c)}">${ic ? `<img src="${ic}"/>` : ''}<b>${esc(c)}</b></button>`; }).join('')}</div>`);
    m.querySelector('.mbox').classList.add('invmenu');
    m.querySelectorAll('[data-clase]').forEach(b => b.onclick = e => { e.stopPropagation(); INV_CLASE = b.dataset.clase; invMenu(false, INV_CLASE); });
    return;
  }
  const tab = deb ? 'defectos' : 'personajes', menu = deb ? DEB_MENU : [...INV_MENU, ['Defectos (van a la pestaña «Defectos»)', DEB_OPC]];
  const opts = menu.flatMap(([, items]) => items);
  const m = modal(deb ? 'Nuevo defecto' : `Nueva carta de personaje · ${clase}`, (deb ? `<div class="hint">Elige el tipo de defecto.</div>`
    : `<div class="row"><button data-volver>← Cambiar de clase</button></div>`) +
    menu.map(([h, items]) => `<div class="libh">${esc(h)}</div><div class="invgrid">${items.map(o => { const [k, lbl, txt, pre] = o, cl = !deb && !/^defecto/.test(k) ? { clase } : {};
      return `<button class="invopt" data-invi="${opts.indexOf(o)}" title="${esc(txt || KINDS[k].hint)}">${invThumb(k, { ...pre, ...cl })}<b>${esc(lbl)}</b><small>${esc(txt)}</small></button>`; }).join('')}</div>`).join(''));
  m.querySelector('.mbox').classList.add('invmenu');
  m.querySelectorAll('.invthumb .card').forEach(el => autofit(el));
  const volver = m.querySelector('[data-volver]'); if (volver) volver.onclick = e => { e.stopPropagation(); invMenu(false); };
  m.querySelectorAll('[data-invi]').forEach(b => b.onclick = () => {
    const [k, , , pre] = opts[+b.dataset.invi], esDeb = /^defecto/.test(k), dest = esDeb ? 'defectos' : tab;
    m.style.display = 'none';
    if (TAB !== dest) setTab(dest);
    boardAdd(k);
    const n = gnode(BD.sel); if (!n) return;
    Object.assign(n.props.data, pre || {}); if (!esDeb && CARD_TYPES[k].marco) n.props.data.clase = clase;
    invalidate(); commit(); renderBoard(); renderInspector();
  });
}

// ---------- pestaña «Ap. Historia»: personajes no jugadores y objetos que se encuentran durante el escenario ----------
const APOYO_OPC = [
  ['Personaje no jugador', 'Aliado o personaje del escenario: con ★, subtítulo, salud y ánimo', '☺', { unico: 'unico', subtitulo: 'Subtítulo', rasgos: 'Aliado.', salud: '2', animo: '2' }],
  ['Objeto del escenario', 'Objeto que se encuentra y se usa durante el escenario', '⚒', { unico: '', subtitulo: '', rasgos: 'Objeto.', salud: '', animo: '' }],
];
const APOYO_BASE = { texto: 'Escribe aquí lo que hace.' };
const esApoyo = n => n?.kind === 'objeto' || n?.kind === 'apoyo_historia';
const apoyosBtns = () => APOYO_OPC.map(([lbl, txt, ico], i) => `<button class="comp" data-apoyo="${i}" style="--c:${KINDS.apoyos.color}" title="${esc(txt)}"><span class="ico">${ico}</span>${esc(lbl)}</button>`).join('');
function apoyoAdd(i) {
  const [lbl, , , pre] = APOYO_OPC[i]; if (TAB !== 'apoyos' && TAB !== 'col') setTab('apoyos');
  boardAdd('apoyo_historia'); const n = gnode(BD.sel); if (!n) return;
  const num = P.nodes.filter(m => grupoKind(m) === 'apoyos').length;
  Object.assign(n.props.data, APOYO_BASE, pre, { titulo: `${lbl} ${num}` }); invalidate(); commit(); renderBoard(); renderInspector();
}
// Pasa cartas a la pestaña «Ap. Historia» o las devuelve a «Personajes» (panel de la carta y de varias cartas)
function pasarApoyos(ids, si) {
  const n = ids.filter(id => ponApoyo(gnode(id), si)).length; if (!n) return;
  invalidate(); G.thumbCache.clear(); if (TAB !== 'col') { BD.sel = null; BD.multi = new Set(); G.sel = null; }
  commit(); renderMain(); renderInspector();
  const cual = si ? 'Ap. Historia' : 'Personajes'; status(n === 1 ? `Carta pasada a la pestaña «${cual}» (Ctrl+Z para deshacer)` : `${n} cartas pasadas a la pestaña «${cual}» (Ctrl+Z para deshacer)`);
}
const pasarBtn = si => `<button data-apoyos="${si ? 1 : 0}">${si ? '☻ Convertir en Apoyo Historia' : '☺ Convertir en Objeto de jugador'}</button>`;

// ---------- pestaña «Otras» (cartas especiales con anverso y reverso a elegir) ----------
function otrasBtns() {
  return `<button class="comp" data-otra="relato" style="--c:${KINDS.relato.color}" title="Texto para contar la historia, por las dos caras"><span class="ico">✎</span>Historia</button>` +
    `<button class="comp" data-otra="texto" style="--c:${KINDS.especial.color}" title="Carta con texto libre en las dos caras"><span class="ico">❖</span>Texto libre</button>` +
    `<button class="comp" data-otra="elegir" style="--c:${KINDS.especial.color}" title="Elige qué va en el anverso y qué va en el reverso"><span class="ico">⇄</span>Elegir anverso y reverso…</button>` +
    tiposPropios().map(k => `<button class="comp" data-comp="${k}" style="--c:${KINDS[k].color}" title="${esc(KINDS[k].hint)}"><span class="ico">${COMP_ICO[k]}</span>${esc(KINDS[k].label)}</button>`).join('');
}
function otraAdd(a, b) {
  if (TAB !== 'otras' && TAB !== 'col') setTab('otras');
  boardAdd('especial'); const n = gnode(BD.sel); if (!n) return;
  const num = P.nodes.filter(m => m.kind === 'especial').length;
  Object.assign(n.props.data, { cara_a: a, cara_b: b, titulo: `${a} ${num}` });
  invalidate(); commit(); renderBoard(); renderInspector();
}
let OTRAS_SEL = { a: 'Adversario', b: 'Texto libre' };
function otrasMenu() {
  const col = s => `<div class="otracol"><label>${s === 'a' ? 'Anverso' : 'Reverso'}<select data-cara="${s}">${FIELD_OPTS['cara_' + s].map(o => `<option ${o === OTRAS_SEL[s] ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label><div class="otrapv" data-pv="${s}"></div></div>`;
  const m = modal('Nueva carta especial', `<div class="hint">Cada cara trae su marco y sus textos ya colocados. Después puedes cambiarlas en el panel de la carta.</div><div class="otras">${col('a')}${col('b')}</div><div class="row"><button class="primary" data-crear>Crear carta</button></div>`);
  const pinta = () => {
    const c = { id: 'otra_prev', kind: 'especial', props: { data: { cara_a: OTRAS_SEL.a, cara_b: OTRAS_SEL.b } } }, r = resolveCard(c), S = sizeOf(r), z = 230 / S.w;
    ['a', 'b'].forEach((s, i) => { const h = m.querySelector(`[data-pv="${s}"]`); h.style.cssText = `width:230px;height:${Math.round(S.h * z)}px`;
      h.innerHTML = `<div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${z});transform-origin:0 0;pointer-events:none">${cardHTML(r, i)}</div>`; autofit(h.firstChild); });
  };
  m.querySelectorAll('[data-cara]').forEach(x => x.onchange = () => { OTRAS_SEL[x.dataset.cara] = x.value; pinta(); });
  m.querySelector('[data-crear]').onclick = () => { m.style.display = 'none'; otraAdd(OTRAS_SEL.a, OTRAS_SEL.b); };
  pinta();
}
