// Editor de grafo de nodos.
// Doble clic: añadir · Arrastra de un enchufe a otro: conectar · Rueda: zoom · Botón derecho o espacio: mover el lienzo · Supr: borrar

const G = { sel: null, selLink: null, thumbs: true, thumbCache: new Map(), space: false };

// Icono de escenario elegido en el propio nodo: solo piezas de la carpeta «Iconos Escenario»
function iconoSelHTML(n, lbl, vert) {
  const cur = n.props.icono || '', s = assetByName(cur);
  const ks = Object.keys(ASSETS).filter(k => normName(carpetaDe(k)) === normName(PIEZA_CARPETAS.escenario)).sort();
  if (cur && !ks.includes(cur)) ks.unshift(cur);
  return `<div class="gicono${vert ? ' vert' : ''}"><div class="gicoimg">${s ? `<img src="${s}"/>` : '<span>sin icono</span>'}</div><label>${lbl}<select data-icosel="${n.id}"><option value="">(ninguno)</option>${ks.map(k => `<option ${k === cur ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label></div>`;
}
function graphHTMLNode(n) {
  const K = KINDS[n.kind];
  const slotCount = k => cuentaCartas(linksTo(n.id, 'cartas').map(l => gnode(l.from)).filter(g => g && g.kind === k).flatMap(membersOf)).replace(/ cartas?( \(.*\))?$/, '');
  const portsArr = inputsOf(n).flatMap(p => n.kind === 'referencia' && p.id === 'cartas' ? GROUP_KINDS.map(k => ({ ...p, slot: k, label: `${KINDS[k].label} (${slotCount(k)})` })) : n.kind === 'referencia' && p.id === 'colecciones' ? [{ ...p, label: `Colecciones (${linksTo(n.id, 'colecciones').length})`, slot: 'col' }] : [p]).map(p => {
    const linked = p.slot && p.slot !== 'col' ? linksTo(n.id, p.id).some(l => gnode(l.from)?.kind === p.slot) : linksTo(n.id, p.id).length, der = p.id === 'cartas' && n.kind === 'referencia'; // grupos a la derecha de la Ficha de escenario; colecciones y grupos de colección entran por la izquierda
    return `<div class="port${der ? ' der' : ''}" data-port="${esc(p.id)}" data-type="${p.type}"${p.slot ? ` data-slot="${p.slot}"` : ''}><i class="sock in ${der ? 'der ' : ''}${linked ? 'on' : ''}" data-node="${n.id}" data-port="${esc(p.id)}" data-type="${p.type}"${p.slot ? ` data-slot="${p.slot}"` : ''}></i>${esc(p.label || PORT_LBL[p.id] || p.id)}${p.multi && !p.slot ? ` <small>(${linked})</small>` : ''}</div>`;
  });
  // Selector de icono en vertical, en el hueco libre junto a los enchufes (Ficha de escenario: a la izquierda de los grupos; Colección: a la derecha de «Cartas»)
  let ins = portsArr.join('');
  if (n.kind === 'referencia') { const izq = portsArr.filter(h => !h.includes('class="port der"')), der = portsArr.filter(h => h.includes('class="port der"'));
    ins = izq.join('') + `<div class="insrow">${iconoSelHTML(n, 'Icono de escenario', true)}<div class="insder">${der.join('')}</div></div>`; }
  else if (n.kind === 'coleccion') ins = `<div class="insrow"><div class="insizq">${portsArr.join('')}</div>${iconoSelHTML(n, 'Icono de la colección', true)}</div>`;
  let body = '', fan = '';
  if (isCard(n)) { const S = sizeOf(tipoDe(n).props), land = S.w > S.h; body = `<div class="gthumb${land ? ' land' : ''}" data-thumb="${n.id}"></div>`; }
  if (n.kind === 'referencia') { const pl = planNumeros(n), nav = pl.pisan.length + pl.huecos.length; body += `<div class="kv refinfo"><span><b>${totalCartas(n)}</b> cartas en total<br><span class="suave">nº ${pl.min} a ${pl.max}</span>${nav ? `<br><span class="rv-${pl.pisan.length ? 'grave' : 'aviso'}">⚠ ${nav} aviso${nav === 1 ? '' : 's'} de numeración</span>` : ''}</span></div>`; }
  else if (isLinkGroup(n)) { const ms = membersOf(n); body = ms.length ? '' : `<div class="kv grp"><div class="suave">${esc(KINDS[n.kind].hint)}</div></div>`; }
  else if (isGroup(n)) { const ms = membersOf(n); body = `<div class="kv grp">${ms.length ? ms.slice(0, 8).map(c => `<div class="gm"><i style="background:${KINDS[c.kind].color}"></i>${esc(!CARD_TYPES[c.kind].avance ? '' : (resolveCard(c).data.etiqueta || KINDS[c.kind].label) + ' ' + (resolveCard(c).data.orden || '') + ' · ')}${esc(cardTitle(c))}${copiasDe(c) > 1 ? ` <b>×${copiasDe(c)}</b>` : ''}</div>`).join('') + (ms.length > 8 ? `<div class="suave">… y ${ms.length - 8} más</div>` : '') : '<div class="suave">Vacío</div>'}</div>`;
    // 2) los grupos de una Colección (a su izquierda) se despliegan hacia la izquierda
    if (n.props.abierto && ms.length) fan = `<div class="gfan${parentOf(n)?.kind === 'coleccion' ? ' izq' : ''}">${ms.map(c => { const k = copiasDe(c), S = sizeOf(tipoDe(c).props), land = S.w > S.h, w = land ? FAN_W * 1.38 : FAN_W, h = Math.round(w * S.h / S.w), capas = Math.min(k, 3) - 1, off = 6;
      return `<div class="gfcard" data-card="${c.id}" title="${esc(cardTitle(c))}${k > 1 ? ` · ${k} copias` : ''} · doble clic: editar"><div class="gfstack" style="width:${w + capas * off}px;height:${h + capas * off}px">${Array.from({ length: capas }, (_, i) => `<div class="gfback" style="left:${(capas - i) * off}px;top:${(capas - i) * off}px;width:${w}px;height:${h}px"></div>`).join('')}<div class="gfthumb" data-fthumb="${c.id}:0" style="left:0;top:0;width:${w}px;height:${h}px;z-index:5"></div></div><div class="gflbl">${esc(cardTitle(c))}</div>${k > 1 ? `<div class="gfnum">×${k}</div>` : ''}</div>`; }).join('')}</div>`; }
  else if (n.kind === 'coleccion') { const c = cuentaCartas(P.nodes.filter(x => GROUP_OF[x.kind] && colOf(x) === n)); body = `<div class="kv">${c}</div>`; }
  if (isGroup(n) || n.kind === 'coleccion') { const t = tramoDe(n), mal = t && planNumeros(refOf(n)).pisan.some(p => p[0] === n || p[1] === n); // rango de números del bloque
    if (t && t.k) body = `<div class="gnum${mal ? ' mal' : ''}" title="${t.fijo ? 'Empieza en un número fijo' : 'Sigue al bloque anterior'}${mal ? ' · Se pisa con otro bloque' : ''}">${mal ? '⛔ ' : ''}nº ${rangoTxt(t)}${t.fijo ? ' 📌' : ''}</div>` + body; }
  // Enchufe de salida: las cartas y los grupos lo tienen a la izquierda (se enganchan a su grupo o a la Ficha de escenario, que están a su izquierda)
  const up = K.out === 'carta' && !(isGroup(n) && parentOf(n)?.kind === 'coleccion');
  const out = K.out && n.kind !== 'referencia' ? `<i class="sock out${up ? ' up' : ''}" data-node="${n.id}" data-type="${K.out}"></i>` : '';
  const edit = isCard(n) ? `<button class="gedit" data-cedit="${n.id}" title="Editar esta carta (o doble clic)">✎</button>` : '';
  return `<div class="gnode k-${n.kind}${isLinkGroup(n) ? ' k-grupo' : ''}${n.props.maq ? ' propia' : ''} ${G.sel === n.id ? 'sel' : ''}" data-id="${n.id}" style="left:${n.x}px;top:${n.y}px">
    <div class="gh" style="background:${K.color}">${isGroup(n) ? `<b class="gtri" data-gopen="${n.id}" title="${n.props.abierto ? 'Ocultar las cartas' : 'Ver las cartas'}">${n.props.abierto ? '▼' : '▶'}</b>` : ''}<span class="gk">${K.label}${isGroup(n) && parentOf(n)?.kind === 'coleccion' ? ' · ' + esc(parentOf(n).props.nombre) : ''}${n.props.maq ? ' · ajustes propios' : ''}</span><span class="gt">${esc(nodeTitle(n))}</span>${out}${edit}</div>
    <div class="gb">${ins ? `<div class="ins">${ins}</div>` : ''}${body}</div>${fan}</div>`;
}

const FAN_W = 104;
// Miniatura de una copia concreta (lleva su nº y su 1/4…)
function fanThumb(c, ci, w) {
  const r = resolveCard(c, ci), ck = c.id + ':' + ci;
  const key = JSON.stringify([r.faces[0], r.data]) + Object.keys(P.library).length + Object.keys(ASSETS).length + temaClave() + ':' + w;
  let el = G.thumbCache.get(ck);
  if (el && el.dataset.key === key) return el;
  el = document.createElement('div'); el.className = 'card'; el.dataset.key = key;
  const S = sizeOf(r); el.style.cssText = `width:${S.w}px;height:${S.h}px;transform:scale(${w / S.w})`;
  el.innerHTML = cardHTML(r, 0); G.thumbCache.set(ck, el); el._fresh = true;
  return el;
}
function thumbFor(n) {
  const r = resolveCard(n);
  const key = JSON.stringify([r.faces[0], r.data]) + Object.keys(P.library).length + Object.keys(ASSETS).length + temaClave();
  let el = G.thumbCache.get(n.id);
  if (el && el.dataset.key === key) return el;
  el = document.createElement('div'); el.className = 'card'; el.dataset.key = key;
  const S = sizeOf(r); el.style.cssText = `width:${S.w}px;height:${S.h}px;transform:scale(${(S.w > S.h ? 210 : 148) / S.w})`;
  el.innerHTML = cardHTML(r, 0);
  G.thumbCache.set(n.id, el);
  el._fresh = true;
  return el;
}

function renderGraph() {
  const w = $('#gworld');
  w.innerHTML = `<svg id="glinks" width="1" height="1"></svg>` + P.nodes.filter(n => !GROUP_OF[n.kind]).map(graphHTMLNode).join('');
  if (G.thumbs) w.querySelectorAll('[data-thumb]').forEach(t => {
    const el = thumbFor(gnode(t.dataset.thumb)); t.appendChild(el); if (el._fresh) { autofit(el); el._fresh = false; }
  }); else w.querySelectorAll('[data-thumb]').forEach(t => t.remove());
  w.querySelectorAll('[data-fthumb]').forEach(t => {
    const [id, ci] = t.dataset.fthumb.split(':'), c = gnode(id); if (!c) return;
    const el = fanThumb(c, +ci, parseFloat(t.style.width)); t.appendChild(el); if (el._fresh) { autofit(el); el._fresh = false; }
  });
  applyView(); drawLinks();
}
function applyView() { const v = P.view; $('#gworld').style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`; $('#gzoom').textContent = Math.round(v.z * 100) + '%'; }
function sockPos(el) {
  const r = el.getBoundingClientRect(), wr = $('#gworld').getBoundingClientRect(), z = P.view.z;
  return [(r.left + r.width / 2 - wr.left) / z, (r.top + r.height / 2 - wr.top) / z];
}
const curve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };
function drawLinks(temp) {
  const svg = $('#glinks'); if (!svg) return;
  let html = '';
  for (const l of P.links) {
    const a = document.querySelector(`.sock.out[data-node="${l.from}"]`);
    const fk = gnode(l.from)?.kind;
    const b = document.querySelector(`.sock.in[data-node="${l.to}"][data-port="${CSS.escape(l.port)}"][data-slot="${fk}"]`) || document.querySelector(`.sock.in[data-node="${l.to}"][data-port="${CSS.escape(l.port)}"]`);
    if (!a || !b) continue;
    const t = KINDS[gnode(l.from).kind];
    const d = b.classList.contains('der') ? curve(sockPos(b), sockPos(a)) : curve(sockPos(a), sockPos(b));
    html += `<path class="lhit" data-link="${l.id}" d="${d}"/><path class="lk ${G.selLink === l.id ? 'sel' : ''}" d="${d}" stroke="${t.color}"/>`;
  }
  $$('.gfan').forEach(f => {
    const nd = f.closest('.gnode'), n = gnode(nd.dataset.id), wr = $('#gworld').getBoundingClientRect(), z = P.view.z, hr = nd.querySelector('.gh').getBoundingClientRect();
    const izq = f.classList.contains('izq'), a = [((izq ? hr.left : hr.right) - wr.left) / z, (hr.top + hr.height / 2 - wr.top) / z];
    f.querySelectorAll('.gfstack').forEach(s => { const r = s.getBoundingClientRect(), b = [((izq ? r.right : r.left) - wr.left) / z, (r.top + Math.min(r.height / 2, 70) - wr.top) / z]; html += `<path class="lk fan" d="${izq ? curve(b, a) : curve(a, b)}" stroke="${KINDS[n.kind].color}"/>`; });
  });
  if (temp) html += `<path class="lk tmp" d="${temp[0][0] <= temp[1][0] ? curve(temp[0], temp[1]) : curve(temp[1], temp[0])}"/>`;
  svg.innerHTML = html;
}
function toWorld(e) { const r = $('#graph').getBoundingClientRect(), v = P.view; return [(e.clientX - r.left - v.x) / v.z, (e.clientY - r.top - v.y) / v.z]; }

function selectG(id) { G.sel = id; G.selLink = null; $$('.gnode').forEach(e => e.classList.toggle('sel', e.dataset.id === id)); drawLinks(); renderInspector(); }

function addMenu(e) {
  const m = $('#addmenu'), [wx, wy] = toWorld(e);
  m.innerHTML = (referencias().length ? '' : `<div data-k="referencia"><i style="background:${KINDS.referencia.color}"></i>Ficha de escenario<small>${KINDS.referencia.hint}</small></div>`) +
    `<div class="sub">Nodos</div><div class="hint" style="margin:0 8px 6px">Engancha los grupos a la Ficha de escenario o a una Colección (sus cartas serán de esa colección). Las cartas se crean en las pestañas.</div>` + ['coleccion', ...GROUP_KINDS].map(k => `<div data-k="${k}"><i style="background:${KINDS[k].color}"></i>${KINDS[k].label}<small>${KINDS[k].hint}</small></div>`).join('');
  const r = $('#graph').getBoundingClientRect();
  Object.assign(m.style, { display: 'block', left: Math.min(e.clientX - r.left, r.width - 280) + 'px', top: Math.min(e.clientY - r.top, r.height - 420) + 'px' });
  m.onclick = ev => {
    const d = ev.target.closest('[data-k]'); if (!d) return;
    const n = addCardNode(d.dataset.k, wx, wy);
    m.style.display = 'none'; invalidate(); commit(); renderGraph(); selectG(n.id);
  };
}
// Crea un nodo; las cartas (y los grupos) se enlazan solos a la Ficha de escenario si solo hay una
function addCardNode(kind, x, y, data) {
  if (isCard({ kind }) && !data) data = { titulo: `${CARD_TYPES[kind].label} ${P.nodes.filter(m => m.kind === kind).length + 1}` };
  const n = newGNode(kind, x, y, data && isCard({ kind }) ? { data } : {});
  P.nodes.push(n);
  const refs = referencias(), g = GROUP_FOR[kind] && groupNode(GROUP_FOR[kind]);
  if (g && isCard(n)) addLink(n.id, g.id, 'cartas');
  else if (isGroup(n) && refs.length === 1 && !groupsOf(kind).some(x => x !== n && parentOf(x)?.kind === 'referencia')) addLink(n.id, refs[0].id, 'cartas');
  else if (kind === 'coleccion' && refs.length === 1) addLink(n.id, refs[0].id, 'colecciones');
  if (kind === 'referencia' || GROUP_OF[kind]) ensureGroups();
  if (GROUP_OF[kind]) G.thumbCache.clear();
  if (kind === 'lugar') ensureSimbolos();
  return n;
}
// Añade un nodo en el centro de la vista (botones de la cinta)
function addAtCenter(kind) {
  const r = $('#graph').getBoundingClientRect(), v = P.view;
  const g = GROUP_FOR[kind] && groupNode(GROUP_FOR[kind]);
  let x = Math.round((r.width / 2 - v.x) / v.z - 115), y = Math.round((r.height / 2 - v.y) / v.z - 150);
  if (g) { const ms = membersOf(g), last = ms[ms.length - 1]; x = last ? last.x + 260 : g.x + 330; y = last ? last.y : g.y - 20; } // a la derecha de su grupo, en fila
  const n = addCardNode(kind, x, y);
  invalidate(); commit(); renderGraph(); selectG(n.id);
}

function bindGraph() {
  const gv = $('#graph');
  let drag = null;
  gv.addEventListener('contextmenu', e => e.preventDefault());
  gv.addEventListener('pointerdown', e => {
    $('#addmenu').style.display = e.target.closest('#addmenu') ? 'block' : 'none';
    if (e.target.closest('#addmenu') || e.target.closest('#gtools')) return;
    const sock = e.target.closest('.sock');
    if (e.button === 2 || e.button === 1 || G.space) { drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: P.view.x, vy: P.view.y }; gv.setPointerCapture(e.pointerId); return; }
    if (sock && sock.classList.contains('out')) { drag = { mode: 'link', from: sock.dataset.node, a: sockPos(sock) }; gv.setPointerCapture(e.pointerId); return; }
    if (sock && sock.classList.contains('in') && !sock.classList.contains('der') && inputsOf(gnode(sock.dataset.node)).find(p => p.id === sock.dataset.port)?.multi) { drag = { mode: 'rlink', to: sock.dataset.node, port: sock.dataset.port, a: sockPos(sock) }; gv.setPointerCapture(e.pointerId); return; }
    if (sock && sock.classList.contains('der')) { drag = { mode: 'rlink', to: sock.dataset.node, port: sock.dataset.port, a: sockPos(sock) }; gv.setPointerCapture(e.pointerId); return; }
    if (sock && sock.classList.contains('in')) {
      const l = linksTo(sock.dataset.node, sock.dataset.port).slice(-1)[0];
      if (l) { P.links = P.links.filter(x => x !== l); const a = document.querySelector(`.sock.out[data-node="${l.from}"]`); drag = { mode: 'link', from: l.from, a: sockPos(a), detached: true }; gv.setPointerCapture(e.pointerId); return; }
    }
    if (e.target.closest('[data-icosel]')) return;
    if (e.target.closest('[data-edit]') || e.target.closest('[data-tabgo]') || e.target.closest('[data-cedit]') || e.target.closest('[data-gopen]')) return;
    const fc = e.target.closest('.gfcard'); if (fc) { selectG(fc.dataset.card); return; }
    if (e.target.closest('.gfan')) { selectG(null); drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: P.view.x, vy: P.view.y }; gv.setPointerCapture(e.pointerId); return; }
    const link = e.target.closest('[data-link]');
    if (link) { G.selLink = link.dataset.link; G.sel = null; $$('.gnode').forEach(x => x.classList.remove('sel')); drawLinks(); renderInspector(); return; }
    const node = e.target.closest('.gnode');
    if (node) {
      selectG(node.dataset.id);
      if (e.target.closest('.gh') || e.target.closest(".gthumb") || e.target.closest('.gimg')) { const n = gnode(node.dataset.id); drag = { mode: 'node', n, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, el: node }; gv.setPointerCapture(e.pointerId); }
      return;
    }
    selectG(null);
    drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: P.view.x, vy: P.view.y }; gv.setPointerCapture(e.pointerId);
  });
  gv.addEventListener('pointermove', e => {
    if (!drag) return;
    if (drag.mode === 'pan') { P.view.x = drag.vx + e.clientX - drag.sx; P.view.y = drag.vy + e.clientY - drag.sy; applyView(); }
    else if (drag.mode === 'node') {
      drag.n.x = Math.round(drag.ox + (e.clientX - drag.sx) / P.view.z); drag.n.y = Math.round(drag.oy + (e.clientY - drag.sy) / P.view.z);
      drag.el.style.left = drag.n.x + 'px'; drag.el.style.top = drag.n.y + 'px'; drag.moved = true; drawLinks();
    } else if (drag.mode === 'link') {
      drawLinks([drag.a, toWorld(e)]);
      $$('.sock.in').forEach(s => s.classList.toggle('ok', canLink(gnode(drag.from), gnode(s.dataset.node), s.dataset.port)));
    } else if (drag.mode === 'rlink') {
      drawLinks([drag.a, toWorld(e)]);
      $$('.sock.out').forEach(s => s.classList.toggle('ok', canLink(gnode(s.dataset.node), gnode(drag.to), drag.port)));
    }
  });
  gv.addEventListener('pointerup', e => {
    if (!drag) return;
    if (drag.mode === 'link') {
      $$('.sock.in').forEach(s => s.classList.remove('ok'));
      const t = document.elementFromPoint(e.clientX, e.clientY);
      const port = t?.closest('.port, .sock.in');
      const s = port?.classList.contains('sock') ? port : port?.querySelector('.sock.in');
      let ok = false;
      if (s) ok = addLink(drag.from, s.dataset.node, s.dataset.port);
      else { // soltar sobre la cabecera de un nodo: primer enchufe compatible
        const nd = t?.closest('.gnode'); if (nd) { const tn = gnode(nd.dataset.id); const p = inputsOf(tn).find(p => canLink(gnode(drag.from), tn, p.id) && (p.multi || !linksTo(tn.id, p.id).length)) || inputsOf(tn).find(p => canLink(gnode(drag.from), tn, p.id)); if (p) ok = addLink(drag.from, tn.id, p.id); }
      }
      invalidate();
      if (ok || drag.detached) { commit(); renderGraph(); renderInspector(); } else drawLinks();
    } else if (drag.mode === 'rlink') {
      $$('.sock.out').forEach(s => s.classList.remove('ok'));
      const nd = document.elementFromPoint(e.clientX, e.clientY)?.closest('.gnode');
      const ok = nd ? addLink(nd.dataset.id, drag.to, drag.port) : false;
      invalidate();
      if (ok) { commit(); renderGraph(); renderInspector(); } else drawLinks();
    } else if (drag.mode === 'node' && drag.moved) commit();
    else if (drag.mode === 'pan') save();
    drag = null;
  });
  gv.addEventListener('dblclick', e => {
    const hit = document.elementFromPoint(e.clientX, e.clientY) || e.target; // el clic va al lienzo por la captura del puntero
    if (hit.closest('#addmenu')) return;
    if (hit.closest('.gicono')) return;
    const fc = hit.closest('.gfcard'); if (fc) return openCardEditor(fc.dataset.card);
    if (hit.closest('.gfan')) return;
    const nd = hit.closest('.gnode');
    if (nd) { const n = gnode(nd.dataset.id); if (n.kind === 'coleccion') return openColTab(n.id); if (isGroup(n) && KINDS[n.kind].tab) openGroupTab(n.id); else if (isCard(n)) openCardEditor(n.id); return; }
    if (!e.target.closest('#addmenu')) addMenu(e);
  });
  gv.addEventListener('wheel', e => {
    e.preventDefault();
    const r = gv.getBoundingClientRect(), v = P.view, mx = e.clientX - r.left, my = e.clientY - r.top;
    const z = Math.max(0.15, Math.min(2.5, v.z * Math.exp(-e.deltaY * 0.0015)));
    v.x = mx - (mx - v.x) * z / v.z; v.y = my - (my - v.y) * z / v.z; v.z = z; applyView(); save();
  }, { passive: false });
  gv.addEventListener('change', e => {
    const s = e.target.closest('[data-icosel]'); if (!s) return;
    const n = gnode(s.dataset.icosel); n.props.icono = s.value; invalidate(); G.thumbCache.clear(); BD.cache.clear(); commit(); renderGraph(); renderInspector();
  });
  gv.addEventListener('click', e => { const go = e.target.closest('[data-gopen]'); if (go) { const g = gnode(go.dataset.gopen); g.props.abierto = !g.props.abierto; commit(); renderGraph(); return; } const ce = e.target.closest('[data-cedit]'); if (ce) return openCardEditor(ce.dataset.cedit); const t = e.target.closest('[data-tabgo]'); if (t) setTab(t.dataset.tabgo); });
  window.addEventListener('keydown', e => { if (e.code === 'Space' && !isTyping()) { G.space = true; if (MODE === 'graph') e.preventDefault(); } });
  window.addEventListener('keyup', e => { if (e.code === 'Space') G.space = false; });
}
const isTyping = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || !!document.activeElement?.isContentEditable;

function graphKey(e) {
  if (isTyping()) return;
  if ((e.key === 'Delete' || e.key === 'Backspace')) {
    if (G.selLink) { P.links = P.links.filter(l => l.id !== G.selLink); G.selLink = null; }
    else if (G.sel) { removeNode(G.sel); G.sel = null; }
    else return;
    e.preventDefault(); invalidate(); commit(); renderGraph(); renderInspector();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && G.sel) { e.preventDefault(); duplicateG(G.sel); }
}
function duplicateG(id) {
  const n = gnode(id); if (n.kind === 'coleccion') return duplicarColeccion(id); if (isGroup(n)) return; const m = clone(n); m.id = uid(); m.x += 30; m.y += 30; if (isCard(m)) delete m.props.notas;
  if (isCard(m) && m.props.data?.titulo) m.props.data.titulo += ' (copia)';
  P.nodes.push(m);
  if (isCard(m)) { linksTo(id).filter(l => l.port !== 'cartas').forEach(l => addLink(l.from, m.id, l.port)); linksFrom(id).forEach(l => addLink(m.id, l.to, l.port)); if (GROUP_OF[m.kind]) { const b = board(KINDS[grupoKind(m)].tab); if (b.pos[id]) b.pos[m.id] = { x: b.pos[id].x + 40, y: b.pos[id].y + 40 }; } if (m.kind === 'lugar') { delete m.props.data.simbolo; ensureSimbolos(); } }
  invalidate(); commit(); renderMain(); if (TAB === 'nodos') selectG(m.id); else selectB(m.id);
}
