// Biblioteca de plantillas (carpeta plantillas/) y programa «MakeCard».
//  - plantillas/oficiales/<tipo>.json: una por tipo de carta, con candado. plantillas/mias/<id>.json: copias del usuario.
//  - Cada proyecto lleva su propia copia en P.tipos[id]; origen.rev = revisión de la biblioteca de la que salió.
//    Un cambio en la biblioteca no toca el proyecto hasta que se acepta (P.tipos[id].visto = revisión que se decidió no usar).
//  - Una carta usa P.tipos[card.props.plantilla] o, si no tiene, la oficial de su tipo. P.plantillaDe[tipo] = la de las cartas nuevas.
let LIB = {}; // id → { id, tipo, oficial, modificada, plantilla: {name,size,faces,defaults}, rev }

// ---------- revisiones: huella del contenido, sin contar los ids de las capas ni el nombre ----------
function canon(x) {
  if (Array.isArray(x)) return x.map(canon);
  if (!x || typeof x !== 'object') return x;
  const o = {}; Object.keys(x).sort().forEach(k => { if (k !== 'id' && x[k] !== undefined) o[k] = canon(x[k]); }); return o;
}
const igualCapas = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
function revPl(p) {
  const s = JSON.stringify(canon({ size: p.size, faces: p.faces, defaults: p.defaults }));
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

async function cargarPlantillas() {
  if (!SERVER) return;
  try {
    const r = await (await pide('api/plantillas', { cache: 'no-store' })).json(); if (!r.ok) return;
    const nueva = {}; r.plantillas.filter(p => (CARD_TYPES[p.tipo] && !propioDe(p.tipo) || propioLimpio(p.plantilla?.propio)?.id === p.tipo) && p.plantilla?.faces).forEach(p => { nueva[p.id] = { ...p, rev: revPl(p.plantilla) }; });
    LIB = nueva; registraPropios();
  } catch (e) { console.warn('plantillas', e); }
}
async function postJSON(url, obj) {
  try { return await (await pide(url, { method: 'POST', body: JSON.stringify(obj) })).json(); } catch (e) { return { ok: false, error: 'No hay conexión con el programa (¿has cerrado la ventana de Iniciar?)' }; }
}
async function guardarEnBiblioteca(datos) { // {id, tipo, oficial, desbloqueada, base, plantilla}
  const r = await postJSON('api/plantilla', datos);
  if (r.ok) LIB[r.plantilla.id] = { ...r.plantilla, rev: revPl(r.plantilla.plantilla) };
  return r;
}
const idNuevo = nombre => 'mia-' + (quitaAcentos(nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'plantilla') + '-' + Date.now().toString(36);
const nombrePl = id => P.tipos?.[id]?.props?.name || LIB[id]?.plantilla?.name || CARD_TYPES[baseDe(id)]?.label || id;
// (un Apoyo Historia también puede usar una plantilla mía de Objeto)
const miasDe = kind => kind === 'apoyo_historia' ? [...miasTipo(kind), ...miasTipo('objeto')] : miasTipo(kind);
const miasTipo = kind => [...new Set([...Object.values(LIB).filter(b => !b.oficial && b.tipo === kind && !esOficial(b.id)).map(b => b.id), ...Object.keys(P.tipos || {}).filter(id => !esOficial(id) && P.tipos[id].tipo === kind)])];

// ---------- la copia del proyecto frente a la biblioteca ----------
// 'ok' al día · 'cambio' distinta y sin decidir · 'propia' distinta y se decidió mantenerla · 'sola' ya no está en la biblioteca
function estadoPl(id) {
  const t = P.tipos?.[id], b = LIB[id]; if (!t) return 'ok'; if (!b) return esOficial(id) ? 'ok' : 'sola';
  return revPl(t.props) === b.rev ? 'ok' : t.visto === b.rev ? 'propia' : 'cambio';
}
const carasEsp = c => ['a', 'b'].map(s => CARAS[caraDe(c, s)]).filter(x => !x.trasera && x.kind !== 'especial').map(x => tipoEn(x.kind, orientaDe(c)).id.slice(5));
const cartasDePl = id => P.nodes.filter(n => isCard(n) && (tipoIdDe(n) === id || n.kind === 'especial' && carasEsp(n).includes(id) || conReversos(n.kind) && REVERSOS[reversoDe(n)].cara && tipoEn(CARAS[reversoDe(n)].kind, orientaDe(n)).id === 'tipo_' + id));
let AVISO_OCULTO = '';
const pendientesPl = () => Object.keys(P.tipos || {}).filter(id => estadoPl(id) === 'cambio');
function revisarPlantillas() {
  if (MAQ || !P.tipos) return;
  let tocado = false;
  for (const id of Object.keys(P.tipos)) {
    const t = P.tipos[id], b = LIB[id]; if (!b) continue;
    const r = revPl(t.props);
    if (r === b.rev) { if (t.origen?.rev !== r) { t.origen = { rev: r }; tocado = true; } }
    else if (t.origen?.rev === r && !cartasDePl(id).length) { P.tipos[id] = buildTipo(id); tocado = true; } // sin cartas y sin tocar: se pone al día sola
  }
  if (tocado) { registraPropios(); lastSnap = snapshot(); save(); }
  pintaAvisoPl();
}
function pintaAvisoPl() {
  const box = $('#avisoPl'); if (!box || MAQ) return;
  const ps = pendientesPl(), clave = ps.map(id => id + LIB[id].rev).join();
  const bt = $('#btnPlant'); if (bt) bt.innerHTML = '▣ Plantillas' + (ps.length ? ` <b class="globo">${ps.length}</b>` : '');
  if (!ps.length || clave === AVISO_OCULTO) { box.style.display = 'none'; return; }
  const noms = ps.map(id => `«${esc(nombrePl(id))}»`).join(', ');
  box.innerHTML = `<span>▣ ${ps.length === 1 ? `La plantilla ${noms} de este proyecto es distinta de la de la biblioteca.` : `${ps.length} plantillas de este proyecto son distintas de las de la biblioteca: ${noms}.`} Tus cartas no han cambiado.</span><button class="primario" data-ver>${ps.length === 1 ? 'Ver antes y después' : 'Ver y actualizar todas'}</button><button data-no>Ahora no</button>`;
  box.style.display = 'flex';
  box.querySelector('[data-ver]').onclick = plantillasProyecto;
  box.querySelector('[data-no]').onclick = () => { AVISO_OCULTO = clave; pintaAvisoPl(); };
}
let ultimaRevision = 0;
async function alVolver() { // al volver a esta ventana (p. ej. después de guardar en MakeCard)
  if (MAQ || !SERVER || document.hidden || Date.now() - ultimaRevision < 1500) return;
  ultimaRevision = Date.now(); await cargarPlantillas(); revisarPlantillas(); renderCinta();
  if (MODE === 'graph' && G.sel && !isTyping()) renderInspector(); // la lista de plantillas de la carta
}
window.addEventListener('focus', alVolver); document.addEventListener('visibilitychange', alVolver);

// Miniaturas de las dos caras con unas capas concretas (y los datos de una carta, si la hay)
function carasHTML(tipo, props, card, ancho = 170) {
  let ctx; const id = card ? tipoIdDe(card) : null;
  if (card && P.tipos[id]) { const t = P.tipos[id], old = t.props; t.props = props; try { ctx = resolveCard({ ...card, props: { ...card.props, maq: undefined } }); } finally { t.props = old; } }
  else ctx = tipoCtx({ tipo, props });
  const S = sizeOf(props), w = S.w > S.h ? ancho * 1.35 : ancho, k = w / S.w;
  return ctx.faces.map((f, i) => `<div class="plcara" style="width:${w}px;height:${Math.round(S.h * k)}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${k});transform-origin:0 0;pointer-events:none">${cardHTML(ctx, i)}</div></div>`).join('');
}
const ajusta = m => m.querySelectorAll('.plcara .card').forEach(autofit);

// MakeCard: los cinco reversos de un Apoyo Historia. Los de Adversario único y Peligro son la cara de esas plantillas
function verReversos(tipo) {
  const c = r => ({ id: 'rev_prev', kind: tipo.tipo, props: { plantilla: tipo.id.slice(5), data: { reverso: r } } }), S = sizeOf(tipo.props), k = 190 / S.w;
  const m = modal('Reversos del Apoyo Historia', `<div class="hint">En EscCard se elige en cada carta. Los reversos con texto se numeran con a y b.</div><div class="reversos">${Object.entries(REVERSOS).map(([r, o]) => `<div><div class="plcara" style="width:190px;height:${Math.round(S.h * k)}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${k});transform-origin:0 0;pointer-events:none">${cardHTML(resolveCard(c(r)), 1)}</div></div><b>${esc(r)}</b><small>${esc(o.txt)}</small>${o.cara ? `<button data-ir="${tipoEn(CARAS[o.cara].kind, orientacion(tipo.props)).id.slice(5)}">Abrir su plantilla</button>` : ''}</div>`).join('')}</div>`);
  m.querySelector('.mbox').classList.add('plancha'); ajusta(m);
  m.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { m.style.display = 'none'; abrirPlantilla(b.dataset.ir); });
}

// Ventana «Plantillas de este proyecto»
function plantillasProyecto() {
  const ids = Object.keys(P.tipos).filter(id => !(HERO && baseDe(id) === 'referencia')).filter(id => estadoPl(id) === 'cambio' || cartasDePl(id).length || estadoPl(id) === 'propia');
  const orden = { cambio: 0, propia: 1, sola: 2, ok: 3 }; ids.sort((a, b) => orden[estadoPl(a)] - orden[estadoPl(b)]);
  const plural = (n, t) => `${n} ${t}${n === 1 ? '' : 's'}`;
  const fila = id => {
    const e = estadoPl(id), t = P.tipos[id], cs = cartasDePl(id), propias = cs.filter(conAjustes).length, usan = cs.length - propias;
    const cuenta = cs.length ? `${plural(cs.length, 'carta')}${propias ? ` (${propias} con ajustes propios, que no cambia${propias === 1 ? '' : 'n'})` : ''}` : 'sin cartas';
    if (e === 'ok' || e === 'sola') return `<li class="plok"><b>${esc(t.props.name)}</b> <span class="suave">${cuenta} · ${e === 'ok' ? '✓ al día' : 'solo está en este proyecto'}</span></li>`;
    const c = cs.find(x => !x.props.maq && x.kind !== 'especial'), porMaq = t.origen && t.origen.rev === revPl(t.props);
    return `<li class="plcambio" data-id="${esc(id)}"><div><label title="Marcada: se actualiza con el botón de arriba"><input type="checkbox" data-marca="${esc(id)}" ${e === 'cambio' ? 'checked' : ''}> <b>${esc(t.props.name)}</b></label> <span class="suave">${cuenta}</span></div>
      <div class="hint">${porMaq ? 'La plantilla se ha cambiado en MakeCard después de usarla aquí.' : 'Este proyecto lleva una versión propia de la plantilla, distinta de la de la biblioteca.'}${e === 'propia' ? ' <b>Has decidido mantener la de este proyecto.</b>' : ''}</div>
      <div class="plpar"><div><h4>Ahora, en este proyecto</h4><div class="plcaras">${carasHTML(t.tipo, t.props, c)}</div></div><div><h4>En la biblioteca</h4><div class="plcaras">${carasHTML(t.tipo, LIB[id].plantilla, c)}</div></div></div>
      <div class="row"><button class="primary" data-act title="Pone la de la biblioteca en este proyecto (se puede deshacer con Ctrl+Z)">Usar la de la biblioteca${usan ? ` (cambia ${plural(usan, 'carta')})` : ''}</button>${e === 'cambio' ? '<button data-man>Mantener la de este proyecto</button>' : ''}${esOficial(id) && baseDe(id) !== 'especial' ? '<button data-mia title="Guarda la de este proyecto en tu biblioteca y la siguen usando las mismas cartas">Guardarla como plantilla mía…</button>' : ''}</div></li>`;
  };
  const distintas = ids.filter(id => ['cambio', 'propia'].includes(estadoPl(id)));
  const m = modal('Plantillas de este proyecto', `<p class="suave">El proyecto guarda una copia de cada plantilla que usa. Las plantillas se diseñan en <b>MakeCard</b>; aquí decides si este proyecto usa los cambios.</p>${distintas.length ? `<div class="plbarra"><button class="primary" data-todas></button><button data-marcar="1">Marcar todas</button><button data-marcar="">Desmarcar todas</button><span class="suave">Desmarca las que no quieras cambiar. Se deshace todo junto con Ctrl+Z.</span></div>` : ''}<ul class="pllista">${ids.map(fila).join('')}</ul>`);
  m.querySelector('.mbox').classList.add('plancha'); ajusta(m);
  const marcas = () => [...m.querySelectorAll('[data-marca]')], elegidas = () => marcas().filter(x => x.checked).map(x => x.dataset.marca);
  const cuentaMarcas = () => { // cartas que cambian de verdad: sin las de ajustes propios y sin contar dos veces la misma
    const b = m.querySelector('[data-todas]'); if (!b) return; const s = elegidas(), n = new Set(s.flatMap(id => cartasDePl(id).filter(c => !conAjustes(c)))).size;
    b.disabled = !s.length; b.textContent = s.length ? `Actualizar ${plural(s.length, 'plantilla')} (cambia ${plural(n, 'carta')})` : 'Ninguna plantilla marcada';
  };
  cuentaMarcas(); m.querySelector('.mbody').onchange = cuentaMarcas;
  m.querySelector('.mbody').onclick = async e => {
    const bt = e.target.closest('button');
    if (bt?.dataset.marcar != null) { marcas().forEach(x => { x.checked = !!bt.dataset.marcar; }); return cuentaMarcas(); }
    if (bt?.dataset.todas != null) {
      const s = elegidas(); alDiaPl(s); trasCambioPl();
      if (pendientesPl().length) plantillasProyecto(); else m.style.display = 'none';
      return status(s.length === 1 ? 'Actualizada 1 plantilla. Se puede deshacer con Ctrl+Z' : `Actualizadas ${s.length} plantillas. Se puede deshacer con Ctrl+Z`);
    }
    const b = e.target.closest('button'), id = b?.closest('[data-id]')?.dataset.id; if (!id) return;
    if (b.dataset.act != null) { alDiaPl([id]); status(`Plantilla «${nombrePl(id)}» actualizada en este proyecto`); }
    else if (b.dataset.man != null) P.tipos[id].visto = LIB[id].rev;
    else if (b.dataset.mia != null) { if (!await guardarComoMia(id)) return; }
    trasCambioPl(); if (pendientesPl().length) plantillasProyecto(); else m.style.display = 'none';
  };
}
// Pone en el proyecto las plantillas de la biblioteca. La carta abierta en el editor, si no tenía ajustes propios, también cambia
function alDiaPl(ids) {
  const c = cartaL(), libre = c && !cartaCambiada(); ids.forEach(id => { P.tipos[id] = buildTipo(id); }); if (libre) ponCopia(c);
}
const conAjustes = c => !!c.props.maq && (c !== cartaL() || cartaCambiada()); // la copia de la carta abierta no cuenta si está igual
function trasCambioPl() { registraPropios(); G.thumbCache.clear(); BD.cache.clear(); invalidate(); commit(); refresh(); pintaAvisoPl(); }
// La versión de este proyecto pasa a ser una plantilla mía; las mismas cartas la siguen usando, así que no cambia ninguna
async function guardarComoMia(id) {
  if (!SERVER) { alert('Abre el programa con Iniciar para guardar plantillas.'); return false; }
  const t = P.tipos[id], kind = t.tipo, nombre = (prompt('Nombre de la plantilla:', t.props.name + ' (mía)') || '').trim(); if (!nombre) return false;
  const nid = idNuevo(nombre), r = await guardarEnBiblioteca({ id: nid, tipo: kind, plantilla: { ...clone(t.props), name: nombre } });
  if (!r.ok) { modal('No se pudo guardar', esc(r.error)); return false; }
  const usan = P.nodes.filter(n => isCard(n) && tipoIdDe(n) === id);
  P.tipos[nid] = { id: 'tipo_' + nid, kind: 'tipo', tipo: kind, origen: { rev: LIB[nid].rev }, props: { ...clone(t.props), name: nombre } };
  usan.forEach(n => { n.props.plantilla = nid; });
  if (tipoPartida(kind) === id) (P.plantillaDe = P.plantillaDe || {})[kind] = nid; // también para las cartas nuevas y las caras de «Otras»
  P.tipos[id] = buildTipo(id);
  status(`Guardada como «${nombre}» en ${guardadoEn('plantillas/mias')}`); return true;
}
// Cambia la plantilla de una carta. Las piezas elegidas a mano (marco, trasera) pasan a su versión en la orientación nueva
function ponPlantilla(c, id) {
  const t = tipoNode(id) || (P.tipos[id] = buildTipo(id)), o = orientacion(t.props);
  if (id === c.kind) delete c.props.plantilla; else c.props.plantilla = id;
  ['marco', 'marco_b', 'trasera'].forEach(k => { if (c.props.data[k]) c.props.data[k] = girada(c.props.data[k], o); });
  delete c.props.maq;
}
const BOTONES_O = (o, attr) => `<span class="orienta" role="group" aria-label="Orientación"><button ${attr}="v" class="${o === 'v' ? 'on' : ''}" aria-pressed="${o === 'v'}">▯ Vertical</button><button ${attr}="h" class="${o === 'h' ? 'on' : ''}" aria-pressed="${o === 'h'}">▭ Horizontal</button></span>`;
function plantillaPanel(n, row) {
  const mias = miasDe(n.kind), cur = tipoIdDe(n), o = orientaDe(n), lbl = CARD_TYPES[n.kind].label, ids = [n.kind, otraPl(n.kind), ...mias];
  const d = row(`<div class="field"><label>Plantilla</label><div class="row">${BOTONES_O(o, 'data-o')}</div>${mias.length ? `<select style="width:100%">${ids.map(id => `<option value="${esc(id)}" ${id === cur ? 'selected' : ''}>${esOficial(id) ? `${propioDe(n.kind) ? '' : '🔒 '}${esc(lbl)}, ${id === oficialEn(n.kind, 'h') ? 'horizontal' : 'vertical'}${propioDe(n.kind) ? '' : ' (oficial)'}` : esc(LIB[id]?.plantilla.name || nombrePl(id))}</option>`).join('')}</select>` : ''}<div class="row"><button data-todas title="Todas las cartas de este tipo, y las que añadas después, usarán esta plantilla">Usarla en todas: ${esc(lbl)}</button></div></div>`);
  const cambia = id => {
    if (id === cur) return false;
    if (n.props.maq && !confirm('Esta carta tiene ajustes propios de capas. Al cambiar de plantilla se pierden. ¿Seguir?')) return false;
    ponPlantilla(n, id); trasCambioPl(); return true;
  };
  d.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { if (b.dataset.o !== o) cambia(tipoEn(n.kind, b.dataset.o).id.slice(5)); });
  const sel = d.querySelector('select'); if (sel) sel.onchange = () => { if (!cambia(sel.value)) sel.value = cur; };
  d.querySelector('[data-todas]').onclick = () => {
    const cs = P.nodes.filter(c => c.kind === n.kind), aj = cs.filter(c => c.props.maq && tipoIdDe(c) !== cur).length;
    if (!confirm(`¿Usar esta plantilla en las ${cs.length} cartas de tipo ${lbl} y en las que añadas después?${aj ? ` ${aj} tiene${aj === 1 ? '' : 'n'} ajustes propios de capas, que se pierden.` : ''}`)) return;
    cs.forEach(c => { if (tipoIdDe(c) !== cur) ponPlantilla(c, cur); });
    P.plantillaDe = P.plantillaDe || {}; if (cur === n.kind) delete P.plantillaDe[n.kind]; else P.plantillaDe[n.kind] = cur;
    trasCambioPl();
  };
}

// ---------- editor de una carta: resetear a la plantilla (toda o una capa) ----------
const cartaL = () => cardMode() ? gnode(L.cardId) : null;
function capaBase(n) {
  const c = cartaL(), f = c && facesBase(c)[L.face]; if (!f || !n) return null;
  return f.nodes.find(x => x.id === n.id) || f.nodes.find(x => x.type === n.type && x.name === n.name) || null;
}
const capaCambiada = n => { const b = capaBase(n); return !!b && !igualCapas(b, n); };
const cartaCambiada = () => { const c = cartaL(); return !!c && !!c.props.maq && !igualCapas(c.props.maq.faces, facesBase(c)); };
function resetCapa() {
  const n = lsel(), b = capaBase(n); if (!b) return;
  const f = lface(); f.nodes[f.nodes.indexOf(n)] = Object.assign(clone(b), { id: n.id });
  commit(); renderLayout(); status(`Capa «${b.name}» como en la plantilla`);
}
// Se llama después de cada cambio: botones de resetear, marcas de la lista de capas y barra de MakeCard
function trasCommit() {
  if (MODE !== 'layout') return;
  if (MAQ) { barraMaq(); return; }
  const b = $('#comps [data-cx="tipo"]'); if (b) b.disabled = !cartaCambiada();
  const r = $('#resetCapa'); if (r) r.style.display = capaCambiada(lsel()) ? '' : 'none';
  $$('#layers li').forEach(li => { const n = lface().nodes.find(x => x.id === li.dataset.id); li.classList.toggle('cambiada', !!n && capaCambiada(n)); });
}

// =====================================================================
// Programa «MakeCard»: solo plantillas, sin proyecto
// =====================================================================
const ABIERTAS = new Set(); // oficiales desbloqueadas ahora mismo
const plActual = () => MAQ && typeof L.tplId === 'string' && L.tplId.startsWith('tipo_') ? L.tplId.slice(5) : null;
const deCasa = id => esOficial(id) && !esPropia(id); // las oficiales, con candado
const bloqueada = () => { const id = plActual(); return !!id && deCasa(id) && !ABIERTAS.has(id); };
const sinGuardarPl = id => { const t = P.tipos?.[id], b = LIB[id]; return !!t && (!b || revPl(t.props) !== b.rev || t.props.name !== b.plantilla.name); };
const algoSinGuardar = () => MAQ && Object.keys(P.tipos || {}).some(id => LIB[id] && sinGuardarPl(id));
window.makecardSinGuardar = algoSinGuardar; // la ventana Qt lo pregunta al cerrar

function abrirBiblioteca() {
  P = { version: 9, library: {}, nodes: [], links: [], view: { x: 0, y: 0, z: 1 }, tipos: {} };
  ensureTipos(); Object.keys(LIB).forEach(id => { if (!P.tipos[id]) P.tipos[id] = buildTipo(id); });
  let id = ''; try { id = localStorage.getItem('makecard.maq.ultima') || ''; } catch (e) {}
  lastSnap = snapshot(); history = []; future = []; L.tab = 'props'; abrirPlantilla(P.tipos[id] ? id : 'peligro', true);
}
function abrirPlantilla(id, forzar) {
  const antes = plActual(); if (!forzar && id === antes) return;
  closeInPlace(true); if (antes && !sinGuardarPl(antes)) ABIERTAS.delete(antes); // al salir de una oficial se vuelve a bloquear
  history = []; future = []; L.sel = null; L.face = 0; L.cardId = null; L.tplId = 'tipo_' + id; MODE = 'layout';
  try { localStorage.setItem('makecard.maq.ultima', id); } catch (e) {}
  setMode('layout');
}
function cintaMaq() {
  const act = plActual();
  const bt = id => { const t = P.tipos[id], of = esOficial(id), otra = of && otraPl(id), sg = [id, otra].some(x => x && P.tipos[x] && LIB[x] && sinGuardarPl(x)); return `<button class="comp ${act === id || otra && act === otra ? 'activo' : ''}" data-tipo="${esc(id)}" style="--c:${KINDS[t.tipo].color}" title="${esc(KINDS[t.tipo].hint)}"><span class="ico">${COMP_ICO[t.tipo]}</span>${esc(of ? CARD_TYPES[id].label : t.props.name)}${sg ? ' •' : ''}</button>`; };
  const mias = Object.keys(P.tipos).filter(id => !esOficial(id));
  return `<span class="plgrupo">✚<br>Tipos míos</span>${tiposPropios().map(bt).join('')}<button class="comp tpnuevo" data-tiponuevo title="Crea un tipo de carta con su nombre, su color y sus campos"><span class="ico">✚</span>Tipo nuevo…</button><span class="plgrupo">🔒<br>Oficiales</span>${Object.keys(CARD_TYPES).filter(k => !propioDe(k)).map(bt).join('')}<span class="plgrupo">✎<br>Mías</span>${mias.map(bt).join('') || '<span class="suave plvacio">Duplica una oficial<br>para hacer la tuya</span>'}`;
}
function barraMaq() {
  const box = $('#maqbar'), id = plActual(); if (!box || !id) return;
  const t = P.tipos[id], bl = bloqueada(), of = deCasa(id), pr = esPropia(id), sg = sinGuardarPl(id);
  $('#vlayout').classList.toggle('bloqueada', bl);
  const ot = of || pr ? BOTONES_O(orientacion(t.props), 'data-gira') : '';
  box.innerHTML = `<b>${esc(of || pr ? CARD_TYPES[t.tipo].label : t.props.name)}</b>${ot}<span class="chip ${bl ? 'cerrada' : of ? 'abierta' : 'mia'}">${bl ? '🔒 Oficial, bloqueada' : of ? '🔓 Oficial, desbloqueada' : pr ? '✚ Tipo propio' : '✎ Plantilla mía'}</span>${sg ? '<span class="chip sin">Cambios sin guardar</span>' : ''}
    <span class="crece"></span>
    ${bl ? '' : `<button data-m="guardar" class="primary" ${sg ? '' : 'disabled'}>💾 Guardar plantilla</button><button data-m="descartar" ${sg ? '' : 'disabled'}>↺ Descartar cambios</button>`}
    ${pr ? '<button data-m="tipo" title="Cambia el nombre, el color, la composición y los campos">✚ Cambiar el tipo…</button>' : ''}
    <button data-m="duplicar" ${bl ? 'class="primary"' : ''} title="Crea una plantilla tuya a partir de esta">⧉ Duplicar</button>
    <button data-m="bajar" title="Descarga esta plantilla en un archivo, con las piezas tuyas que use">⇩ Archivo</button><button data-m="cargar" title="Añade una plantilla desde un archivo">⇪ Cargar</button>
    ${of ? `<button data-m="candado">${bl ? '🔓 Desbloquear…' : '🔒 Bloquear'}</button>` : ''}
    <button data-m="versiones" title="Versiones anteriores de esta plantilla">↶ Versiones</button>
    ${of ? '' : `<button data-m="borrar" class="danger">🗑 Borrar${pr ? ' el tipo' : ''}</button>`}`;
  const bts = $$('#left button, #btnCopyFace, #btnBackImg, #ltitle, #lpanel input, #lpanel textarea, #lpanel select, #lpanel button');
  bts.forEach(b => { if (bl) { if (!b.disabled) { b.disabled = true; b.dataset.candado = '1'; } } else if (b.dataset.candado) { b.disabled = false; delete b.dataset.candado; } });
}
const avisaBloqueo = () => status('🔒 Plantilla oficial bloqueada: duplícala para hacer la tuya, o pulsa «Desbloquear»');
async function accionMaq(a) {
  const id = plActual(); if (!id) return; const t = P.tipos[id];
  if (['guardar', 'duplicar', 'versiones', 'borrar'].includes(a) && !SERVER) return alert('Abre el programa con Iniciar para poder guardar plantillas.');
  closeInPlace(true);
  if (a === 'guardar') return guardarPlantilla();
  if (a === 'descartar') { if (!confirm(`¿Descartar los cambios sin guardar de «${t.props.name}»?`)) return; P.tipos[id] = buildTipo(id); L.sel = null; commit(); return renderLayout(); }
  if (a === 'duplicar') {
    const nombre = (prompt('Nombre de la plantilla nueva:', t.props.name + ' (mía)') || '').trim(); if (!nombre) return;
    const r = await guardarEnBiblioteca({ id: idNuevo(nombre), tipo: t.tipo, plantilla: { ...clone(t.props), name: nombre } });
    if (!r.ok) return modal('No se pudo duplicar', esc(r.error));
    P.tipos[r.plantilla.id] = buildTipo(r.plantilla.id); lastSnap = snapshot(); abrirPlantilla(r.plantilla.id); return status(`Creada «${nombre}». Ya puedes cambiarla.`);
  }
  if (a === 'candado') {
    if (!bloqueada()) { if (sinGuardarPl(id)) return modal('Hay cambios sin guardar', '<p>Guarda la plantilla o descarta los cambios antes de bloquearla.</p>'); ABIERTAS.delete(id); history = []; future = []; return renderLayout(); }
    const m = modal('Desbloquear una plantilla oficial', `<p>Vas a poder cambiar la plantilla oficial <b>«${esc(t.props.name)}»</b>.</p><p>Al guardarla, la usarán los proyectos nuevos. En los que ya tienes no cambia nada hasta que lo aceptes en cada uno. La versión anterior se guarda en «Versiones».</p><div class="row"><button class="danger" data-si>🔓 Desbloquear</button><button data-dup>⧉ Mejor hacer una copia mía</button></div>`);
    m.querySelector('[data-si]').onclick = () => { m.style.display = 'none'; ABIERTAS.add(id); history = []; future = []; renderLayout(); status(`«${t.props.name}» desbloqueada. Se vuelve a bloquear al cambiar de plantilla.`); };
    m.querySelector('[data-dup]').onclick = () => { m.style.display = 'none'; accionMaq('duplicar'); };
    return;
  }
  if (a === 'versiones') return versionesMaq(id);
  if (a === 'bajar') return bajarPlantilla(id);
  if (a === 'cargar') return pickFiles('.json', false, async ([f]) => cargarPlantilla(await f.text()));
  if (a === 'tipo') return editorTipo(t.tipo);
  if (a === 'borrar' && esPropia(id)) return borraTipo(t.tipo);
  if (a === 'borrar') {
    if (!confirm(`¿Borrar la plantilla «${t.props.name}»? Los proyectos que la usan conservan su copia. La última versión queda guardada por si la necesitas.`)) return;
    const r = await postJSON('api/plantilla-borrar', { id }); if (!r.ok) return modal('No se pudo borrar', esc(r.error));
    delete P.tipos[id]; delete LIB[id]; lastSnap = snapshot(); abrirPlantilla(t.tipo, true); status('Plantilla borrada');
  }
}
// Plantilla en un archivo, para compartirla o llevarla a otro ordenador
async function bajarPlantilla(id) {
  const t = P.tipos[id], pl = { app: 'makecard', formato: 1, id, tipo: t.tipo, oficial: deCasa(id), plantilla: t.props, piezas: {} };
  if (esPropia(id)) { const k = t.tipo; Object.assign(pl, { id: k, plantilla: tipoNode(k).props, otra: tipoNode(otraPl(k)).props }); } // un tipo propio se lleva entero
  for (const k of piezasPropiasDe(JSON.stringify([pl.plantilla, pl.otra]))) pl.piezas[k] = { src: await datosDe(ASSETS[k]), carpeta: carpetaDe(k) };
  download(new Blob([JSON.stringify(pl)], { type: 'application/json' }), slug(t.props.name) + '.plantilla.json');
}
async function cargarPlantilla(txt) {
  let d; try { d = JSON.parse(txt); } catch (e) {}
  if (d?.app !== 'makecard' || !CARD_TYPES[d.tipo] && propioLimpio(d.plantilla?.propio)?.id !== d.tipo || !Array.isArray(d.plantilla?.faces)) return modal('No se pudo cargar', '<p>Ese archivo no es una plantilla de MakeCard.</p>');
  for (const [k, p] of Object.entries(d.piezas || {})) if (!ASSETS[k]) {
    if (WEB) await pide(`api/pieza?carpeta=${encodeURIComponent(p.carpeta)}&nombre=${encodeURIComponent(k)}`, { method: 'POST', body: p.src });
    else { const b = await (await fetch(p.src)).blob(), ext = { 'image/svg+xml': 'svg', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[b.type] || 'png'; await pide(`api/pieza?carpeta=${encodeURIComponent(p.carpeta)}&nombre=${encodeURIComponent(k + '.' + ext)}`, { method: 'POST', body: b }); }
  }
  if (Object.keys(d.piezas || {}).length) await loadResources();
  if (d.plantilla.propio && d.id === d.tipo) return cargaTipo(d);
  const nombre = d.plantilla.name || CARD_TYPES[d.tipo].label, r = await guardarEnBiblioteca({ id: idNuevo(nombre), tipo: d.tipo, plantilla: { ...d.plantilla, name: d.oficial ? nombre + ' (archivo)' : nombre } });
  if (!r.ok) return modal('No se pudo cargar', esc(r.error));
  registraPropios(); P.tipos[r.plantilla.id] = buildTipo(r.plantilla.id); lastSnap = snapshot(); abrirPlantilla(r.plantilla.id); status(`Cargada «${r.plantilla.plantilla.name}»`);
}
async function guardarPlantilla() {
  const id = plActual(); if (!id) return; if (bloqueada()) return avisaBloqueo();
  if (!sinGuardarPl(id)) return status('No hay cambios que guardar');
  const t = P.tipos[id], r = await guardarEnBiblioteca({ id, tipo: t.tipo, oficial: deCasa(id), desbloqueada: ABIERTAS.has(id), base: LIB[id]?.modificada ?? null, plantilla: t.props });
  if (!r.ok) return modal('No se pudo guardar', `<p>${esc(r.error)}</p>`);
  renderLayout(); status(`Guardada «${t.props.name}». Los proyectos que la usan te avisarán.`);
}
async function versionesMaq(id) {
  const r = await (await pide('api/plantilla-versiones?id=' + encodeURIComponent(id), { cache: 'no-store' })).json();
  const t = P.tipos[id];
  const m = modal(`Versiones de «${t.props.name}»`, r.versiones?.length ? `<p class="suave">Cada vez que guardas, la versión anterior queda aquí. Elige una para verla.</p><div class="plver"><ul class="plist">${r.versiones.map(v => `<li data-v="${esc(v.archivo)}">${esc(v.fecha)}</li>`).join('')}</ul><div class="plvista"></div></div>` : '<p>Todavía no hay versiones anteriores: aparecen al guardar cambios.</p>');
  m.querySelector('.mbox').classList.add('plancha');
  const ul = m.querySelector('.plist'); if (!ul) return;
  ul.onclick = async e => {
    const li = e.target.closest('[data-v]'); if (!li) return;
    const v = await (await pide(`plantillas/versiones/${encodeURIComponent(id)}/${encodeURIComponent(li.dataset.v)}`, { cache: 'no-store' })).json();
    ul.querySelectorAll('li').forEach(x => x.classList.toggle('on', x === li));
    const box = m.querySelector('.plvista');
    box.innerHTML = `<h4>${esc(li.textContent)}</h4><div class="plcaras">${carasHTML(t.tipo, v.plantilla)}</div><h4>Ahora</h4><div class="plcaras">${carasHTML(t.tipo, t.props)}</div><div class="row">${bloqueada() ? '<span class="hint">Desbloquea la plantilla para poder recuperarla.</span>' : '<button class="primary" data-rec>Recuperar esta versión</button>'}</div>`; ajusta(box);
    const b = box.querySelector('[data-rec]'); if (b) b.onclick = () => { t.props = clone(v.plantilla); L.sel = null; m.style.display = 'none'; commit(); renderLayout(); status('Versión recuperada. Pulsa «Guardar plantilla» para que quede.'); };
  };
}
function bindMaq() {
  $('#btnMaq').onclick = () => window.open('makecard.html', 'makecard');
  $('#btnCreador').onclick = () => window.open('esccard.html', 'esccard');
  $('#btnPlant').onclick = plantillasProyecto;
  if (!MAQ) return;
  $('#maqbar').onclick = e => { const g = e.target.closest('[data-gira]'); if (g) return abrirPlantilla(oficialEn(P.tipos[plActual()].tipo, g.dataset.gira)); const b = e.target.closest('[data-m]'); if (b) accionMaq(b.dataset.m); };
  window.addEventListener('beforeunload', e => { if (algoSinGuardar()) { e.preventDefault(); e.returnValue = ''; } });
  window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); document.activeElement?.blur?.(); guardarPlantilla(); } });
}
