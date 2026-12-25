// Arranque, modos (grafo / maquetación), inspector, biblioteca, guardado y exportaciones.
const STORE = 'makecard.proyecto';
let MODE = 'graph';
let history = [], future = [], lastSnap = '';

// ---------- persistencia / historial ----------
const snapshot = () => JSON.stringify(P);
function commit() {
  if (MAQ && bloqueada() && snapshot() !== lastSnap) { restore(lastSnap); return avisaBloqueo(); } // último seguro: una oficial con candado no cambia
  history.push(lastSnap); if (history.length > 80) history.shift(); future = []; if (!MAQ) P.abierto ||= idAbierto(); lastSnap = snapshot(); save(); trasCommit();
}
function undo() { if (!history.length) return; future.push(snapshot()); restore(history.pop()); }
function redo() { if (!future.length) return; history.push(snapshot()); restore(future.pop()); }
function restore(s) { P = JSON.parse(s); registraPropios(); lastSnap = s; invalidate(); save(); refresh(); }
let saveT;
function save() {
  if (MAQ) return; // MakeCard guarda plantillas (plantillas.js), no proyectos
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    alm.pon(STORE, snapshot()).then(() => status('Guardado en el navegador'), () => status('⚠ No se puede guardar en el navegador: usa «⇩ Archivo»'));
  }, 500);
}
// De qué proyecto guardado salió lo que hay en pantalla y qué fecha tenía: así se nota si otra ventana, otro navegador u otro proyecto con el mismo nombre lo ha cambiado.
// P.abierto = id de esta apertura (no se escribe en el archivo; va en P para que Deshacer también vuelva al de antes) · ABIERTOS[id] = { archivo, fecha, visto }
const STORE_ABIERTOS = 'makecard.abiertos', idAbierto = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let ABIERTOS = {}; try { ABIERTOS = JSON.parse(localStorage.getItem(STORE_ABIERTOS)) || {}; } catch (e) {}
const deArchivo = () => ABIERTOS[P.abierto];
const guardaAbiertos = () => { try { localStorage.setItem(STORE_ABIERTOS, JSON.stringify(ABIERTOS)); } catch (e) {} };
function ponArchivo(archivo, fecha) { ABIERTOS = Object.fromEntries(Object.entries(ABIERTOS).slice(-20)); ABIERTOS[P.abierto ||= idAbierto()] = { archivo, fecha }; guardaAbiertos(); save(); }
const infoProyecto = async archivo => { try { const r = await (await pide('api/proyecto-info?' + new URLSearchParams({ archivo }), { cache: 'no-store' })).json(); return r.ok && r.fecha ? r : null; } catch (e) { return null; } };
const leeProyecto = async a => (await pide('proyectos/' + encodeURIComponent(a), { cache: 'no-store' })).json();
const paraArchivo = p => { const { abierto, ...o } = p; return o; };
const fechaTxt = f => new Date(f).toLocaleString(INTERFAZ, { dateStyle: 'medium', timeStyle: 'short' });
let MIRANDO = false, MIRADO = 0;
async function miraArchivo() { // al abrir el programa y al volver a su ventana
  const b = deArchivo(), id = P.abierto;
  if (!SERVER || MAQ || !b || MIRANDO || Date.now() - MIRADO < 2000 || $('#modal').style.display === 'flex') return;
  MIRANDO = true;
  try {
    const i = await infoProyecto(b.archivo); if (!i || i.fecha === b.fecha || i.fecha === b.visto || P.abierto !== id || $('#modal').style.display === 'flex') return;
    ABIERTOS[id] = { ...b, visto: i.fecha }; guardaAbiertos(); // aquí se avisa una vez por cada cambio; al guardar se pregunta siempre
    avisaArchivo(i, false);
  } finally { MIRANDO = false; MIRADO = Date.now(); }
}
function avisaArchivo(i, guardando) {
  const b = deArchivo(), nuevo = b?.fecha && b.archivo === i.archivo;
  const m = modal(nuevo ? '⚠ El proyecto guardado es más nuevo que lo que ves' : '⚠ Ya hay otro proyecto guardado con ese nombre',
    `<p><b translate="no">${esc(i.archivo)}</b> <span>se guardó el ${fechaTxt(i.fecha)}.</span> ${nuevo ? '<span>Se ha cambiado desde otra ventana u otro navegador.</span>' : ''}</p>
    ${guardando ? `<p><b>Aún no se ha guardado nada.</b> <span>Si guardas encima, lo que hay ahora guardado pasa a las copias de seguridad.</span></p>` : ''}
    <div class="row"><button class="primary" data-pc title="Lo que ves ahora se guarda antes en las copias de seguridad">📂 Abrir el guardado</button>${guardando ? '<button data-encima class="danger">Guardar encima lo que veo</button><button data-otro>Guardar con otro nombre…</button>' : '<button data-seguir>Seguir con lo que veo</button>'}</div>`);
  m.querySelector('.mbody').onclick = async e => {
    const d = e.target.dataset;
    if (d.seguir != null) m.style.display = 'none';
    if (d.pc != null) { m.style.display = 'none'; await backup(true); await abreProyecto(i.archivo); }
    if (d.encima != null) { m.style.display = 'none'; saveProject(true); }
    if (d.otro != null) { const n = (prompt('Nombre para guardarlo aparte:', (P.nombre || '') + ' 2') || '').trim(); if (!n) return; m.style.display = 'none'; P.nombre = n; commit(); refresh(); saveProject(); }
  };
}
async function abreProyecto(p) { const f = await infoProyecto(p); loadProjectObj(await leeProyecto(p), f && { archivo: p, fecha: f.fecha }); }
window.addEventListener('focus', () => miraArchivo()); document.addEventListener('visibilitychange', () => { if (!document.hidden) miraArchivo(); });
const status = t => { $('#status').textContent = t; };
function refresh() { const pn = $('#pname'); if (pn && document.activeElement !== pn) pn.value = P.nombre || ''; if (MODE === 'graph') { renderMain(); renderInspector(); } else { if (!ltpl()) return MAQ ? abrirPlantilla('peligro', true) : setMode('graph'); renderLayout(); } }

function setMode(m) {
  if (m !== 'layout') leaveCardEdit();
  MODE = m;
  $('#vgraph').style.display = m === 'graph' ? '' : 'none';
  $('#vlayout').style.display = m === 'layout' ? '' : 'none';
  markTabs();
  refresh();
}

// ---------- biblioteca de piezas ----------
// Cada pieza: nombre = nombre del TIFF CMYK en tu disco (sin extensión). La imagen aquí es solo una vista previa.
async function importPieces(files) {
  for (const f of files) {
    if (/\.json$/i.test(f.name)) { const o = JSON.parse(await f.text()); Object.assign(P.library, o.library || {}); continue; }
    if (/\.tiff?$/i.test(f.name)) { alert('El navegador no puede leer TIFF. Usa PNG, JPG o SVG, o la versión descargable con el TIFF en la carpeta piezas/.'); continue; }
    const src = await readURL(f);
    const im = new Image(); await new Promise(ok => { im.onload = ok; im.onerror = ok; im.src = src; });
    P.library[f.name.replace(/\.[^.]+$/, '')] = { src, w: im.naturalWidth, h: im.naturalHeight };
  }
  await medirLibreria(); commit(); refresh();
}
// En MakeCard las piezas no van con un proyecto: se guardan en piezas/ (o en este navegador) y valen para todas las plantillas
async function subirPiezas(files) {
  const m = modal('Añadir piezas', `<p>${files.length} archivo${files.length > 1 ? 's' : ''}. Se guarda${files.length > 1 ? 'n' : ''} en ${guardadoEn('piezas')} y se puede${files.length > 1 ? 'n' : ''} usar en todas las plantillas y escenarios.</p><div class="row"><label>Carpeta <select data-c>${Object.values(PIEZA_CARPETAS).map(c => `<option>${c}</option>`).join('')}</select></label><button class="primary" data-go>Guardar</button></div><p class="suave">«Marcos» para los marcos de carta e «Imagenes» para las ilustraciones.</p>`);
  m.querySelector('[data-go]').onclick = async () => {
    const carpeta = m.querySelector('[data-c]').value; let mal = '';
    for (const f of files) {
      if (WEB && /\.tiff?$/i.test(f.name)) { mal = 'El navegador no puede leer TIFF: usa PNG, JPG o SVG.'; continue; }
      const r = await (await pide(`api/pieza?carpeta=${encodeURIComponent(carpeta)}&nombre=${encodeURIComponent(WEB ? f.name.replace(/\.[^.]+$/, '') : f.name)}`, { method: 'POST', body: WEB ? await readURL(f) : f })).json(); if (!r.ok) mal = r.error;
    }
    m.style.display = 'none'; await loadResources(); refresh(); if (mal) modal('No se han añadido todas', `<p>${esc(mal)}</p>`);
  };
}
function listaPiezasHTML(keys, fk, forLayout) {
  const item = (k, src, del) => `<div class="libitem" data-k="${esc(k)}" title="${esc(k)}${forLayout ? ' · clic: añadir como capa' : ''}"><img src="${src}" loading="lazy"/><span>${esc(k)}</span>${del ? `<b data-del="${esc(k)}" title="Quitar">✕</b>` : ''}</div>`;
  const folders = [...new Set(fk.map(carpetaDe))].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b));
  return (fk.length ? folders.map(f => { const ks = fk.filter(k => carpetaDe(k) === f); return `<div class="libh">${f ? esc(f) : 'piezas/ (sin carpeta)'} (${ks.length})</div>` + ks.map(k => item(k, ASSETS[k], WEB && ASSET_INFO[k].propia)).join(''); }).join('') : '<div class="hint">No hay piezas.</div>') +
    (keys.length ? `<div class="libh">Subidas a este proyecto (${keys.length})</div>` + keys.map(k => item(k, P.library[k].src, true)).join('') : '');
}
// La lista solo se vuelve a hacer si han cambiado las piezas; si no, se pone la que ya estaba
const LISTA_PIEZAS = {};
function renderLibrary(box, forLayout) {
  const keys = Object.keys(P.library).sort(), fk = Object.keys(ASSETS).sort();
  const clave = JSON.stringify([WEB, fk.map(k => [k, ASSETS[k].length, ASSETS[k].slice(-60)]), keys.map(k => [k, P.library[k].src.length, P.library[k].src.slice(-60)])]);
  let lista = LISTA_PIEZAS[!!forLayout];
  if (lista?.clave !== clave) {
    lista = LISTA_PIEZAS[!!forLayout] = { clave, el: document.createElement('div') }; lista.el.className = 'libgrupo';
    lista.el.innerHTML = listaPiezasHTML(keys, fk, forLayout);
  }
  if (lista.el.parentNode !== box) box.replaceChildren(lista.el);
  box.onclick = e => {
    const del = e.target.dataset.del;
    if (del && ASSETS[del]) { if (confirm(`¿Quitar «${del}» de este navegador? Las plantillas que la usen se quedarán sin ella.`)) pide('api/pieza-borrar?nombre=' + encodeURIComponent(del), { method: 'POST' }).then(loadResources).then(refresh); return; }
    if (del) { if (confirm('¿Quitar «' + del + '» de tus piezas?')) { delete P.library[del]; commit(); refresh(); } return; }
    const k = e.target.closest('.libitem')?.dataset.k; if (!k) return;
    if (forLayout) {
      if (bloqueada()) return avisaBloqueo();
      const S = sizeOf(ltpl().props), it = P.library[k] || ASSET_INFO[k] || {}, full = it.w && Math.abs(it.w / it.h - S.w / S.h) < 0.03;
      const w = full ? S.w : Math.min(S.w, it.w || 200), h = full ? S.h : Math.round(w * (it.h || 200) / (it.w || 200));
      const n = N('image', k, full ? 0 : Math.round((S.w - w) / 2), full ? 0 : Math.round((S.h - h) / 2), w, h, { src: k, fit: full ? 'stretch' : 'contain' });
      lface().nodes.push(n); L.sel = n.id; L.tab = 'props'; commit(); renderLayout();
    }
  };
}

// ---------- inspector (panel derecho del grafo) ----------
let IFACE = 0;
function renderInspector() {
  const p = $('#inspector'); p.innerHTML = '';
  if (TAB === 'registro' && MODE === 'graph') return renderRegistroPanel(p);
  if (TAB === 'guia' && MODE === 'graph') return renderGuiaPanel(p);
  if (G.selLink) { p.innerHTML = '<h3>Enlace</h3><div class="hint">Pulsa Supr para borrar este enlace, o arrastra desde el enchufe de entrada para soltarlo.</div>'; return; }
  if (TAB !== 'nodos' && BD.selEdge) return boardEdgePanel(p);
  if (TAB !== 'nodos' && MODE === 'graph' && selB().length > 1) return boardMultiPanel(p);
  const n = G.sel && gnode(G.sel);
  if (!n) {
    if (TAB !== 'nodos') return boardHelp(p);
    p.innerHTML = ''; referencias().forEach(r => { if (referencias().length > 1) p.insertAdjacentHTML('beforeend', `<h3>Escenario «${esc(cardTitle(r))}»</h3>`); bloquesPanel(r, html => { p.insertAdjacentHTML('beforeend', html); return p.lastElementChild; }); });
    const ay = document.createElement('div'); p.appendChild(ay);
    ay.innerHTML = `<h3>Cómo funciona</h3><div class="hint">
      <b>«+ Añadir»</b> o <b>doble clic</b> en el lienzo: añadir una Colección o un grupo (Amenaza y Objetivo, Lugares, Peligros…) · <b>Arrastra</b> de un enchufe a otro: conectar · <b>Rueda</b>: zoom · <b>Botón derecho</b> o <b>espacio</b>: mover · <b>Supr</b>: borrar · <b>Ctrl+D</b>: duplicar.<br><br>
      Todo va de izquierda a derecha. La <b>Ficha de escenario</b> es la raíz del escenario: define el icono de escenario, el copyright y el primer número, y cuenta el total de cartas. A su derecha tiene un enchufe por grupo: <b>Amenaza y Objetivo</b>, <b>Lugares</b>, <b>Peligros</b>, <b>Adversarios</b>, <b>Defectos</b>, <b>Personajes</b> e <b>Historia y otras</b>, con su nº de cartas; a su izquierda entran las <b>Colecciones</b>. Cada grupo tiene su <b>pestaña</b>, donde se crean y se ven todas sus cartas juntas; <b>▶</b> en un grupo muestra sus cartas en el lienzo.<br><br>Una <b>Colección</b> es un subgrupo del escenario: va a la izquierda de la Ficha de escenario y se le enganchan por la izquierda grupos nuevos (con «+ Añadir») y sus cartas serán de esa colección. Doble clic en ella: su pestaña con todas sus cartas. También puedes elegir la colección en el panel de cada carta.<br><br>
      <b>✎ o doble clic en una carta</b>: abre su editor grande. Lo que cambies ahí (capas y datos) <b>solo afecta a esa carta</b>.</div>
      <h3>Tus piezas</h3><div class="row"><button id="ilib">Subir piezas…</button></div><div id="glib" class="library"></div>`;
    renderLibrary($('#glib'), false);
    $('#ilib').onclick = () => pickFiles('image/*,.json,.tif,.tiff', true, importPieces);
    return;
  }
  const K = KINDS[n.kind];
  p.insertAdjacentHTML('beforeend', `<h3 style="color:${K.color}">${K.label}</h3><div class="hint">${K.hint}</div>`);
  const row = html => { p.insertAdjacentHTML('beforeend', html); return p.lastElementChild; };
  const input = (label, obj, key, type = 'text', after) => {
    const d = row(`<div class="field"><label>${label}</label><input type="${type}" style="width:100%"/></div>`);
    const i = d.querySelector('input'); i.value = obj[key] ?? '';
    i.oninput = () => { obj[key] = type === 'number' ? +i.value : i.value; invalidate(); };
    i.onchange = () => { commit(); renderMain(); after && after(); };
  };
  const imgSelect = (label, obj, key) => {
    const d = row(`<div class="field"><label>${label}</label><div class="row"><select>${assetOptions(obj[key] || '', true, folderFor(key))}</select>${obj[key] ? `<img class="thumb" src="${assetByName(obj[key]) || ''}"/>` : ''}</div></div>`);
    d.querySelector('select').onchange = e => { obj[key] = e.target.value; invalidate(); commit(); renderMain(); renderInspector(); };
  };
  if (isCard(n)) {
    const ctx = resolveCard(n);
    if (IFACE >= ctx.faces.length) IFACE = 0;
    const PS = sizeOf(ctx); const pvk = 310 / PS.w;
    const pv = row(`<div class="pv"><div class="pvbar">${ctx.faces.map((f, i) => `<button data-f="${i}" class="${i === IFACE ? 'on' : ''}">${esc(f.name)}</button>`).join('')}</div><div class="pvcard" style="height:${Math.round(PS.h * pvk)}px"><div class="card" style="width:${PS.w}px;height:${PS.h}px;transform:scale(${pvk})"></div></div></div>`);
    const draw = () => { const c = resolveCard(n); const el = pv.querySelector('.card'); el.innerHTML = cardHTML(c, IFACE); autofit(el); };
    draw();
    pv.querySelector('.pvbar').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { IFACE = +b.dataset.f; renderInspector(); } };
    const btns = row(`<div class="row"><button data-a="card" class="primary">✎ Editar esta carta</button><button data-a="dup" title="Crea otra carta igual (Ctrl+D)">⧉ Duplicar</button><button data-a="png">PNG</button></div>`);
    if (n.props.maq) row(`<div class="auto">Esta carta tiene <b>ajustes propios</b> de capas. <button data-a="reset">↺ Resetear a la plantilla</button></div>`).onclick = e => { if (e.target.dataset.a === 'reset' && confirm('¿Quitar todos los ajustes de capas de esta carta y dejarla como su plantilla? Sus textos y datos se mantienen.')) { delete n.props.maq; G.thumbCache.delete(n.id); invalidate(); commit(); renderMain(); renderInspector(); } };
    btns.onclick = async e => {
      const a = e.target.dataset.a;
      if (a === 'card') openCardEditor(n.id);
      if (a === 'dup') duplicateG(n.id);
      if (a === 'png') { const c = resolveCard(n); for (let f = 0; f < c.faces.length; f++) if (c.faces[f].nodes.length) download(await facePNG(c, f, 1), fileBase(n) + (f ? '-b' : '-a') + '.png'); }
    };
    plantillaPanel(n, row);
    if (GROUP_OF[n.kind]) { // cartas de pestaña: la colección se elige aquí
      const cols = P.nodes.filter(c => c.kind === 'coleccion'), cur = colOf(n);
      const d = row(`<div class="field"><label>Colección</label><select style="width:100%"><option value="">(ninguna)</option>${cols.map(c => `<option value="${c.id}" ${cur === c ? 'selected' : ''}>${esc(c.props.nombre)}</option>`).join('')}</select></div>`);
      d.querySelector('select').onchange = e => { setCardColeccion(n, e.target.value); invalidate(); G.thumbCache.clear(); BD.cache.clear(); commit(); renderMain(); renderInspector(); };
    }
    if (esApoyo(n)) row(`<div class="row">${pasarBtn(n.kind === 'objeto')}</div>`).onclick = e => { if (e.target.closest('[data-apoyos]')) pasarApoyos([n.id], n.kind === 'objeto'); };
    if (n.kind === 'referencia') refPanel(n, row, input, imgSelect, p);
    fieldsEditor(p, n, draw);
  } else if (isGroup(n)) {
    groupPanel(n, row);
  } else if (n.kind === 'coleccion') {
    input('Nombre de la colección', n.props, 'nombre'); imgSelect('Icono de la colección (SVG negro)', n.props, 'icono');
    row(`<div class="hint">Engancha a su izquierda nodos de grupo (Amenaza y Objetivo, Lugares, Peligros…; se añaden con «+ Añadir»): sus cartas son de esta colección y reciben {coleccion} e {icono_set}. También puedes elegir la colección en el panel de cada carta. Su posición (1/4…) se calcula contando copias.</div>`);
    bloquePanel(n, row);
    const b = row(`<div class="row"><button data-a="tab">◈ Abrir su pestaña</button><button data-a="dup" title="Copia la colección con todos sus nodos de grupo y sus cartas">⧉ Duplicar colección</button></div><div class="row"><button data-a="hoja" title="Hoja con solo las cartas de esta colección (y su PDF de prueba)">▦ Hoja de la colección</button><button data-a="cmyk" class="primary" title="TIFF y PDF CMYK solo de esta colección">⇩ CMYK de la colección</button></div>`);
    b.onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a === 'tab') openColTab(n.id); if (a === 'dup') duplicarColeccion(n.id); if (a === 'hoja') openHoja(n.id); if (a === 'cmyk') exportCMYK(n.id); };
    ordenColeccionPanel(n, row);
  }
  const del = row(`<div class="row" style="margin-top:14px"><button class="danger">Borrar ${isCard(n) ? 'carta' : 'nodo'}</button></div>`);
  del.querySelector('button').onclick = () => {
    if (isGroup(n) && membersOf(n).length && !confirm(`¿Borrar el nodo «${KINDS[n.kind].label}»? Sus cartas siguen en su pestaña, pero dejan de contar en la Ficha de escenario hasta que lo vuelvas a añadir.`)) return;
    removeNode(n.id); G.sel = null; BD.sel = null; invalidate(); commit(); renderMain(); renderInspector();
  };
}
// Panel de la Ficha de escenario: datos del escenario y orden de todas sus cartas
function refPanel(n, row, input, imgSelect, p) {
  row(`<h3>Escenario</h3>`);
  imgSelect('Icono del escenario (SVG línea blanca)', n.props, 'icono');
  input('Copyright', n.props, 'copyright');
  input('Cifras (rellenar con ceros, 0 = no)', n.props, 'cifras', 'number');
  bloquesPanel(n, row);
}
// Panel de un nodo de grupo (Amenaza y Objetivo / Lugares)
function groupPanel(n, row) {
  const K = KINDS[n.kind], ms = membersOf(n), nb = numbering(), ref = (linksFrom(n.id).find(l => l.port === 'cartas') && gnode(linksFrom(n.id).find(l => l.port === 'cartas').to));
  if (K.tab && TAB !== K.tab) row(`<div class="row"><button class="primary" data-tabgo="${K.tab}">Abrir la pestaña «${TAB_LBL[K.tab]}»</button></div>`).onclick = e => { if (e.target.dataset.tabgo) setTab(e.target.dataset.tabgo); };
  if (!ref) row(`<div class="auto">⚠ Enlaza este nodo a la Ficha de escenario para que sus cartas se numeren y cuenten.</div>`);
  if (isLinkGroup(n)) {
    const ls = linksTo(n.id, 'cartas');
    const box = row(`<div><h3>${cuentaCartas(ls.map(l => gnode(l.from)).filter(Boolean))}</h3><div class="hint">Orden de numeración dentro del grupo. Añade cartas con la cinta (se enganchan solas) o arrastrando desde el enchufe de una carta hasta «Cartas».</div>
      <ol class="order">${ls.map((l, i) => { const c = gnode(l.from), x = nb[c.id] || {}; return `<li><span><i class="dot" style="background:${KINDS[c.kind].color}"></i>${esc(cardTitle(c))}</span><small>nº ${esc(x.rango || x.numero || '—')}${copiasDe(c) > 1 ? ' · ×' + copiasDe(c) : ''}</small><button data-up="${i}">▲</button><button data-dn="${i}">▼</button></li>`; }).join('')}</ol></div>`);
    box.onclick = e => {
      const up = e.target.dataset.up, dn = e.target.dataset.dn; if (up == null && dn == null) return;
      const i = +(up ?? dn), j = up != null ? i - 1 : i + 1; if (j < 0 || j >= ls.length) return;
      [ls[i], ls[j]] = [ls[j], ls[i]]; ls.forEach((l, k) => l.order = k); invalidate(); commit(); renderMain(); renderInspector();
    };
    return;
  }
  bloquePanel(n, row);
  const lug = n.kind !== 'avance';
  const box = row(`<div><h3>${cuentaCartas(ms)}</h3>${lug ? '<div class="hint">Orden de numeración (▲▼).</div>' : '<div class="hint">El orden sale de las flechas de la pestaña: primero las Amenazas y después los Objetivos.</div>'}
    <ol class="order">${ms.map((c, i) => { const x = nb[c.id] || {}; return `<li><span><i class="dot" style="background:${KINDS[c.kind].color}"></i>${esc(cardTitle(c))}</span><small>nº ${esc(x.rango || x.numero || '—')}${copiasDe(c) > 1 ? ' · ×' + copiasDe(c) : ''}</small>${lug ? `<button data-up="${i}">▲</button><button data-dn="${i}">▼</button>` : ''}</li>`; }).join('')}</ol></div>`);
  if (lug) box.onclick = e => {
    const up = e.target.dataset.up, dn = e.target.dataset.dn; if (up == null && dn == null) return;
    const ids = ms.map(c => c.id), i = +(up ?? dn), j = up != null ? i - 1 : i + 1; if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]]; ordenarGrupo(n, ids); invalidate(); commit(); renderMain(); renderInspector();
  };
}

// ---------- exportaciones ----------
const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '_').slice(0, 40);
function fileBase(n, ci = 0) { const r = resolveCard(n, ci); return [r.data.numero ? String(r.data.numero) : '', slug(r.data.titulo || nodeTitle(n))].filter(Boolean).join('-') || n.id; }
const allCards = () => {
  const ordered = [];
  referencias().forEach(r => planNumeros(r).tramos.filter(t => t.k).sort((a, b) => a.ini - b.ini).flatMap(t => t.cards).forEach(c => { if (c && !ordered.includes(c)) ordered.push(c); }));
  P.nodes.filter(n => isCard(n) && !ordered.includes(n)).forEach(c => ordered.push(c));
  return ordered.filter(isCard);
};
async function printAll() {
  await temaPrepara(allCards());
  const pa = $('#printarea'); pa.innerHTML = '';
  copyList(allCards()).forEach(([c, ci]) => { const r = resolveCard(c, ci); r.faces.forEach((fc, f) => { if (!fc.nodes.length) return; const d = document.createElement('div'); d.className = 'pc'; const S = sizeOf(r); d.style.cssText = `width:${S.w / 300 * 25.4}mm;height:${S.h / 300 * 25.4}mm`; d.innerHTML = `<div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${(96 / 300).toFixed(5)})">${cardHTML(r, f)}</div>`; pa.appendChild(d); }); });
  const c0 = allCards()[0], S0 = sizeOf(c0 && resolveCard(c0)); $('#pagesize').textContent = `@page { size: ${S0.w / 300 * 25.4}mm ${S0.h / 300 * 25.4}mm; margin: 0 }`;
  pa.style.cssText = 'display:block;position:fixed;left:-99999px'; pa.querySelectorAll('.card').forEach(autofit); pa.querySelectorAll('[data-over]').forEach(e => delete e.dataset.over); pa.style.cssText = '';
  window.print();
}

// Paquete de impresión: la configuración de cada cara en capas + máscaras de los textos.
// El script local exportar_cmyk.py lo lee, sustituye cada Imagen por su TIFF CMYK y genera TIFF/PDF CMYK.
const hexRGB = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const v = parseInt(m[1], 16); return [v >> 16 & 255, v >> 8 & 255, v & 255]; };
function layerMode(n, data) {
  if (n.type === 'image') return 'image';
  if (n.type === 'icon' && n.tint && !n.cmyk) return 'maskhex:' + n.tint;
  if (n.type === 'icon' && !n.glyph && !n.tint) return 'icons';
  const cm = String(n.cmyk || '').trim();
  if (cm) return 'mask:' + cm.split(/[ ,;]+/).map(Number).join(',');
  if (n.type === 'text') {
    const t = fillText(n.text, data);
    if (n.shadow || n.stroke && +n.strokeWidth || /\[c=|\[img:/i.test(t) || /\[(\w+)\]/.test(t) && [...t.matchAll(/\[([\w:-]+)\]/g)].some(m => !GLYPHS[m[1].toLowerCase()] && !SIMBOLOS_TY[m[1].toLowerCase()] && assetByName(m[1]))) return 'rgb';
    return 'maskhex:' + (n.color || '#000000');
  }
  if (n.type === 'icon') return 'maskhex:' + (n.color || '#000000');
  return 'rgb';
}
// op.escala y op.una (una sola copia de cada carta): para el control antes de imprenta
async function printPackage(sel, op = {}) {
  const scale = op.escala || 1, dpi = 300 * scale;
  const files = [], previews = new Set(), warnings = [];
  const manifest = { app: 'makecard', version: 2, dpi, base: { w: DEF_SIZE.w, h: DEF_SIZE.h, dpi: 300 }, cards: [] };
  await temaPrepara(sel || allCards());
  const cards = sel || allCards(), lista = op.una ? cards.map(c => [c, 0]) : copyList(cards); let li = 0, done = 0;
  for (const [c, ci] of lista) {
    const r = resolveCard(c, ci), base = fileBase(c, ci);
    const entry = { id: c.id, file: base, titulo: r.data.titulo || '', copia: ci + 1, copias: 1, size: sizeOf(r), faces: [] };
    for (let f = 0; f < r.faces.length; f++) {
      const nodes = r.faces[f].nodes.filter(n => n.visible); const fd = faceDataOf(r, f);
      if (!nodes.length) continue;
      const layers = []; let run = null;
      const flush = async () => {
        if (!run) return;
        const name = `capas/${base}-${f ? 'b' : 'a'}-${String(++li).padStart(4, '0')}.png`;
        files.push({ name, data: await facePNG(r, f, scale, run.nodes) });
        const L_ = { type: run.mode.startsWith('rgb') ? 'rgb' : 'mask', file: name, nodes: run.nodes.map(n => n.name) };
        if (run.mode.startsWith('mask:')) L_.cmyk = run.mode.slice(5).split(',').map(Number);
        if (run.mode.startsWith('maskhex:')) L_.hex = run.mode.slice(8);
        layers.push(L_); run = null;
      };
      for (const n of nodes) {
        const mode = layerMode(n, fd);
        if (mode === 'image' || mode === 'icons') {
          await flush();
          const name = fill(n.src, fd);
          if (!name || !assetByName(name)) { if (mode === 'image' && !(n.hideMissing && !name)) warnings.push(`${base}: la capa «${n.name}» no tiene imagen`); continue; }
          const count = mode === 'icons' ? Math.max(0, Math.min(20, parseInt(fill(n.repeat, fd)) || 0)) : 1;
          if (!count) continue;
          previews.add(name);
          const cj = mode === 'icons' && count === 1 && cajaTinta(n, assetByName(name)) || { x: 0, y: 0, w: n.w, h: n.h }; // el mismo sitio que en pantalla
          layers.push({ type: mode === 'image' ? 'image' : 'icons', name, x: n.x + cj.x, y: n.y + cj.y, w: cj.w, h: cj.h, rot: n.rot || 0, opacity: n.opacity ?? 1,
            fit: n.fit || 'cover', posX: n.posX ?? 50, posY: n.posY ?? 50, scale: n.scale ?? 1, count, gap: n.gap ?? 0, stepX: numField(n.stepX, fd), stepY: numField(n.stepY, fd), nodes: [n.name] });
        } else {
          if (run && run.mode !== mode) await flush();
          if (!run) run = { mode, nodes: [] };
          run.nodes.push(n);
        }
      }
      await flush();
      entry.faces.push({ face: f ? 'b' : 'a', name: r.faces[f].name, layers });
    }
    manifest.cards.push(entry);
    status(`Preparando ${op.una ? 'el control' : 'paquete'}… ${++done}/${lista.length}`); op.avance?.(done, lista.length);
  }
  // vistas previas (solo se usan si falta el TIFF)
  for (const name of previews) {
    const src = assetByName(name); let blob = await (await pide(src)).blob();
    if (/svg/.test(blob.type)) blob = await rasterize(src, 2000); // el script no lee SVG: se rasteriza aquí
    else if (/webp/.test(blob.type)) blob = await rasterize(src); // piezas del tema, a su tamaño
    const ext = /jpe?g/.test(blob.type) ? 'jpg' : 'png';
    files.push({ name: `previas/${name}.${ext}`, data: blob });
  }
  manifest.images = [...previews];
  manifest.vectores = [...previews].filter(esVector); // los SVG no tienen resolución
  manifest.warnings = warnings;
  files.unshift({ name: 'manifest.json', data: JSON.stringify(manifest, null, 1) });
  files.push({ name: 'proyecto.makecard.json', data: JSON.stringify(P) });
  files.push({ name: 'LEEME.txt', data: `Paquete de impresión (${cards.length} cartas, ${dpi} ppp).\r\nPara generar los TIFF/PDF CMYK:\r\n  python exportar_cmyk.py paquete-impresion.zip --tiff "CARPETA_DE_TUS_TIFF" --salida "CARPETA_SALIDA" --pdf\r\nCada Imagen se busca en la carpeta de TIFF por su nombre: ${[...previews].join(', ')}\r\n` });
  status(`Paquete listo: ${cards.length} cartas${warnings.length ? ' · ' + warnings.length + ' avisos' : ''}`);
  return makeZip(files);
}
// Exportar CMYK: todo el escenario o solo una colección
function exportCMYK(alc) {
  const fija = typeof alc === 'string', bi = hayIngles();
  if (!bi && fija) return exportCMYKde(alc);
  if (!bi && !P.nodes.some(n => n.kind === 'coleccion')) return exportCMYKde('');
  const m = modal('Exportar en CMYK', `<p>¿Qué quieres exportar?</p><div class="row">${fija ? '' : alcanceSelect('')}${bi ? `<select data-idi title="Idioma de los textos"><option value="es">En español</option><option value="en" ${IDIOMA === 'en' ? 'selected' : ''}>En inglés</option><option value="es,en">En los dos (dos carpetas)</option></select>` : ''}<button class="primary" data-go>⇩ Exportar</button></div>${bi ? `<p class="suave" data-faltan></p>` : ''}`);
  if (bi) { const n = traducciones().filter(t => t.est !== 'ok').length; if (n) m.querySelector('[data-faltan]').textContent = `Hay ${n} texto(s) sin traducir o con el español cambiado: los que faltan saldrían en español. Míralos en ⚠ Revisar → Inglés.`; }
  m.querySelector('[data-go]').onclick = () => { const v = fija ? alc : m.querySelector('[data-alc]').value, i = m.querySelector('[data-idi]')?.value; m.style.display = 'none'; exportCMYKde(v, i ? i.split(',') : undefined); };
}
async function exportCMYKde(alc, idiomas = [IDIOMA]) {
  const sel = alcanceCards(alc); if (!sel.length) return modal('Nada que exportar', '<p>No hay cartas en esa selección.</p>');
  const col = alc && alc !== 'esc' && gnode(alc), antes = IDIOMA, hechos = [];
  try {
    for (const i of idiomas) {
      IDIOMA = i; invalidate();
      const zip = await printPackage(alc ? sel : null), ing = i === 'en' ? 'EN' : '';
      if (WEB) { download(zip, `paquete-impresion${ing ? '-EN' : ''}.zip`); continue; }
      status(`Exportando en CMYK${idiomas.length > 1 ? ' · ' + IDIOMAS[i].toLowerCase() : ''}…`);
      const nombre = [col ? col.props.nombre || 'coleccion' : alc === 'esc' || ing ? 'escenario' : '', ing].filter(Boolean).join('-');
      hechos.push({ i, ...await (await pide('api/exportar?pdf=1' + (nombre ? '&nombre=' + encodeURIComponent(nombre) : '') + '&tinta=' + ajustesControl().tinta, { method: 'POST', body: zip })).json() });
    }
    if (WEB) return modal('Paquete para CMYK descargado', `<p>Un navegador no puede crear TIFF en CMYK. Se ha descargado un paquete con todas las cartas; para convertirlo:</p><ol><li><a href="https://github.com/eloiaa-hub/MakeCard/archive/refs/heads/main.zip">Descarga MakeCard</a> y descomprímelo.</li><li>Ejecuta <b>Instalar-librerias</b> (solo la primera vez).</li><li>Pon el paquete en esa carpeta y ejecuta:<pre>python exportar_cmyk.py paquete-impresion.zip --salida salida --pdf</pre></li></ol><p class="suave">También puedes trabajar directamente con la versión descargada: ahí el botón CMYK lo hace todo.</p>`);
    const bien = hechos.every(r => r.ok); status(bien ? 'Exportación CMYK terminada' : 'Error al exportar');
    modal(bien ? 'Exportación CMYK terminada' : 'Error al exportar', hechos.map(r => `${r.ok ? `<p>${idiomas.length > 1 ? IDIOMAS[r.i] + ': archivos' : 'Archivos'} en:<br><b>${esc(r.carpeta)}</b></p>` : `<p>${esc(r.error)}</p>`}<pre>${esc(r.log || '')}</pre>`).join('') + (bien ? `<p class="suave">Las fuentes son las mismas que ves en pantalla.</p>` : ''));
  } catch (e) { status('Error al exportar'); modal('Error al exportar', esc(e.message)); }
  finally { IDIOMA = antes; invalidate(); }
}
function modal(title, html) {
  const m = $('#modal'); m.innerHTML = `<div class="mbox"><h3>${esc(title)}</h3><div class="mbody">${html}</div><div class="row" style="justify-content:flex-end"><button class="primary" data-close>Cerrar</button></div></div>`;
  m.style.display = 'flex'; m.onclick = e => { if (e.target === m || e.target.dataset.close != null) m.style.display = 'none'; };
  return m;
}

// ---------- recursos de las carpetas (servidor local) ----------
async function loadResources() {
  let R;
  const avisa = html => { $('#banner').innerHTML = html; $('#banner').style.display = 'block'; };
  try { R = await conecta(); SERVER = !!R.ok; } catch (e) { SERVER = false; }
  if (!SERVER) return avisa(`⚠ No se han podido cargar las piezas del programa. Si lo has descargado, ábrelo con <b>Iniciar</b>, no con doble clic en el archivo HTML. <a href="${enPagina('manual.html')}" target="_blank">Manual</a>`);
  if (!R.librerias) avisa('⚠ Faltan librerías de Python: no se pueden leer los TIFF ni exportar en CMYK. Instálalas con <b>Instalar-librerias</b>.');
  const toURL = async url => url.startsWith('data:image/svg') ? url : direccionDe(await (await pide(url)).blob());
  await cargarFuentes(R);
  // piezas (vistas previas)
  // si una pieza está repetida (suelta y en una subcarpeta), gana la de la subcarpeta
  const enSub = new Set(R.piezas.filter(p => p.carpeta).map(p => p.nombre));
  const list = R.piezas.filter(p => p.carpeta || !enSub.has(p.nombre)); let i = 0; const antes = Object.values(ASSETS); ASSETS = {}; ASSET_INFO = {}; TINTAS.clear();
  const work = async () => {
    while (i < list.length) {
      const p = list[i++];
      status(`Cargando piezas… ${i}/${list.length}`);
      try {
        const u = await toURL(p.previa);
        const im = new Image(); await new Promise(ok => { im.onload = ok; im.onerror = ok; im.src = u; });
        ASSETS[p.nombre] = u; ASSET_INFO[p.nombre] = { w: im.naturalWidth, h: im.naturalHeight, archivo: p.archivo, carpeta: p.carpeta || '', propia: !!p.propia };
        if (/^data:image\/svg/.test(u)) medirTinta(u, im);
      } catch (e) { console.warn('pieza', p, e); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  G.thumbCache.clear(); BD.cache.clear(); INCRUSTADAS.clear();
  setTimeout(() => antes.forEach(u => URL.revokeObjectURL(u)), 5000); // las anteriores se sueltan cuando ya se ha redibujado
  await tyCargarSimbolos();
  if (!MAQ || !Object.keys(P.tipos || {}).length) await cargarPlantillas(); // MakeCard ya abierto no las relee: podría haber cambios sin guardar
  await document.fonts.ready;
  status(`${Object.keys(ASSETS).length} piezas y ${R.fuentes.length} fuentes cargadas`);
}
async function saveProject(encima) {
  $('#avisoGuardado')?.remove(); if (!SERVER) return bajarProyecto();
  const name = (P.nombre && P.nombre.trim()) || prompt(`Nombre del proyecto (se guarda en ${guardadoEn('proyectos')}):`, 'mi-escenario');
  if (!name) return;
  P.nombre = name; if (WEB) navigator.storage?.persist?.(); // que el navegador no borre lo guardado cuando le falte sitio
  const b = deArchivo(), id = P.abierto; let r;
  try { r = await (await pide('api/proyecto?' + new URLSearchParams({ nombre: name, de: b?.archivo || '', fecha: b?.fecha || 0, ...(encima === true ? { encima: 1 } : {}) }), { method: 'POST', body: JSON.stringify(paraArchivo(P)) })).json(); }
  catch (e) { r = { ok: false, error: 'No hay conexión con el programa (¿has cerrado la ventana de Iniciar?)' }; }
  refresh();
  if (r.conflicto) return avisaArchivo(r, true);
  if (!r.ok) return noGuardado('El proyecto', r.error);
  if (P.abierto === id) ponArchivo(r.nombre, r.fecha);
  status('Guardado en ' + r.archivo); avisoGuardado('Proyecto guardado', r.archivo);
}
// Ventana corta que confirma que se ha guardado: se cierra sola, con Aceptar o con un clic. Si falla, se queda hasta que la cierras
function avisoGuardado(titulo, archivo) {
  $('#avisoGuardado')?.remove();
  const d = document.createElement('div'); d.id = 'avisoGuardado'; d.setAttribute('role', 'status');
  d.innerHTML = `<i>✔</i><div><b>${esc(titulo)}</b><small translate="no">${esc(archivo || '')} · ${new Date().toLocaleTimeString(INTERFAZ, { hour: '2-digit', minute: '2-digit' })}</small></div><button class="primary">Aceptar</button>`;
  d.onclick = () => d.remove(); document.body.append(d); setTimeout(() => d.remove(), 5000);
}
function noGuardado(que, error) {
  $('#avisoGuardado')?.remove(); status('⚠ No se ha guardado');
  modal('⚠ No se ha guardado', `<p>${esc(que)} <b>no se ha guardado</b>. No cierres el programa: tus cambios siguen aquí.</p><p>${esc(error || 'Error desconocido')}</p>`);
}
// Archivo para llevar a otro ordenador: con las piezas propias que usa dentro
async function bajarProyecto() {
  const s = JSON.stringify(paraArchivo(P)), o = JSON.parse(s);
  for (const k of piezasPropiasDe(s)) o.library[k] ||= { src: await datosDe(ASSETS[k]), w: ASSET_INFO[k].w, h: ASSET_INFO[k].h };
  download(new Blob([JSON.stringify(o)], { type: 'application/json' }), (slug(P.nombre) || 'proyecto') + '.makecard.json');
  copiaHecha(); status('Proyecto descargado');
}
const piezasPropiasDe = json => Object.keys(ASSETS).filter(k => ASSET_INFO[k]?.propia && json.includes(JSON.stringify(k)));
// Un proyecto de EscCard: todos sus nodos son de un tipo conocido
const esProyecto = o => !!o && Array.isArray(o.nodes) && Array.isArray(o.links) && o.nodes.every(n => KINDS[n.kind] || n.kind === propioLimpio(o.tipos?.[n.kind]?.props?.propio)?.id);
function loadProjectObj(o, de) { // de = { archivo, fecha } si sale de los proyectos guardados
  if (!esProyecto(o)) return alert('Este archivo no es un proyecto de EscCard.');
  leaveCardEdit(); L.lastCard = null; P = o; P.abierto = idAbierto(); if (de) { ABIERTOS[P.abierto] = de; guardaAbiertos(); } P.library = P.library || {}; P.view = P.view || { x: 40, y: 40, z: 0.8 }; registraPropios(); ensureTipos(); board('mapa'); board('avance'); ensureGroups(true); G.sel = null; G.thumbCache.clear(); invalidate(); commit(); setMode('graph'); lastBackup = snapshot(); AVISO_OCULTO = ''; revisarPlantillas(); miraLibreria();
}
const miraLibreria = () => medirLibreria().then(() => { G.thumbCache.clear(); BD.cache.clear(); refresh(); });
async function openProject() {
  const fromFile = () => pickFiles('.json', false, async ([f]) => { let o; try { o = JSON.parse(await f.text()); } catch (e) {} loadProjectObj(o); });
  if (!SERVER) return fromFile();
  const r = await (await pide('api/proyectos')).json();
  const m = modal('Abrir proyecto', `${r.proyectos.length ? `<ul class="plist">${r.proyectos.map(p => `<li data-p="${esc(p)}">${esc(p)}</li>`).join('')}</ul>` : `<p>No hay proyectos en ${guardadoEn('proyectos')}.</p>`}<div class="row"><button data-file>Abrir desde otro archivo…</button><button data-copias>Copias de seguridad…</button></div>`);
  m.querySelector('.mbody').onclick = async e => {
    if (e.target.dataset.file != null) { m.style.display = 'none'; return fromFile(); }
    if (e.target.dataset.copias != null) return openCopias();
    const p = e.target.closest('[data-p]')?.dataset.p; if (!p) return;
    m.style.display = 'none'; await abreProyecto(p);
  };
}

async function rasterize(src, max) {
  const im = new Image(); await new Promise((ok, ko) => { im.onload = ok; im.onerror = ko; im.src = src; });
  let w0 = im.naturalWidth, h0 = im.naturalHeight;
  try { const txt = await (await pide(src)).text(); const vb = /viewBox="\s*[\d.\-]+[ ,]+[\d.\-]+[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(txt); if (vb) { w0 = +vb[1]; h0 = +vb[2]; } } catch (e) {}
  w0 = w0 || 300; h0 = h0 || 300; const k = max ? max / Math.max(w0, h0) : 1;
  const cv = document.createElement('canvas'); cv.width = Math.round(w0 * k); cv.height = Math.round(h0 * k);
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  return new Promise(r => cv.toBlob(r, 'image/png'));
}

// ---------- arranque ----------
function bindMain() {
  bindCinta();
  $('#btnTheme').onclick = () => { const r = document.documentElement, t = r.dataset.theme === 'dark' ? 'light' : 'dark'; r.dataset.theme = t; try { localStorage.setItem('makecard.tema', t); } catch (e) {} };
  $('#pname').onchange = e => { P.nombre = e.target.value.trim(); commit(); };
  $('#gadd').onclick = e => { const r = $('#graph').getBoundingClientRect(); addMenu({ clientX: r.left + 60, clientY: r.top + 50 }); };
  $('#btnNewP').onclick = () => { if (!confirm('¿Empezar un proyecto vacío? (Guarda antes el actual si lo necesitas)')) return; leaveCardEdit(); newProject(P.library); L.lastCard = null; G.sel = null; G.thumbCache.clear(); commit(); setTab('nodos'); refresh(); };
  $('#btnExample').onclick = () => { if (!confirm('¿Cargar el proyecto de ejemplo? Se sustituye el actual.')) return; leaveCardEdit(); const lib = P.library; exampleProject(); P.library = lib; L.lastCard = null; G.sel = null; G.thumbCache.clear(); commit(); setTab('nodos'); refresh(); };
  $('#btnSave').onclick = () => saveProject();
  $('#btnLoad').onclick = openProject;
  $('#btnManual').onclick = () => window.open(enPagina('manual.html'), '_blank');
  $('#btnTipos').onclick = abrirTipografias;
  $('#btnFuentes').onclick = abrirFuentes;
  $('#btnReload').onclick = async () => { await loadResources(); refresh(); revisarPlantillas(); };
  $('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo;
  $('#btnPrint').onclick = printAll; $('#btnPack').onclick = () => exportarMenu();
  $('#btnHoja').onclick = openHoja; $('#btnImport').onclick = importMenu; $('#btnRevisar').onclick = () => revisar(); $('#btnResumen').onclick = () => abrirResumen(); bindBuscar();
  $('#btnLib').onclick = () => pickFiles('image/*,.json,.tif,.tiff', true, MAQ ? subirPiezas : importPieces);
  $('#btnBajar').onclick = bajarProyecto;
  $('#gnumera').onclick = () => { selectG(null); $('#inspector').scrollTop = 0; };
  $('#gthumbs').onchange = e => { G.thumbs = e.target.checked; renderGraph(); };
  bindTabs();
  $('#gfit').onclick = () => {
    if (!P.nodes.length) return; const xs = P.nodes.map(n => n.x), ys = P.nodes.map(n => n.y), r = $('#graph').getBoundingClientRect();
    const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs) + 280, y1 = Math.max(...P.nodes.map(n => n.y + (document.querySelector(`[data-id="${n.id}"]`)?.offsetHeight || 300)));
    const z = Math.max(0.15, Math.min(1.2, Math.min(r.width / (x1 - x0), (r.height - 70) / (y1 - y0)) * 0.95));
    P.view = { x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: 60 - y0 * z, z }; applyView(); drawLinks(); save();
  };
  window.addEventListener('keydown', e => {
    if (isTyping()) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (MODE === 'graph') { if (TAB !== 'registro' && TAB !== 'guia') (TAB === 'nodos' ? graphKey(e) : boardKey(e)); } else layoutKey(e);
  });
}
async function init() {
  bindMain(); bindTema(); bindGraph(); bindLayout(); bindRegistro(); bindGuia(); bindRobar(); bindIdioma(); bindMaq();
  await loadResources();
  if (MAQ) { abrirBiblioteca(); document.fonts.ready.then(() => refresh()); return; }
  let saved = null;
  try { saved = JSON.parse(await alm.lee(STORE)); } catch (e) {}
  if (esProyecto(saved)) P = saved; else newProject();
  registraPropios(); ensureTipos(); board('mapa'); board('avance'); ensureGroups(true);
  P.library = P.library || {};
  lastSnap = snapshot();
  setMode('graph');
  document.fonts.ready.then(() => { G.thumbCache.clear(); refresh(); });
  revisarPlantillas(); miraArchivo(); miraLibreria();
}
// Hasta que no está todo leído, los botones no responden
document.addEventListener('DOMContentLoaded', () => { document.body.classList.add('cargando'); init().finally(() => document.body.classList.remove('cargando')); });


// =====================================================================
// Hoja del escenario · Importar de Excel/CSV · Revisar · Copias de seguridad
// =====================================================================

// ---------- 1. Hoja con todas las cartas (y PDF de prueba) ----------
const HOJA = { cara: 'a', tam: 150, alcance: '' };
function openHoja(alc) {
  const box = $('#hoja'); if (typeof alc === 'string') HOJA.alcance = alc;
  box.style.display = 'flex';
  renderHoja();
}
function renderHoja() {
  const box = $('#hoja'), cards = alcanceCards(HOJA.alcance), nb = numbering();
  const faces = HOJA.cara === 'a' ? [0] : HOJA.cara === 'b' ? [1] : [0, 1];
  const total = referencias().reduce((s, r) => s + totalCartas(r), 0);
  box.innerHTML = `<div class="hbar"><b>Hoja del escenario</b>${alcanceSelect(HOJA.alcance)}<span class="suave">${cards.length} cartas distintas · ${HOJA.alcance ? cards.reduce((t, c) => t + copiasDe(c), 0) : total} con copias (cada copia con su posición)</span><span class="crece"></span>
    <button data-c="a" class="${HOJA.cara === 'a' ? 'on' : ''}">Anverso</button><button data-c="b" class="${HOJA.cara === 'b' ? 'on' : ''}">Reverso</button><button data-c="ab" class="${HOJA.cara === 'ab' ? 'on' : ''}">Las dos caras</button>
    <button data-t="-">−</button><button data-t="+">+</button>
    <button data-pdf class="primario" title="Abre la impresión: elige «Guardar como PDF». Las cartas salen a tamaño real, 9 por hoja A4">🖨 PDF de prueba</button><button data-x>✕ Cerrar</button></div>
    <div class="hgrid"></div>`;
  const grid = box.querySelector('.hgrid');
  copyList(cards).forEach(([c, ci]) => {
    const r = resolveCard(c, ci), S = sizeOf(r), x = nb[c.id] || {};
    faces.forEach(f => {
      if (f >= r.faces.length || !r.faces[f].nodes.length) return;
      const land = S.w > S.h, w = land ? HOJA.tam * 1.4 : HOJA.tam, k = w / S.w;
      const d = document.createElement('div'); d.className = 'hcard'; d.dataset.id = c.id;
      d.innerHTML = `<div class="hthumb" style="width:${w}px;height:${Math.round(S.h * k)}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${k});transform-origin:0 0">${cardHTML(r, f)}</div></div>
        <div class="hname"><span class="bord">nº ${esc(r.data.numero || '—')}${esc(faceDataOf(r, f).cara || '')}</span>${esc(cardTitle(c))}${r.data.posicion ? ` <small>${esc(r.data.posicion)}</small>` : ''}</div>`;
      grid.appendChild(d); autofit(d.querySelector('.card'));
    });
  });
  if (!grid.children.length) grid.innerHTML = '<p class="suave">Aún no hay cartas.</p>';
  box.querySelector('[data-alc]').onchange = e => { HOJA.alcance = e.target.value; renderHoja(); };
  box.querySelector('.hbar').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { HOJA.cara = b.dataset.c; renderHoja(); }
    if (b.dataset.t) { HOJA.tam = Math.max(80, Math.min(320, HOJA.tam + (b.dataset.t === '+' ? 30 : -30))); renderHoja(); }
    if (b.dataset.pdf != null) printHoja(faces);
    if (b.dataset.x != null) box.style.display = 'none';
  };
  grid.ondblclick = e => { const c = e.target.closest('.hcard'); if (c) { box.style.display = 'none'; openCardEditor(c.dataset.id); } };
}
// 9 cartas por A4 a tamaño real (63,5 × 88,9 mm aprox.); las horizontales se giran para caber en su hueco
async function printHoja(faces) {
  await temaPrepara(alcanceCards(HOJA.alcance));
  const pa = $('#printarea'); pa.innerHTML = ''; pa.className = 'hojaPrint';
  const nb = numbering(); let page = null, n = 0;
  copyList(alcanceCards(HOJA.alcance)).forEach(([c, ci]) => {
    const r = resolveCard(c, ci), S = sizeOf(r);
    faces.forEach(f => {
      if (f >= r.faces.length || !r.faces[f].nodes.length) return;
      if (n % 9 === 0) { page = document.createElement('div'); page.className = 'hpage'; pa.appendChild(page); }
      n++;
      const land = S.w > S.h, mmW = (land ? S.h : S.w) / 300 * 25.4, mmH = (land ? S.w : S.h) / 300 * 25.4;
      const cell = document.createElement('div'); cell.className = 'hcell';
      cell.innerHTML = `<div class="hcut" style="width:${mmW}mm;height:${mmH}mm"><div class="card" style="width:${S.w}px;height:${S.h}px;transform-origin:0 0;transform:${land ? `translateX(${mmW}mm) rotate(90deg) ` : ''}scale(${(96 / 300).toFixed(5)})">${cardHTML(r, f)}</div></div><div class="hlbl">nº ${esc(r.data.numero || '')}${esc(faceDataOf(r, f).cara || '')}${r.data.posicion ? ' · ' + esc(r.data.posicion) : ''} · ${esc(cardTitle(c))}</div>`;
      page.appendChild(cell);
    });
  });
  $('#pagesize').textContent = '@page { size: A4 portrait; margin: 8mm }';
  pa.style.cssText = 'display:block;position:fixed;left:-99999px'; pa.querySelectorAll('.card').forEach(autofit); pa.querySelectorAll('[data-over]').forEach(e => delete e.dataset.over); pa.style.cssText = '';
  window.print();
  if (!window.QT_VENTANA) setTimeout(() => { pa.className = ''; }, 1000); // en la ventana Qt la impresión es asíncrona: no se limpia
}

// ---------- 2. Importar cartas de una hoja de cálculo (Excel .xlsx o CSV) ----------
const IMPORT_TIPOS = Object.fromEntries(Object.entries(CARD_TYPES).map(([k, t]) => [normName(t.label), k])); // «Adversario único», «adversariounico»… → adversario_unico
for (const t of Object.values(CARD_TYPES)) if (INTERFAZ_EN[t.label]) IMPORT_TIPOS[normName(INTERFAZ_EN[t.label])] ||= IMPORT_TIPOS[normName(t.label)]; // también en inglés: «Hazard», «Unique foe»…
Object.assign(IMPORT_TIPOS, { unico: 'adversario_unico', defectopeligro: 'defecto', ficha: 'referencia' });
// La cabecera puede llevar el nombre del campo de un tipo propio («Alcance máximo», «Alcance máximo en») en vez de su clave
const campoPorNombre = (kind, cab, k) => { const en = /_en$/.test(k), n = normName(en ? cab.replace(/[\s_]+en$/i, '') : cab), c = propioDe(kind)?.campos.find(c => normName(c.nombre) === n); return c ? c.k + (en ? '_en' : '') : k; };
['Apoyos Historia', 'Apoyo de historia', 'Objeto de escenario', 'Scenario item'].forEach(t => { IMPORT_TIPOS[normName(t)] = 'apoyo_historia'; }); // los dos últimos, su nombre anterior
const IMPORT_COLS = { titulo: 'titulo', nombre: 'titulo', texto: 'texto', textodereglas: 'texto', reglas: 'texto', rasgos: 'rasgos', ambientacion: 'ambientacion', copias: 'copias', coleccion: '#coleccion', tipo: '#tipo' };
function parseCSV(txt) {
  txt = txt.replace(/^﻿/, '');
  const first = txt.split(/\r?\n/)[0], sep = [';', '\t', ','].map(s => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(v => String(v).trim() !== ''));
}
// Lector mínimo de .xlsx (primera hoja): zip + XML
async function parseXLSX(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1; for (let i = u8.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('No es un .xlsx válido');
  const cnt = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const files = {};
  for (let k = 0; k < cnt; k++) {
    const meth = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
    files[name] = { meth, csize, off }; p += 46 + nlen + elen + clen;
  }
  const read = async name => {
    const f = files[name]; if (!f) return null;
    const lo = f.off, start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(start, start + f.csize);
    if (f.meth === 0) return new TextDecoder().decode(data);
    const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(s).text();
  };
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  const ssx = await read('xl/sharedStrings.xml'), shared = ssx ? [...xml(ssx).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const sheetName = Object.keys(files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const doc = xml(await read(sheetName)), rows = [];
  const colIdx = ref => { const m = /^([A-Z]+)/.exec(ref || ''); let n = 0; for (const ch of m ? m[1] : 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  [...doc.getElementsByTagName('row')].forEach(r => {
    const out = [];
    [...r.getElementsByTagName('c')].forEach(c => {
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      out[colIdx(c.getAttribute('r'))] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v;
    });
    rows.push(Array.from(out, x => x ?? ''));
  });
  return rows.filter(r => r.some(v => String(v).trim() !== ''));
}
async function importCartas() {
  pickFiles('.xlsx,.csv,.txt,.tsv', false, async ([f]) => {
    let rows;
    try {
      if (/\.xlsx$/i.test(f.name)) rows = await parseXLSX(await f.arrayBuffer());
      else { const b = await f.arrayBuffer(); let t = new TextDecoder('utf-8').decode(b); if (t.includes('�')) t = new TextDecoder('windows-1252').decode(b); rows = parseCSV(t); }
    } catch (e) { return modal('No se pudo leer el archivo', `<p>${esc(e.message)}</p>`); }
    if (rows.length < 2) return modal('Archivo vacío', '<p>La primera fila debe tener los nombres de las columnas y debajo, una carta por fila.</p>');
    const head = rows[0].map(h => String(h).trim()), colDe = h => IMPORT_COLS[normName(h)] || normName(h) && h.trim().toLowerCase().replace(/\s+/g, '_').normalize('NFD').replace(/[̀-ͯ]/g, '');
    // «texto_en», «Texto en»…: la traducción al inglés de esa columna
    const keys = head.map(h => { const m = /^(.+?)[\s_]+en$/i.exec(h), b = m && colDe(m[1]); return b && traducible(b) ? b + '_en' : colDe(h); });
    if (!keys.includes('#tipo')) return modal('Falta la columna «tipo»', '<p>Pon una columna <b translate="no">tipo</b> con: Peligro, Adversario, Adversario único, Amenaza, Objetivo, Lugar, Personaje, Objeto, Acción, Talento, Defecto o Historia. También valen los nombres de tus tipos propios.</p>');
    let creadas = 0, cambiadas = 0; const errores = [];
    rows.slice(1).forEach((r, i) => {
      const get = k => String(r[keys.indexOf(k)] ?? '').trim();
      const kind = tipoImportado(get('#tipo'));
      if (!kind) { errores.push(`Fila ${i + 2}: tipo «${esc(get('#tipo'))}» desconocido`); return; }
      const data = {}, en = {};
      keys.forEach((k, j) => { if (!k || k.startsWith('#')) return; k = campoPorNombre(kind, head[j], k); const v = String(r[j] ?? '').replace(/\r\n/g, '\n').trim(); if (v !== '') { if (/_en$/.test(k)) en[k.slice(0, -3)] = v; else data[k] = v; } });
      if (!data.titulo) { errores.push(`Fila ${i + 2}: sin título`); return; }
      // misma carta = mismo tipo y título (y, si hay columna «coleccion», la misma colección: así un Excel exportado vuelve a su sitio)
      const conTitulo = k => P.nodes.filter(n => n.kind === k && (n.props.data.titulo || '').trim().toLowerCase() === data.titulo.toLowerCase());
      let mismas = conTitulo(kind); if (!mismas.length && kind === 'apoyo_historia') mismas = conTitulo('objeto'); // el mismo Objeto, que pasa a ser Apoyo Historia
      let c = keys.includes('#coleccion') ? mismas.find(n => normName(colOf(n)?.props.nombre || '') === normName(get('#coleccion'))) || mismas[0] : mismas[0];
      if (!c && kind === 'referencia') { errores.push(`Fila ${i + 2}: no hay ninguna Ficha de escenario que se llame «${esc(data.titulo)}»`); return; }
      if (c) { Object.assign(c.props.data, data); cambiadas++; } else { if (kind === 'apoyo_historia') ['subtitulo', 'salud', 'animo'].forEach(k => { data[k] ??= ''; }); c = addCardNode(kind, 0, 0, data); creadas++; } // celda vacía = no tiene
      if (kind === 'apoyo_historia') ponApoyo(c, true);
      Object.entries(en).forEach(([k, v]) => ponEN(c, k, v));
      const colName = get('#coleccion');
      if (colName) {
        let col = P.nodes.find(n => n.kind === 'coleccion' && normName(n.props.nombre) === normName(colName));
        if (!col) { const r0 = referencias()[0]; col = newGNode('coleccion', r0 ? r0.x : 40, (r0 ? r0.y : 0) + 420 + P.nodes.filter(n => n.kind === 'coleccion').length * 90, { nombre: colName }); P.nodes.push(col); }
        if (!linksFrom(col.id).some(l => l.port === 'colecciones') && referencias()[0]) addLink(col.id, referencias()[0].id, 'colecciones');
        setCardColeccion(c, col.id);
      }
    });
    ensureSimbolos(); invalidate(); G.thumbCache.clear(); BD.cache.clear(); commit(); renderMain(); renderInspector();
    modal('Importación terminada', `<p><b>${creadas}</b> cartas nuevas y <b>${cambiadas}</b> actualizadas (misma carta = mismo tipo y título).</p>${errores.length ? `<p>⚠ No importadas:</p><ul>${errores.map(e => `<li>${e}</li>`).join('')}</ul>` : ''}<p class="suave">Las cartas están en sus pestañas (Peligros, Adversarios, Defectos, Personajes…).</p>`);
  });
}
function plantillaCSV() {
  const rows = [['tipo', 'titulo', 'rasgos', 'texto', 'ambientacion', 'coleccion', 'copias', 'combate', 'vida', 'evitar', 'herida', 'miedo', 'victoria'],
    ['Peligro', 'Escalón roto', 'Accidente.', 'Haz una prueba de [destreza] (3). Si fallas, recibe 2 de daño.', '', 'Costa brava', '2', '', '', '', '', '', ''],
    ['Adversario', 'Gaviota furiosa', 'Animal.', 'Cazador.', '', 'Costa brava', '1', '2', '2', '3', '1', '1', ''],
    ['Defecto', 'Miedo a las alturas', 'Fobia.', 'Tienes –1 [destreza] en los lugares *Torre*.', '', '', '1', '', '', '', '', '', '']];
  const csv = '﻿' + rows.map(r => r.map(v => /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(';')).join('\r\n');
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'plantilla-cartas.csv');
}
function importMenu() {
  const m = modal('Importar cartas de una hoja de cálculo', `<p>Una carta por fila. La primera fila lleva los nombres de las columnas:</p>
    <ul><li><b translate="no">tipo</b>: Peligro, Adversario, Adversario único, Amenaza, Objetivo, Lugar, Personaje, Objeto, Acción, Talento, Defecto o Historia (obligatorio)</li><li><b translate="no">titulo</b> (obligatorio), <b translate="no">texto</b>, <b translate="no">rasgos</b>, <b translate="no">ambientacion</b>, <b translate="no">coleccion</b> (se crea si no existe), <b translate="no">copias</b></li>
    <li>Cualquier otro dato con el nombre de su campo: <code>combate</code>, <code>vida</code>, <code>evitar</code>, <code>herida</code>, <code>miedo</code>, <code>victoria</code>, <code>pistas</code>, <code>esfuerzo</code>, <code>limite</code>…</li></ul>
    <p>Si ya existe una carta del mismo tipo y título, se actualizan sus datos en vez de duplicarla. Vale <b>.xlsx</b> (primera hoja) o <b>.csv</b>.</p>
    <div class="row"><button class="primary" data-i>Elegir archivo…</button><button data-p>Descargar plantilla</button></div>
    <p style="margin-top:14px"><b>Exportar:</b> guarda los textos de todas las cartas en un Excel con estas mismas columnas. Puedes corregirlo y volver a importarlo: cada fila vuelve a su carta (tipo + título + colección).</p>
    <div class="row"><button data-x>⇩ Exportar textos a Excel</button></div>`);
  m.querySelector('.mbody').onclick = e => { if (e.target.dataset.i != null) { m.style.display = 'none'; importCartas(); } if (e.target.dataset.p != null) plantillaCSV(); if (e.target.dataset.x != null) exportExcel(); };
}

// ---------- 3. Revisar el escenario ----------
const MAZO_ESC = ['peligro', 'adversario', 'adversario_unico'];
function revisarCartas() {
  const cards = allCards(), nb = numbering(), avisos = [];
  const tmp = document.createElement('div'); tmp.style.cssText = 'position:fixed;left:-99999px;top:0'; document.body.appendChild(tmp);
  const nums = {};
  cards.forEach(c => {
    const r = resolveCard(c), list = [];
    r.faces.forEach((fc, f) => {
      if (!fc.nodes.length) return;
      const fd = faceDataOf(r, f), S = sizeOf(r), fn = r.faces.length > 1 ? ` (${fc.name.toLowerCase()})` : '';
      tmp.innerHTML = `<div class="card" style="width:${S.w}px;height:${S.h}px">${cardHTML(r, f)}</div>`;
      autofit(tmp.firstChild);
      tmp.querySelectorAll('[data-over]').forEach(el => { const n = fc.nodes.find(x => x.id === el.closest('.node')?.dataset.id); list.push(['grave', `El texto «${esc(n ? n.name : '?')}» no cabe${fn}`]); });
      fc.nodes.filter(n => n.visible && (n.type === 'image' || n.type === 'icon') && n.src).forEach(n => {
        const name = fill(n.src, fd), m = /^\{(\w+)\}$/.exec(n.src);
        if (!name) { if (m && /^(ilustracion|marco|trasera)/.test(m[1])) list.push(['aviso', `Sin ${(FIELD_LBL[m[1]] || m[1]).replace(/ \(reverso\)$/, '').toLowerCase()}${fn}`]); }
        else if (!assetByName(name)) list.push(['grave', `Falta la pieza «${esc(name)}» (capa ${esc(n.name)})${fn}`]);
      });
      const cara = fd.cara || '', num = (fd.numero || '') + cara;
      if (fd.numero && f === 0) (nums[num] = nums[num] || []).push(c);
    });
    if (MAZO_ESC.includes(c.kind) && !colOf(c)) list.push(['info', 'Sin colección']);
    if (c.kind !== 'referencia' && !refOf(c)) list.push(['grave', 'No cuenta en ninguna Ficha de escenario (su grupo no está enlazado)']);
    if (new RegExp(`^${CARD_TYPES[c.kind].label.replace(/[()]/g, '\\$&')} \\d+$`).test(enIdioma('es', () => cardTitle(c)))) list.push(['info', 'Título provisional']);
    if (list.length) avisos.push({ c, list });
  });
  tmp.remove();
  Object.entries(nums).filter(([, cs]) => cs.length > 1).forEach(([num, cs]) => cs.forEach(c => { let a = avisos.find(x => x.c === c); if (!a) avisos.push(a = { c, list: [] }); a.list.push(['grave', `Número ${esc(num)} repetido (${cs.length} cartas)`]); }));
  const nG = avisos.reduce((s, a) => s + a.list.filter(x => x[0] === 'grave').length, 0), nA = avisos.reduce((s, a) => s + a.list.length, 0) - nG;
  const ico = { grave: '⛔', aviso: '⚠', info: 'ℹ' };
  const bloq = referencias().flatMap(r => avisosTxt(planNumeros(r))), bloqHTML = bloq.length ? `<p><b>Numeración por bloques</b></p>${bloq.map(([g, t]) => `<div class="nav rv-${g}">${ico[g]} ${t}</div>`).join('')}` : '';
  return bloqHTML + (avisos.length ? `<p><b>${nG}</b> problema(s) y <b>${nA}</b> aviso(s) en ${avisos.length} de ${cards.length} cartas. Doble clic en una carta para abrirla.</p>
    <ul class="revlist">${avisos.map(a => `<li data-id="${a.c.id}"><b><i class="dot" style="background:${KINDS[a.c.kind].color}"></i>nº ${esc((nb[a.c.id] || {}).numero || '—')} · ${esc(cardTitle(a.c))}</b> <small>${esc(KINDS[a.c.kind].label)}</small><ul>${a.list.map(x => `<li class="rv-${x[0]}">${ico[x[0]]} ${x[1]}</li>`).join('')}</ul></li>`).join('')}</ul>`
    : `<p>✔ ${bloq.length ? 'Cartas' : 'Todo'} en orden: ${cards.length} cartas revisadas, sin textos que no caben, piezas que falten ni números repetidos.</p>`);
}

// ---------- 5. Copias de seguridad automáticas en proyectos/copias ----------
var lastBackup = '';
async function backup(force) {
  if (!SERVER || MAQ) return;
  const s = snapshot(); if (!force && s === lastBackup) return;
  try {
    const r = await (await pide('api/copia?nombre=' + encodeURIComponent((P.nombre || '').trim() || 'sin-nombre'), { method: 'POST', body: s })).json();
    if (r.ok) { lastBackup = s; status('Copia de seguridad: ' + r.archivo); }
  } catch (e) { /* el servidor puede estar cerrado: se reintenta luego */ }
}
setInterval(() => backup(false), 3 * 60 * 1000);
window.addEventListener('pagehide', () => { if (SERVER && !WEB && !MAQ && snapshot() !== lastBackup) navigator.sendBeacon('api/copia?nombre=' + encodeURIComponent((P.nombre || '').trim() || 'sin-nombre'), snapshot()); });
async function openCopias() {
  const r = await (await pide('api/proyectos?copias=1')).json();
  const m = modal('Copias de seguridad', r.proyectos.length ? `<p class="suave">Se guardan solas cada 3 minutos (si hay cambios) en <b>${WEB ? 'este navegador' : 'proyectos/copias/'}</b>; se conservan las ${WEB ? 10 : 30} últimas de cada proyecto.</p><ul class="plist">${r.proyectos.map(p => `<li data-p="${esc(p)}">${esc(p)}</li>`).join('')}</ul>` : '<p>Aún no hay copias.</p>');
  m.querySelector('.mbody').onclick = async e => {
    const p = e.target.closest('[data-p]')?.dataset.p; if (!p) return;
    if (!confirm('¿Abrir esta copia? Se sustituye el proyecto actual (que también queda guardado en su copia).')) return;
    await backup(true); m.style.display = 'none'; loadProjectObj(await (await pide('proyectos/copias/' + encodeURIComponent(p), { cache: 'no-store' })).json());
  };
}


// =====================================================================
// exportar solo una colección · Excel de textos · buscar · duplicar colección
// =====================================================================

// ---------- Alcance: '' = todo · 'esc' = solo las cartas sin colección · id = una colección ----------
function alcanceCards(alc) {
  const cs = allCards(); if (!alc) return cs;
  if (alc === 'esc') return cs.filter(c => !colOf(c));
  return cs.filter(c => colOf(c)?.id === alc);
}
function alcanceSelect(cur) {
  const cols = P.nodes.filter(n => n.kind === 'coleccion');
  return `<select data-alc title="Qué cartas se ven y se exportan"><option value="">Todo el escenario</option><option value="esc" ${cur === 'esc' ? 'selected' : ''}>Solo escenario (sin colección)</option>${cols.map(c => `<option value="${c.id}" ${cur === c.id ? 'selected' : ''}>Colección: ${esc(c.props.nombre || 'Colección')}</option>`).join('')}</select>`;
}

// ---------- Excel con los textos (mismas columnas que lee Importar) ----------
const EXCEL_FIJAS = ['tipo', 'titulo', 'coleccion', 'copias', 'rasgos', 'texto', 'ambientacion'];
const EXCEL_FUERA = new Set(['tipo', 'nombre', 'coleccion', 'titulo']);
function exportExcel(traducir) { // traducir === true: solo los textos, cada uno con su columna _en al lado
  const cards = allCards().filter(c => GROUP_OF[c.kind] || traducir === true);
  if (!cards.length) return modal('Sin cartas', '<p>Aún no hay cartas que exportar.</p>');
  const extra = new Set();
  cards.forEach(c => Object.entries(c.props.data || {}).forEach(([k, v]) => { if (v !== '' && v != null && !EXCEL_FIJAS.includes(k) && !EXCEL_FUERA.has(k) && typeof v !== 'object') extra.add(k); }));
  let head = [...EXCEL_FIJAS, ...[...extra].sort()]; const T = traducir === true;
  if (T) { const ks = new Set(traducciones().map(t => t.k)); head = ['tipo', 'titulo', 'coleccion', ...head.filter(k => k !== 'titulo' && ks.has(k))]; }
  if (T || hayIngles()) head = head.flatMap(k => k !== 'tipo' && traducible(k) && (T || cards.some(c => c.props.en?.[k])) ? [k, k + '_en'] : [k]);
  const rows = [head, ...cards.map(c => head.map(k => k === 'tipo' ? CARD_TYPES[c.kind].label : k === 'coleccion' ? (colOf(c)?.props.nombre || '') : /_en$/.test(k) && head.includes(k.slice(0, -3)) ? c.props.en?.[k.slice(0, -3)] || '' : String(c.props.data?.[k] ?? '')))];
  download(xlsxBlob(rows), slug((P.nombre || '').trim() || 'escenario') + (T ? '-traducir.xlsx' : '-textos.xlsx'));
  status(`Excel: ${cards.length} cartas`);
}
// .xlsx mínimo (una hoja, textos en línea)
function xlsxBlob(rows) {
  const x = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const col = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const ancho = rows[0].map((h, i) => Math.min(60, Math.max(10, ...rows.map(r => String(r[i] || '').split('\n')[0].length + 2))));
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${ancho.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => v === '' ? '' : `<c r="${col(ci)}${ri + 1}" t="inlineStr"${ri === 0 ? ' s="1"' : String(v).includes('\n') ? ' s="2"' : ''}><is><t xml:space="preserve">${x(v)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Cartas" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: sheet }];
  return makeZipSync(files);
}
// makeZip es async (acepta Blob); aquí todo son textos
function makeZipSync(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  files.forEach(f => {
    const d = enc.encode(f.data), nm = enc.encode(f.name), crc = crc32(d);
    const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, d.length, true); lh.setUint32(22, d.length, true); lh.setUint16(26, nm.length, true); parts.push(lh.buffer, nm, d);
    const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true); central.push(ch.buffer, nm);
    off += 30 + nm.length + d.length;
  });
  const csize = central.reduce((a, b) => a + (b.byteLength ?? b.length), 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---------- Buscar cartas en todas las pestañas ----------
const sinAcentos = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function buscarCartas(q) {
  const t = sinAcentos(q).trim(); if (t.length < 2) return [];
  const nb = numbering(), out = [];
  allCards().forEach(c => {
    const d = c.props.data || {}, tit = cardTitle(c);
    let donde = sinAcentos(tit).includes(t) ? 'título' : '', trozo = '';
    if (!donde) for (const [k, v] of [...Object.entries(d), ...Object.entries(c.props.en || {})]) { if (typeof v !== 'string') continue; const i = sinAcentos(v).indexOf(t); if (i >= 0) { donde = lblCampo(k, c.kind).toLowerCase(); const a = i > 25 ? v.lastIndexOf(' ', i - 20) + 1 : 0; trozo = (a > 0 ? '…' : '') + v.slice(a, i + t.length + 40).replace(/\s+/g, ' ').replace(/\*\*/g, '') + (i + t.length + 40 < v.length ? '…' : ''); break; } }
    if (donde) out.push({ c, donde, trozo, num: (nb[c.id] || {}).numero });
  });
  return out;
}
function irACarta(id) {
  const c = gnode(id); if (!c) return;
  if (c.kind === 'referencia') { setTab('nodos'); selectG(c.id); return; }
  const tab = KINDS[grupoKind(c)]?.tab; if (!tab) return;
  BD.grupo = null; setTab(tab);
  const p = board(tab).pos[c.id], r = $('#board').getBoundingClientRect(), v = bview();
  if (p) { const sz = cardBoxSize(c); v.x = r.width / 2 - (p.x + sz.w / 2) * v.z; v.y = r.height / 2 - (p.y + sz.h / 2) * v.z; applyBView(); drawEdges(); }
  selectB(c.id);
}
function bindBuscar() {
  const inp = $('#buscar'), res = $('#buscaRes'); if (!inp) return;
  let sel = 0, list = [];
  const pinta = () => {
    list = buscarCartas(inp.value); sel = Math.min(sel, Math.max(0, list.length - 1));
    if (inp.value.trim().length < 2) { res.style.display = 'none'; return; }
    res.innerHTML = list.length ? list.slice(0, 40).map((x, i) => `<div class="bres${i === sel ? ' on' : ''}" data-id="${x.c.id}"><i class="dot" style="background:${KINDS[x.c.kind].color}"></i><span class="bt"><b>${esc(cardTitle(x.c))}</b> <small>${esc(KINDS[x.c.kind].label)}${x.num ? ' · nº ' + esc(x.num) : ''} · ${esc(x.c.kind === 'referencia' ? 'Escenario' : bloqueDe(x.c))}</small>${x.trozo ? `<span class="btz"><span>${esc(x.donde)}</span>: ${esc(x.trozo)}</span>` : ''}</span><button data-ed="${x.c.id}" title="Editar la carta">✎</button></div>`).join('') + (list.length > 40 ? `<div class="suave">… y ${list.length - 40} más</div>` : '')
      : '<div class="suave">Ninguna carta contiene ese texto.</div>';
    res.style.display = 'block';
  };
  const ir = (id, ed) => { res.style.display = 'none'; inp.blur(); ed ? openCardEditor(id) : irACarta(id); };
  inp.addEventListener('input', () => { sel = 0; pinta(); });
  inp.addEventListener('focus', () => { if (inp.value.trim().length >= 2) pinta(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Escape') { inp.value = ''; res.style.display = 'none'; inp.blur(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, Math.min(list.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1))); pinta(); }
    else if (e.key === 'Enter' && list[sel]) ir(list[sel].c.id, e.ctrlKey);
  });
  res.addEventListener('mousedown', e => { e.preventDefault(); const b = e.target.closest('[data-ed]'); if (b) return ir(b.dataset.ed, true); const r = e.target.closest('[data-id]'); if (r) ir(r.dataset.id); });
  inp.addEventListener('blur', () => setTimeout(() => { res.style.display = 'none'; }, 150));
}

// ---------- Duplicar una colección entera (sus nodos de grupo y sus cartas) ----------
function duplicarColeccion(id) {
  const col = gnode(id); if (!col || col.kind !== 'coleccion') return;
  const nueva = clone(col); nueva.id = uid(); nueva.props.nombre = (col.props.nombre || 'Colección') + ' (copia)'; delete nueva.props.inicioFijo; // la copia sigue al último bloque
  const cols = P.nodes.filter(n => n.kind === 'coleccion'), ymax = Math.max(...cols.map(n => n.y));
  nueva.y = ymax + 260; P.nodes.push(nueva);
  linksFrom(col.id).filter(l => l.port === 'colecciones' || l.port === 'coleccion').forEach(l => addLink(nueva.id, l.to, l.port));
  const mapa = {}; let n = 0;
  GROUP_KINDS.flatMap(groupsOf).filter(g => parentOf(g) === col).forEach(g => {
    const g2 = clone(g); g2.id = uid(); g2.x = g.x; g2.y = g.y + (nueva.y - col.y); P.nodes.push(g2); addLink(g2.id, nueva.id, 'cartas'); mapa[g.id] = g2.id;
    P.nodes.filter(c => grupoKind(c) === g.kind && grupoDe(c) === g).forEach(c => {
      const c2 = clone(c); c2.id = uid(); c2.props.grupo = g2.id; P.nodes.push(c2); mapa[c.id] = c2.id; n++;
      if (c2.kind === 'lugar') delete c2.props.data.simbolo;
    });
  });
  Object.values(mapa).forEach(nid => { const g = gnode(nid); if (isGroup(g) && g.props.orden) g.props.orden = g.props.orden.map(x => mapa[x]).filter(Boolean); });
  if (nueva.props.orden) nueva.props.orden = nueva.props.orden.map(x => mapa[x]).filter(Boolean);
  // posiciones y flechas en Amenaza y Objetivo / Lugares
  ['avance', 'mapa', 'peligros', 'adversarios', 'apoyos', 'defectos', 'personajes', 'otras'].forEach(t => { const b = board(t); Object.keys(mapa).forEach(o => { if (b.pos[o]) b.pos[mapa[o]] = { x: b.pos[o].x + 40, y: b.pos[o].y + 600 }; });
    b.edges = b.edges.concat(b.edges.filter(e => mapa[e.from] && mapa[e.to]).map(e => ({ ...clone(e), id: uid(), from: mapa[e.from], to: mapa[e.to] }))); });
  ensureSimbolos(); invalidate(); G.thumbCache.clear(); BD.cache.clear(); commit(); renderMain(); if (TAB === 'nodos') selectG(nueva.id); renderInspector();
  status(`Colección duplicada: «${nueva.props.nombre}» con ${n} cartas`);
}


// =====================================================================
// PDF de ayuda del mapa de lugares (para colocar las cartas al jugar)
// Página 1 (A4 apaisado): miniaturas + flechas. Página 2 (tamaño carta): solo símbolos + flechas.
// =====================================================================
function mapaPDFMenu() {
  const ls = cardsOfBoard().filter(c => board('mapa').pos[c.id]);
  if (!ls.length) return modal('Sin lugares', '<p>Aún no hay cartas de Lugar en el mapa.</p>');
  const m = modal('PDF de ayuda del mapa', `<p>Dos páginas A4 apaisadas: la 1ª con las miniaturas de los ${ls.length} lugares y sus flechas; la 2ª con el mapa del tamaño de una carta (63,5 × 88,9 mm, con línea de corte), solo con los símbolos y las flechas.</p>
    <div class="row"><label>Lugares&nbsp;<select data-cara><option value="0" selected>Sin revelar</option><option value="1">Revelados</option></select></label>
    <label><input type="checkbox" data-nom checked> Nombres en la página 2</label></div>
    <p class="suave">Se abre la impresión: elige «Guardar como PDF». Se usa la colocación de la pestaña Lugares${grupoFiltro() ? ' (solo los lugares de este nodo)' : ''}.</p>
    <div class="row"><button class="primary" data-go>🗺 Crear PDF</button></div>`);
  m.querySelector('[data-go]').onclick = () => { const cara = +m.querySelector('[data-cara]').value, nom = m.querySelector('[data-nom]').checked; m.style.display = 'none'; printMapa(ls, cara, nom); };
}
function mapaGeo(ls) {
  const b = board('mapa'), box = {};
  ls.forEach(c => { const p = b.pos[c.id], sz = cardBoxSize(c); box[c.id] = { x: p.x, y: p.y, w: sz.w, h: sz.h, cx: p.x + sz.w / 2, cy: p.y + sz.h / 2 }; });
  const ids = new Set(ls.map(c => c.id)), edges = b.edges.filter(e => ids.has(e.from) && ids.has(e.to));
  const bs = Object.values(box), x0 = Math.min(...bs.map(q => q.x)), y0 = Math.min(...bs.map(q => q.y)), x1 = Math.max(...bs.map(q => q.x + q.w)), y1 = Math.max(...bs.map(q => q.y + q.h));
  return { box, edges, x0, y0, w: x1 - x0, h: y1 - y0 };
}
// flechas en coordenadas del tablero; gap = separación de la punta respecto al borde
function mapaFlechas(g, box, gap, ancho, color) {
  const cl = (B, tx, ty) => { const dx = tx - B.cx, dy = ty - B.cy; if (!dx && !dy) return [B.cx, B.cy]; const s = Math.min(dx ? (B.w / 2 + gap) / Math.abs(dx) : Infinity, dy ? (B.h / 2 + gap) / Math.abs(dy) : Infinity); return [B.cx + dx * s, B.cy + dy * s]; };
  return `<defs><marker id="mpa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${color}"/></marker></defs>` +
    g.edges.map(e => { const A = box[e.from], B = box[e.to], a = cl(A, B.cx, B.cy), b = cl(B, A.cx, A.cy);
      return `<path d="M${a[0]},${a[1]} L${b[0]},${b[1]}" stroke="${color}" stroke-width="${ancho}" fill="none" marker-end="url(#mpa)"${e.both !== false ? ' marker-start="url(#mpa)"' : ''}/>`; }).join('');
}
async function printMapa(ls, cara, nombres) {
  await temaPrepara(ls);
  const pa = $('#printarea'); pa.innerHTML = ''; pa.className = 'mapaPrint';
  const g = mapaGeo(ls), PX = 96 / 25.4, titulo = (referencias()[0] && cardTitle(referencias()[0])) || P.nombre || 'Escenario';
  // ---- Página 1: A4 apaisado, cartas + flechas ----
  const W1 = 277, H1 = 180, M = 30; // mm útiles (márgenes 10 mm) · M = margen en px del tablero alrededor
  const k1 = Math.min(W1 * PX / (g.w + 2 * M), H1 * PX / (g.h + 2 * M));
  const p1 = document.createElement('div'); p1.className = 'mpage mp1';
  p1.innerHTML = `<div class="mtit">${esc(titulo)} · Mapa de lugares${cara ? ' (revelados)' : ''}</div><div class="mworld" style="width:${(g.w + 2 * M) * k1}px;height:${(g.h + 2 * M) * k1}px"><div class="minner" style="width:${g.w + 2 * M}px;height:${g.h + 2 * M}px;zoom:${k1}">
    <svg class="mflechas" width="${g.w + 2 * M}" height="${g.h + 2 * M}" viewBox="${g.x0 - M} ${g.y0 - M} ${g.w + 2 * M} ${g.h + 2 * M}">${mapaFlechas(g, g.box, 10, 7, '#4a4f58')}</svg>
    ${ls.map(c => { const B = g.box[c.id], r = resolveCard(c), f = Math.min(cara, r.faces.length - 1), S = sizeOf(r); return `<div class="mcard" style="left:${B.x - g.x0 + M}px;top:${B.y - g.y0 + M}px;width:${B.w}px;height:${B.h}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${B.w / S.w})">${cardHTML(r, f)}</div></div>`; }).join('')}
  </div></div>`;
  pa.appendChild(p1);
  // ---- Página 2: tamaño de carta, solo símbolos + flechas (cartas en blanco) ----
  const S0 = sizeOf(tipoNode('lugar').props), CW = 63.5, CH = 88.9, m2 = 4; // mm
  const rot = g.w > g.h; // un mapa ancho se gira para aprovechar la carta vertical
  const gw = rot ? g.h : g.w, gh = rot ? g.w : g.h, M2 = 20;
  const k2 = Math.min((CW - 2 * m2) * PX / (gw + 2 * M2), (CH - 2 * m2 - (nombres ? 0 : 0)) * PX / (gh + 2 * M2));
  const p2 = document.createElement('div'); p2.className = 'mpage mp2';
  const tw = g.w + 2 * M2, th = g.h + 2 * M2;
  // grosores en unidades del tablero para que impriman ~0,35 mm
  const u = 1 / (k2 / PX); // px del tablero por mm impreso
  // el SVG mide lo que ocupará impreso (mm); el giro se hace dentro del SVG para no desbordar la página
  const vw = rot ? th : tw, vh = rot ? tw : th, rotG = rot ? `transform="translate(${th},0) rotate(90)"` : '';
  p2.innerHTML = `<div class="mtit">${esc(titulo)} · Mapa para la mesa (recorta por la línea: tamaño de carta 63,5 × 88,9 mm)</div><div class="mcarta">
    <svg width="${(vw * k2 / PX).toFixed(2)}mm" height="${(vh * k2 / PX).toFixed(2)}mm" viewBox="0 0 ${vw} ${vh}"><g ${rotG}><g transform="translate(${M2 - g.x0},${M2 - g.y0})">${mapaFlechas(g, g.box, 0.8 * u, 0.35 * u, '#222')}
    ${ls.map(c => { const B = g.box[c.id], r = resolveCard(c), sim = assetByName(r.data.simbolo), t = Math.min(B.w, B.h) * 0.55;
      return `<rect x="${B.x}" y="${B.y}" width="${B.w}" height="${B.h}" rx="${B.w * 0.06}" fill="#fff" stroke="#222" stroke-width="${0.3 * u}"/>${sim ? `<image href="${sim}" x="${B.cx - t / 2}" y="${B.cy - t / 2 - (nombres ? B.h * 0.07 : 0)}" width="${t}" height="${t}"/>` : ''}${nombres ? `<text x="${B.cx}" y="${B.y + B.h * 0.86}" text-anchor="middle" font-family="Arial, sans-serif" font-size="${Math.max(1.6 * u, B.w * 0.11)}" fill="#222">${esc(cardTitle(c))}</text>` : ''}`; }).join('')}</g></g></svg></div>`;
  pa.appendChild(p2);
  $('#pagesize').textContent = '@page { size: A4 landscape; margin: 10mm }';
  pa.style.cssText = 'display:block;position:fixed;left:-99999px'; pa.querySelectorAll('.mcard .card').forEach(autofit); pa.querySelectorAll('[data-over]').forEach(e => delete e.dataset.over);
  // espera a que carguen las imágenes (símbolos de la página 2 y piezas de las miniaturas)
  status('Preparando el PDF del mapa…');
  const urls = [...new Set([...pa.querySelectorAll('image')].map(i => i.getAttribute('href')).concat([...pa.querySelectorAll('img')].map(i => i.src)).filter(Boolean))];
  await Promise.race([Promise.all(urls.map(u => new Promise(ok => { const im = new Image(); im.onload = im.onerror = ok; im.src = u; }))), new Promise(ok => setTimeout(ok, 8000))]);
  pa.style.cssText = ''; status('');
  window.print();
  if (!window.QT_VENTANA) setTimeout(() => { pa.className = ''; }, 1000); // en la ventana Qt la impresión es asíncrona: no se limpia
}
