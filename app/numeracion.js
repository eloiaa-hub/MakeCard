// =====================================================================
// Numeración por bloques (pestaña Nodos)
// El modelo (bloquesDe, planNumeros, numbering) está en model.js. Aquí: panel de bloques, lista global
// y «numerar según la colocación» de cada pestaña.
// =====================================================================
const nombreBloque = b => b.kind === 'coleccion' ? b.props.nombre || 'Colección' : b.kind === 'referencia' ? 'Ficha de escenario' : KINDS[b.kind].label;
const rangoTxt = t => !t || !t.k ? '' : t.ini === t.fin ? String(t.ini) : `${t.ini}–${t.fin}`;
const tramoDe = b => { const r = b && refOf(b); return r ? planNumeros(r).tramos.find(t => t.b === b) : null; };
const cambioNumeros = () => { invalidate(); commit(); renderMain(); renderInspector(); };
// Avisos de un escenario: bloques que se pisan (grave) y números sin usar (aviso)
function avisosTxt(plan) {
  return [...plan.pisan.map(([a, b, de, h]) => ['grave', `«${esc(nombreBloque(a))}» y «${esc(nombreBloque(b))}» se pisan en ${de === h ? 'el nº ' + de : `los nº ${de}–${h}`}`]),
    ...plan.huecos.map(h => ['aviso', `${h.de === h.a ? `Queda libre el nº ${h.de}` : `Quedan libres los nº ${h.de}–${h.a}`}, antes de «${esc(nombreBloque(h.antes))}»`])];
}
const avisosHTML = plan => avisosTxt(plan).map(([g, t]) => `<div class="nav rv-${g}">${g === 'grave' ? '⛔' : '⚠'} ${t}</div>`).join('');

// ---------- panel de bloques (panel derecho de Nodos, sin nada seleccionado, y panel de la Ficha de escenario) ----------
function bloquesPanel(r, row) {
  const plan = planNumeros(r), bs = bloquesDe(r), t0 = plan.tramos[0];
  const box = row(`<div class="nbloques"><h3>Numeración por bloques: ${totalCartas(r)} cartas</h3>
    <div class="hint">Cada bloque empieza donde acaba el anterior. Arrástralos (o ▲▼) para cambiar el orden. Escribe un número en «empieza en» para fijarlo; déjalo vacío para que siga solo.</div>
    ${avisosHTML(plan)}
    <ol class="blq"><li class="bref"><div class="b1"><i class="dot" style="background:${KINDS.referencia.color}"></i><b data-ir="${r.id}">Ficha de escenario</b><span class="rg">nº ${t0.ini}</span></div>
      <div class="b2"><small>Siempre la primera</small><label>empieza en <input type="number" min="1" data-ini0 value="${esc(r.props.inicio ?? 1)}"></label></div></li>
    ${bs.map((b, i) => { const t = plan.tramos.find(x => x.b === b), mal = plan.pisan.some(p => p[0] === b || p[1] === b);
      return `<li draggable="true" data-b="${b.id}" class="${t.k ? '' : 'vacio'}${mal ? ' mal' : ''}"><div class="b1"><span class="asa" title="Arrastra para cambiar el orden">⠿</span><i class="dot" style="background:${KINDS[b.kind].color}"></i><b data-ir="${b.id}" title="Ver este bloque">${b.kind === 'coleccion' ? '◈ ' : ''}${esc(nombreBloque(b))}</b><span class="rg">${t.fijo ? '📌 ' : ''}${t.k ? 'nº ' + rangoTxt(t) : 'vacío'}</span></div>
      <div class="b2"><small>${cuentaCartas(t.cards)}</small><label>empieza en <input type="number" min="1" data-ini="${b.id}" value="${esc(b.props.inicioFijo || '')}" placeholder="${t.k ? t.ini : 'auto'}"></label><button data-mv="-1" data-i="${i}" title="Antes" ${i ? '' : 'disabled'}>▲</button><button data-mv="1" data-i="${i}" title="Después" ${i < bs.length - 1 ? '' : 'disabled'}>▼</button></div></li>`; }).join('')}</ol>
    <div class="row"><button class="primary" data-lista>☰ Lista de todas las cartas</button></div></div>`);
  const guardar = ids => { r.props.bloques = ids; cambioNumeros(); };
  box.addEventListener('click', e => {
    const m = e.target.closest('[data-mv]'), ir = e.target.closest('[data-ir]');
    if (m) { const ids = bs.map(b => b.id), i = +m.dataset.i, j = i + +m.dataset.mv; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; guardar(ids); }
    else if (ir && ir.dataset.ir !== G.sel) selectG(ir.dataset.ir);
    else if (e.target.closest('[data-lista]')) listaGlobal();
  });
  box.addEventListener('change', e => {
    const d = e.target.dataset;
    if (d.ini0 != null) { r.props.inicio = Math.max(1, parseInt(e.target.value) || 1); cambioNumeros(); }
    if (d.ini) { fijarInicio(gnode(d.ini), e.target.value); cambioNumeros(); }
  });
  let mov = null; const ol = box.querySelector('.blq'), quita = () => ol.querySelectorAll('.antes,.despues').forEach(x => x.classList.remove('antes', 'despues'));
  const destino = e => { const li = e.target.closest('li[data-b]'); if (!li) return null; const q = li.getBoundingClientRect(); return { li, tras: e.clientY > q.top + q.height / 2 }; };
  ol.addEventListener('dragstart', e => { const li = e.target.closest?.('li[data-b]'); if (!li) return; mov = li.dataset.b; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', mov); li.classList.add('mov'); });
  ol.addEventListener('dragover', e => { if (!mov) return; e.preventDefault(); quita(); const d = destino(e); if (d) d.li.classList.add(d.tras ? 'despues' : 'antes'); });
  ol.addEventListener('dragend', () => { mov = null; quita(); ol.querySelectorAll('.mov').forEach(x => x.classList.remove('mov')); });
  ol.addEventListener('drop', e => {
    if (!mov) return; e.preventDefault(); const d = destino(e), id = mov; mov = null; quita(); if (!d || d.li.dataset.b === id) return;
    const ids = bs.map(b => b.id).filter(x => x !== id); ids.splice(ids.indexOf(d.li.dataset.b) + (d.tras ? 1 : 0), 0, id); guardar(ids);
  });
}
function fijarInicio(b, v) { const n = parseInt(v); if (n > 0) b.props.inicioFijo = n; else delete b.props.inicioFijo; }

// ---------- panel de un bloque (nodo de grupo del escenario o Colección): inicio, rango y botón de colocación ----------
function bloquePanel(b, row) {
  const p = isGroup(b) && parentOf(b);
  if (p && p.kind === 'coleccion') { // un grupo de una colección se numera dentro del bloque de la colección
    row(`<div class="auto">Estas cartas se numeran dentro del bloque «${esc(nombreBloque(p))}»${tramoDe(p)?.k ? ` (nº ${rangoTxt(tramoDe(p))})` : ''}. <button data-ircol>Ver la colección</button></div>`).onclick = e => { if (e.target.dataset.ircol != null) { if (TAB !== 'nodos') setTab('nodos'); selectG(p.id); } };
    return;
  }
  const t = tramoDe(b); if (!t) return;
  const plan = planNumeros(refOf(b)), propios = avisosHTML({ pisan: plan.pisan.filter(x => x[0] === b || x[1] === b), huecos: plan.huecos.filter(h => h.antes === b) });
  const d = row(`<div><h3>Bloque de numeración</h3><div class="bnum"><b>${t.k ? 'nº ' + rangoTxt(t) : 'Vacío'}</b><label>empieza en <input type="number" min="1" value="${esc(b.props.inicioFijo || '')}" placeholder="${t.k ? t.ini : 'auto'}" title="Vacío = sigue al bloque anterior"></label></div>${propios}
    <div class="row"><button data-colocar ${t.cards.length ? '' : 'disabled'} title="Da los números siguiendo la colocación de las cartas en su pestaña, de izquierda a derecha y de arriba abajo">№ Numerar según la colocación</button><button data-lista>☰ Lista</button></div></div>`);
  d.querySelector('input').onchange = e => { fijarInicio(b, e.target.value); cambioNumeros(); };
  d.onclick = e => { if (e.target.dataset.colocar != null) numerarSegunColocacion([b]); if (e.target.dataset.lista != null) listaGlobal(b.id); };
}
// Cartas de una colección en su orden, con ▲▼ (se pueden mezclar tipos)
function ordenColeccionPanel(col, row) {
  const cs = cardsOfBloque(col), nb = numbering(); if (!cs.length) return;
  const box = row(`<div><h3>Orden de sus cartas</h3><div class="hint">Van siempre seguidas, aunque sean de tipos distintos. ▲▼ cambia el orden; las Amenazas y los Objetivos siguen además sus flechas.</div>
    <ol class="order">${cs.map((c, i) => { const x = nb[c.id] || {}; return `<li><span title="${esc(KINDS[c.kind].label)}"><i class="dot" style="background:${KINDS[c.kind].color}"></i>${esc(cardTitle(c))}</span><small>nº ${esc(x.rango || '—')} · ${esc(x.posicion || '')}</small><button data-up="${i}">▲</button><button data-dn="${i}">▼</button></li>`; }).join('')}</ol></div>`);
  box.onclick = e => {
    const up = e.target.dataset.up, dn = e.target.dataset.dn; if (up == null && dn == null) return;
    const ids = cs.map(c => c.id), i = +(up ?? dn), j = up != null ? i - 1 : i + 1; if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]]; ordenarBloque(col, ids);
    if (cardsOfBloque(col).every((c, k) => c === cs[k])) status('El orden entre Amenazas (o entre Objetivos) sale de las flechas de su pestaña');
    cambioNumeros();
  };
}

// ---------- numerar según la colocación de las cartas en su pestaña ----------
// Lee como un texto: por filas y de izquierda a derecha. Las cartas separadas del resto forman montones
// y cada montón se numera entero antes de pasar al siguiente.
function leerColocacion(cajas, montonesSi = true) {
  const filas = xs => { // xs: {x, y, w, h}; misma fila si empiezan a menos de media altura
    const res = []; [...xs].sort((a, b) => a.y - b.y || a.x - b.x).forEach(q => { const f = res[res.length - 1]; if (f && q.y - f[0].y < Math.min(q.h, f[0].h) / 2) f.push(q); else res.push([q]); });
    return res.flatMap(f => f.sort((a, b) => a.x - b.x));
  };
  if (!montonesSi) return filas(cajas).map(q => q.id);
  const LEJOS = 130, sueltas = new Set(cajas), montones = [];
  while (sueltas.size) {
    const q0 = sueltas.values().next().value, m = [q0]; sueltas.delete(q0);
    for (let i = 0; i < m.length; i++) for (const o of [...sueltas]) {
      const dx = Math.max(o.x - m[i].x - m[i].w, m[i].x - o.x - o.w, 0), dy = Math.max(o.y - m[i].y - m[i].h, m[i].y - o.y - o.h, 0);
      if (dx < LEJOS && dy < LEJOS) { m.push(o); sueltas.delete(o); }
    }
    montones.push(m);
  }
  // un montón ocupa la caja de sus cartas; para las filas cuenta la altura de una carta
  return filas(montones.map(m => ({ m, x: Math.min(...m.map(q => q.x)), y: Math.min(...m.map(q => q.y)), h: Math.min(...m.map(q => q.h)) }))).flatMap(g => filas(g.m)).map(q => q.id);
}
// Orden de unas cartas según su sitio en una pestaña; null si aún están colocadas solas
function ordenEnPestana(cards, tab) {
  const b = board(tab), puestas = cards.filter(c => b.pos[c.id] && (tab === 'mapa' || b.fija?.[c.id])); if (!puestas.length) return null;
  const ids = leerColocacion(puestas.map(c => ({ id: c.id, ...b.pos[c.id], ...(({ w, h }) => ({ w, h }))(cardBoxSize(c)) })), tab !== 'mapa'); // en el mapa las cartas van separadas por las flechas: solo filas
  return [...ids, ...cards.map(c => c.id).filter(id => !ids.includes(id))];
}
// Nuevo orden de un bloque. tab = usar solo esa pestaña (si no: la de la colección o la de cada tipo)
function ordenColocado(b, tab) {
  const cards = cardsOfBloque(b); let ids = cards.map(c => c.id), hay = false;
  if (b.kind === 'coleccion' && (!tab || tab === 'col')) { const o = ordenEnPestana(cards, 'col'); if (o) return o; if (tab) return null; }
  const porTipo = new Map(); cards.forEach(c => { const t = KINDS[GROUP_OF[c.kind]].tab; if (t !== 'avance' && (!tab || t === tab)) porTipo.set(t, [...(porTipo.get(t) || []), c]); });
  porTipo.forEach((cs, t) => { const o = ordenEnPestana(cs, t); if (o) { hay = true; ids = enSuSitio(ids, o); } });
  return hay ? ids : null;
}
// Enseña qué números cambian y, si se acepta, los aplica
function numerarSegunColocacion(bloques, tab) {
  const nuevos = bloques.map(b => [b, ordenColocado(b, tab)]).filter(x => x[1]);
  if (!nuevos.length) return modal('Numerar según la colocación', bloques.every(b => b.kind === 'avance')
    ? '<p>Las Amenazas y los Objetivos se numeran siguiendo sus flechas: primero las Amenazas y después los Objetivos. Para cambiar el orden, cambia las flechas en su pestaña.</p>'
    : '<p>Estas cartas siguen colocadas solas, en el orden de su numeración. Arrástralas en su pestaña hasta dejarlas como quieras y vuelve a pulsar el botón.</p>');
  const antes = numbering(), previo = JSON.stringify(P); // se prueba el orden nuevo y se deshace: solo se aplica al aceptar
  nuevos.forEach(([b, ids]) => ordenarBloque(b, ids)); invalidate(); const desp = numbering();
  const cambios = allCards().filter(c => antes[c.id] && desp[c.id] && antes[c.id].rango !== desp[c.id].rango).map(c => [antes[c.id].rango, desp[c.id].rango, cardTitle(c), KINDS[c.kind]]);
  P = JSON.parse(previo); invalidate();
  if (!cambios.length) { modal('Numerar según la colocación', '<p>✔ Los números ya siguen la colocación de las cartas.</p>'); return; }
  const m = modal('Numerar según la colocación', `<p>Cambia el número de <b>${cambios.length}</b> carta${cambios.length === 1 ? '' : 's'}:</p>
    <div class="ltabla"><table class="lglobal"><tr><th>Antes</th><th>Ahora</th><th>Carta</th></tr>${cambios.map(([a, d, t, K]) => `<tr><td>${esc(a)}</td><td><b>${esc(d)}</b></td><td><i class="dot" style="background:${K.color}"></i>${esc(t)}</td></tr>`).join('')}</table></div>
    <div class="row" style="margin-top:10px"><button class="primary" data-ok>Cambiar los números</button></div>`);
  m.querySelector('[data-ok]').onclick = () => { m.style.display = 'none'; nuevos.forEach(([b, ids]) => ordenarBloque(gnode(b.id), ids)); cambioNumeros(); status(`${cambios.length} cartas renumeradas (Ctrl+Z para deshacer)`); };
}
// Botón de las pestañas: los bloques que tienen cartas a la vista
function numerarPestana() {
  const bs = new Set(cardsOfBoard().map(c => colOf(c) || grupoDe(c)).filter(b => b && refOf(b)));
  numerarSegunColocacion([...bs], TAB);
}

// ---------- lista global: una línea por número, solo para consultar ----------
function filasGlobales() {
  const filas = [];
  referencias().forEach(r => {
    const plan = planNumeros(r), fs = [];
    plan.tramos.forEach(t => t.cards.forEach(c => { const x = plan.nums[c.id]; x.numeros.forEach((n, i) => fs.push({ r, b: t.b, c, i, k: x.numeros.length, auto: parseInt(n), num: c.props.data.numero || n, mano: !!c.props.data.numero, pos: c.props.data.posicion || x.posiciones[i] })); }));
    fs.sort((a, b) => a.auto - b.auto); // el orden es estable: los bloques que se pisan salen intercalados
    const veces = {}; fs.forEach(f => veces[f.num] = (veces[f.num] || 0) + 1); fs.forEach(f => f.rep = veces[f.num] > 1);
    plan.huecos.forEach(h => { const i = fs.findIndex(f => f.auto > h.a); fs.splice(i < 0 ? fs.length : i, 0, { r, hueco: h, auto: h.de }); });
    filas.push(...fs);
  });
  return filas;
}
function listaGlobal(filtro = '') {
  const refs = referencias(), planes = refs.map(planNumeros), todas = filasGlobales(), bs = planes.flatMap(p => p.tramos.filter(t => t.k).map(t => t.b));
  const fs = filtro ? todas.filter(f => f.b?.id === filtro) : todas;
  const m = modal('Todas las cartas por número', `<div class="row lcab"><select data-f><option value="">Todos los bloques</option>${bs.map(b => `<option value="${b.id}" ${b.id === filtro ? 'selected' : ''}>${b.kind === 'coleccion' ? '◈ ' : ''}${esc(nombreBloque(b))}</option>`).join('')}</select><span class="suave">${fs.filter(f => f.c).length} números · clic en una carta: ir a ella</span></div>
    ${planes.map(avisosHTML).join('')}
    <div class="ltabla"><table class="lglobal"><tr><th>Nº</th><th>En su colección</th><th>Carta</th><th>Tipo</th><th>Bloque</th></tr>${fs.map(f => f.hueco ? `<tr class="hueco"><td>${f.hueco.de === f.hueco.a ? f.hueco.de : `${f.hueco.de}–${f.hueco.a}`}</td><td colspan="4">sin usar</td></tr>`
      : `<tr data-id="${f.c.id}" class="${f.rep ? 'rep' : ''}"><td><b>${esc(f.num)}</b>${llevaSufijo(f.c) ? '<small>a/b</small>' : ''}${f.mano ? ' <small title="Número escrito a mano en la carta">✎</small>' : ''}${f.rep ? ' ⛔' : ''}</td><td>${f.b.kind === 'coleccion' ? esc(f.pos) : ''}</td><td>${esc(cardTitle(f.c))}${f.k > 1 ? ` <small>copia ${f.i + 1} de ${f.k}</small>` : ''}</td><td><i class="dot" style="background:${KINDS[f.c.kind].color}"></i>${esc(KINDS[f.c.kind].label)}</td><td>${esc(nombreBloque(f.b))}</td></tr>`).join('')}</table></div>`);
  m.querySelector('.mbox').classList.add('ancha');
  m.querySelector('[data-f]').onchange = e => listaGlobal(e.target.value);
  m.querySelector('.lglobal').onclick = e => { const tr = e.target.closest('tr[data-id]'); if (tr) { m.style.display = 'none'; irACarta(tr.dataset.id); } };
}
