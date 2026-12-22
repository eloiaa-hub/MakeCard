// Pestaña «Guía»: guía de campaña A4 (introducción, preparación, resoluciones…) con el papel y las fuentes del Registro.
// Se guarda en P.guia. El texto se coloca solo: se mide en una columna larga y se corta por líneas enteras en columnas y páginas.
const GUIA_TIPOS = { intro: 'Introducción (narración)', texto: 'Texto', preparacion: 'Preparación', aviso: 'Aviso («no sigas leyendo»)', resolucion: 'Resolución (recuadro)', escenario: 'Título de escenario (página nueva)', imagen: 'Imagen' };
const GUIA_AVISO = '¡ALTO! No sigas leyendo hasta que termine el escenario.';
const GUIA_EN = { 'introducción': 'Introduction', 'preparación': 'Setup', 'sin resolución': 'No resolution', 'interludio': 'Interlude', 'epílogo': 'Epilogue', 'prólogo': 'Prologue', [GUIA_AVISO.toLowerCase()]: 'STOP! Do not read any further until the scenario ends.' };
const GUIA_MM = 96 / 25.4;
const GU = { zoom: 0, abiertas: new Set(), t: null };
function guiaSec(tipo, o = {}) {
  const por = { intro: { titulo: 'Introducción' }, preparacion: { titulo: 'Preparación', conjuntos: true }, aviso: { titulo: GUIA_AVISO }, resolucion: { titulo: 'Resolución 1' }, escenario: { titulo: 'Escenario', nueva: true }, imagen: { titulo: '', imagen: '', alto: 70 } };
  return Object.assign({ id: regId(), tipo, titulo: '', texto: '' }, por[tipo] || {}, o);
}
function guia() {
  if (!P.guia || !Array.isArray(P.guia.secciones)) {
    const R = P.registro || {};
    P.guia = { titulo: 'Guía de campaña', subtitulo: R.campana || '', fuenteTit: R.fuenteTit || 'Teutonic', fuenteTxt: R.fuenteTxt || 'Crimson Pro', cuerpo: 10.5, columnas: 1, margen: 20, papel: true, fondo: R.fondo || '', fondoMarco: R.fondoMarco !== false, numeros: true,
      secciones: [guiaSec('intro'), guiaSec('preparacion'), guiaSec('aviso'), guiaSec('resolucion', { titulo: 'Sin resolución' }), guiaSec('resolucion'), guiaSec('resolucion', { titulo: 'Resolución 2' })] };
  }
  return P.guia;
}
function guiaFijo(v) { const s = String(v || '').trim(), m = /^Resolución\s+(.+)$/i.exec(s), e = /^Escenario\s+([IVXLC\d]+.*)$/i.exec(s); return GUIA_EN[s.toLowerCase()] || (m ? 'Resolution ' + m[1] : e ? 'Scenario ' + e[1] : null); }
// Texto de la guía o de una sección en el idioma que se ve
const guiaV = (o, k) => IDIOMA === 'en' ? o[k + '_en'] || guiaFijo(o[k]) || o[k] || '' : o[k] || '';
const guiaSinTraducir = () => !P.guia ? 0 : [[P.guia, 'titulo'], [P.guia, 'subtitulo'], ...P.guia.secciones.flatMap(s => [[s, 'titulo'], [s, 'texto']])].filter(([o, k]) => /[a-záéíóúñ]{2}/i.test(o[k] || '') && !o[k + '_en'] && !guiaFijo(o[k]) && o[k] !== 'Guía de campaña').length;
GUIA_EN['guía de campaña'] = 'Campaign Guide';

// ---------- contenido ----------
// «# » = título pequeño · «> » = narración · «-- » = viñeta; negrita, cursiva e iconos como en las cartas
const guiaTexto = t => String(t || '').split('\n').filter(l => l.trim()).map(l => /^#+\s/.test(l) ? `<h3>${inline(l.replace(/^#+\s*/, ''))}</h3>` : richText(l)).join('');
function guiaConjuntos() {
  const ref = referencias()[0], cs = [...(ref ? [{ n: cardTitle(ref), i: ref.props.icono }] : []), ...P.nodes.filter(n => n.kind === 'coleccion').map(n => ({ n: n.props.nombre || 'Colección', i: n.props.icono }))];
  return cs.length ? `<p>${IDIOMA === 'en' ? 'Gather all cards from the following sets:' : 'Reúne todas las cartas de los siguientes conjuntos:'}</p><div class="gconj">${cs.map(c => `<span>${c.i && assetByName(c.i) ? `<img src="${assetByName(c.i)}">` : ''}${esc(c.n)}</span>`).join('')}</div>` : '';
}
// Bloques en orden: { h (html), s (sección), nueva (empieza página), pega (no se separa del siguiente), caja }
function guiaBloques(G, ed) {
  const out = [];
  G.secciones.forEach(s => {
    const tit = guiaV(s, 'titulo').trim(), txt = guiaV(s, 'texto'), n0 = out.length, pon = (h, o = {}) => out.push({ h, s, ...o });
    const vacio = ed && !txt.trim() ? '<p class="gvacio">Escribe el texto en el panel de la derecha.</p>' : '';
    if (s.tipo === 'imagen') { const img = assetByName(s.imagen); if (img || ed) pon(img ? `<img class="gimg" src="${img}" style="height:${Math.max(10, +s.alto || 70)}mm">` : '<p class="gvacio">Elige la imagen en el panel de la derecha.</p>'); }
    else if (s.tipo === 'aviso') { if (tit) pon(`<div class="gaviso">${inline(tit)}</div>`); }
    else if (s.tipo === 'resolucion') { if (txt.trim() || ed) pon(`<div class="gcaja">${tit ? `<h2>${inline(tit)}</h2>` : ''}${guiaTexto(txt)}${vacio}</div>`, { caja: true }); }
    else {
      const conj = s.tipo === 'preparacion' && s.conjuntos ? guiaConjuntos() : '';
      if (!txt.trim() && !conj && !ed && s.tipo !== 'escenario') return;
      if (tit) pon(`<h2 class="${s.tipo === 'escenario' ? 'gesc' : ''}">${inline(tit)}</h2>`, { pega: true });
      if (conj) pon(conj);
      const cuerpo = guiaTexto(txt) || (s.tipo === 'escenario' || conj ? '' : vacio); if (cuerpo) pon(`<div class="${s.tipo === 'intro' ? 'gnarra' : ''}">${cuerpo}</div>`);
    }
    if (s.nueva && out.length > n0) out[n0].nueva = true;
  });
  return out;
}

// ---------- colocación ----------
const guiaVars = G => `font-family:${regFont(G.fuenteTxt)};--gt:${regFont(G.fuenteTit)};--gc:${+G.cuerpo || 10.5}pt;`;
function guiaPaginas(G, ed) {
  const m = +G.margen || 0, cols = +G.columnas === 2 ? 2 : 1, hueco = 8, ancho = (REG_A4.w - 2 * m - (cols - 1) * hueco) / cols, bl = guiaBloques(G, ed);
  const cab = `${G.titulo ? `<h1>${inline(guiaV(G, 'titulo'))}</h1>` : ''}${guiaV(G, 'subtitulo') ? `<div class="gsub">${inline(guiaV(G, 'subtitulo'))}</div>` : ''}`;
  const med = document.createElement('div'); med.className = 'gpag gmide'; med.style.cssText = guiaVars(G) + `width:${ancho}mm;`;
  med.innerHTML = `<div class="gb gcab" style="width:${REG_A4.w - 2 * m}mm">${cab}</div>` + bl.map(b => `<div class="gb">${b.h}</div>`).join(''); document.body.appendChild(med);
  const els = [...med.children], alto = el => el.getBoundingClientRect(), hCab = cab ? alto(els[0]).height : 0, y0 = alto(els[0]).bottom, cortes = [];
  bl.forEach((b, i) => {
    const el = els[i + 1], r = alto(el); b.y = r.top - y0; b.f = r.bottom - y0;
    const hijos = [...el.querySelectorAll('p, h2, h3')];
    hijos.forEach((p, j) => {
      const q = alto(p), cs = getComputedStyle(p), lh = parseFloat(cs.lineHeight), pt = parseFloat(cs.paddingTop) || 0, n = Math.round((q.height - pt - (parseFloat(cs.paddingBottom) || 0)) / lh);
      if (p.tagName === 'P' && n >= 4) for (let k = 2; k <= n - 2; k++) cortes.push({ y: q.top - y0 + pt + k * lh, b });
      if (p.tagName === 'P' && j < hijos.length - 1) cortes.push({ y: q.bottom - y0, b });
    });
    if (!b.pega) cortes.push({ y: b.f, b });
  });
  med.remove(); cortes.sort((a, b) => a.y - b.y);
  const total = bl.length ? bl[bl.length - 1].f : 0, pags = []; let y = 0;
  do {
    const pg = { cols: [], cab: pags.length ? '' : cab }, arriba = pags.length ? 0 : hCab, H = (REG_A4.h - 2 * m - (G.numeros ? 6 : 0)) * GUIA_MM - arriba;
    for (let c = 0; c < cols && y < total - 0.5; c++) {
      const salto = bl.find(b => b.nueva && b.y > y + 0.5 && b.y <= y + H), lim = salto ? salto.y : y + H;
      let fin = total <= lim ? total : salto ? salto.y : null;
      if (fin == null) {
        let k = cortes.filter(x => x.y > y + 1 && x.y <= lim + 0.5).pop();
        // un recuadro que cabe entero en otra columna no se parte
        if (k && k.b.caja && k.y < k.b.f - 1 && k.b.y > y + 1 && k.b.f - k.b.y <= H * 0.6) k = cortes.filter(x => x.y > y + 1 && x.y <= k.b.y + 0.5).pop() || k;
        fin = k ? k.y : lim;
      }
      pg.cols.push({ x: m + c * (ancho + hueco), y: m + arriba / GUIA_MM, w: ancho, h: fin - y, bl: bl.filter(b => b.f > y + 0.5 && b.y < fin - 0.5).map(b => ({ h: b.h, id: b.s.id, t: b.y - y })) });
      y = fin; if (salto && Math.abs(fin - salto.y) < 0.5) break;
    }
    pags.push(pg);
  } while (y < total - 0.5 && pags.length < 200);
  return pags;
}
function guiaPagHTML(G, pg, i) {
  return `<div class="rpage gpag ${hojaClase(G)}" style="${guiaVars(G)}">${hojaFondo(G)}${pg.cab ? `<div class="gb gcab" style="position:absolute;left:${G.margen}mm;top:${G.margen}mm;width:${REG_A4.w - 2 * G.margen}mm">${pg.cab}</div>` : ''}
    ${pg.cols.map(c => `<div class="gcol" style="left:${c.x}mm;top:${c.y}mm;width:${c.w}mm;height:${c.h.toFixed(2)}px">${c.bl.map(b => `<div class="gb" data-gs="${b.id}" style="top:${b.t.toFixed(2)}px">${b.h}</div>`).join('')}</div>`).join('')}
    ${G.numeros ? `<div class="gnum" style="bottom:${Math.max(6, G.margen - 6)}mm">${i + 1}</div>` : ''}</div>`;
}

// ---------- pestaña ----------
const guiaZoom = () => { if (GU.zoom) return GU.zoom; const h = $('#guia'), w = h ? h.clientWidth - 40 : 800; return Math.max(0.3, Math.min(1.6, w / (REG_A4.w * GUIA_MM))); };
function renderGuia() {
  const G = guia(), host = $('#guia'); if (!host) return; const pags = guiaPaginas(G, true), st = host.scrollTop;
  host.innerHTML = `<div class="rtools"><button data-gz="-">−</button><span>${Math.round(guiaZoom() * 100)} %</span><button data-gz="+">+</button><button data-gz="0" title="Ajustar al ancho">⤢</button><span class="suave">${pags.length} página${pags.length > 1 ? 's' : ''} · clic en un texto para editarlo. Las secciones sin texto no salen en el PDF.</span></div>
    <div class="rpages" style="zoom:${guiaZoom()}">${pags.map((pg, i) => `<div class="rpagewrap"><div class="rpagelbl">Página ${i + 1}</div>${guiaPagHTML(G, pg, i)}</div>`).join('')}</div>`;
  host.scrollTop = st;
}
function bindGuia() {
  const host = $('#guia');
  host.addEventListener('click', e => {
    const z = e.target.closest('[data-gz]');
    if (z) { const cur = guiaZoom(); GU.zoom = z.dataset.gz === '0' ? 0 : Math.max(0.3, Math.min(3, cur * (z.dataset.gz === '+' ? 1.15 : 1 / 1.15))); return renderGuia(); }
    const b = e.target.closest('[data-gs]'); if (!b) return;
    const d = document.querySelector(`#guiapan [data-si="${b.dataset.gs}"]`); if (!d) return;
    d.open = true; GU.abiertas.add(b.dataset.gs); d.scrollIntoView({ block: 'nearest' }); (d.querySelector('textarea') || d.querySelector('input'))?.focus();
  });
  window.addEventListener('resize', () => { if (TAB === 'guia' && MODE === 'graph' && !GU.zoom) renderGuia(); });
}
function guiaSecPanel(s, i, n) {
  const en = IDIOMA === 'en', suf = en ? '_en' : '', ref = k => en && s[k] ? `<div class="esref">${esc(s[k])}</div>` : '';
  const pz = [['', '(ninguna)'], ...Object.keys(ASSETS).sort().map(a => [a, a])];
  const cuerpo = s.tipo === 'imagen' ? `<div class="field"><label>Imagen (pieza)</label><select data-sk="imagen" style="width:100%">${regOpts(pz.some(o => o[0] === s.imagen) || !s.imagen ? pz : [...pz, [s.imagen, s.imagen + ' (no está en piezas)']], s.imagen || '')}</select></div><div class="row"><label>Alto (mm) <input type="number" data-sk="alto" value="${esc(s.alto)}" min="10" max="250"></label></div>`
    : `<div class="field"><label>${s.tipo === 'aviso' ? 'Texto del aviso' : 'Título'}</label>${ref('titulo')}<input type="text" data-sk="titulo${suf}" value="${esc(s['titulo' + suf] || '')}" placeholder="${en ? esc(guiaFijo(s.titulo) || '') : ''}" style="width:100%"></div>` + (s.tipo === 'aviso' ? '' : `<div class="field"><label>Texto</label>${ref('texto')}<textarea data-sk="texto${suf}" rows="9">${esc(s['texto' + suf] || '')}</textarea></div>`);
  return `<details class="rsecpan" data-si="${s.id}"${GU.abiertas.has(s.id) ? ' open' : ''}><summary><b>${esc(GUIA_TIPOS[s.tipo].replace(/ \(.*/, ''))}</b>${s.titulo && s.tipo !== 'aviso' && s.titulo !== GUIA_TIPOS[s.tipo].replace(/ \(.*/, '') ? ' · ' + esc(s.titulo) : ''}</summary>${cuerpo}
    ${s.tipo === 'preparacion' ? `<label class="rchk"><input type="checkbox" data-sk="conjuntos"${s.conjuntos ? ' checked' : ''}> Poner los conjuntos del escenario, con su icono</label>` : ''}
    ${s.tipo === 'aviso' || s.tipo === 'imagen' ? '' : `<div class="row"><label>Tipo <select data-sk="tipo">${regOpts(Object.entries(GUIA_TIPOS).filter(([k]) => !['aviso', 'imagen'].includes(k)), s.tipo)}</select></label></div>`}
    <label class="rchk"><input type="checkbox" data-sk="nueva"${s.nueva ? ' checked' : ''}> Empezar en una página nueva</label>
    <div class="row"><button data-sa="up"${i ? '' : ' disabled'}>▲ Subir</button><button data-sa="down"${i < n - 1 ? '' : ' disabled'}>▼ Bajar</button><button data-sa="dup">⧉ Duplicar</button><button data-sa="del" class="danger">✕ Quitar</button></div></details>`;
}
function renderGuiaPanel(p) {
  const G = guia(), en = IDIOMA === 'en', suf = en ? '_en' : '', fonts = Object.keys(FONTS).filter(f => !/^Iconos$/.test(f)).map(f => [f, f]), piezas = [['', '(ninguna)'], ...Object.keys(ASSETS).sort().map(a => [a, a])];
  const campo = (k, l) => `<div class="field"><label>${l}</label>${en && G[k] ? `<div class="esref">${esc(G[k])}</div>` : ''}<input type="text" data-gk="${k + suf}" value="${esc(G[k + suf] || '')}" placeholder="${en ? esc(guiaFijo(G[k]) || '') : ''}" style="width:100%"></div>`;
  p.innerHTML = `<div id="guiapan"><h3>Guía de campaña</h3>${en ? '<div class="avisoEN">Estás escribiendo la guía en <b>inglés</b>. Las secciones son las mismas en los dos idiomas.</div>' : ''}
    <div class="row"><button class="primary" data-ga="pdf" title="Abre la impresión: elige «Guardar como PDF». Tamaño A4, sin márgenes de impresora">🖨 Crear PDF A4</button></div>
    ${campo('titulo', 'Título')}${campo('subtitulo', 'Subtítulo (nombre de la campaña o del escenario)')}
    <div class="gpal"></div>
    <div class="hint"><b># </b> título pequeño · <b>&gt; </b> narración · <b>-- </b> viñeta. El texto pasa solo de página.</div>
    <h3>Secciones</h3><div>${G.secciones.map((s, i) => guiaSecPanel(s, i, G.secciones.length)).join('')}</div>
    <div class="row"><select id="gnueva">${regOpts(Object.entries(GUIA_TIPOS), 'texto')}</select><button data-ga="add">+ Añadir sección</button></div>
    <h3>Aspecto</h3>
    <div class="row"><label>Títulos <select data-gk="fuenteTit">${regOpts(fonts, G.fuenteTit)}</select></label><label>Texto <select data-gk="fuenteTxt">${regOpts(fonts, G.fuenteTxt)}</select></label></div>
    <div class="row"><label>Letra (pt) <input type="number" data-gk="cuerpo" value="${esc(G.cuerpo)}" min="7" max="16" step="0.5"></label><label>Columnas <select data-gk="columnas">${regOpts([[1, '1'], [2, '2']], G.columnas)}</select></label><label>Margen (mm) <input type="number" data-gk="margen" value="${esc(G.margen)}" min="5" max="40"></label></div>
    <div class="row"><label class="rchk"><input type="checkbox" data-gk="numeros"${G.numeros ? ' checked' : ''}> Números de página</label><label class="rchk"><input type="checkbox" data-gk="papel"${G.papel ? ' checked' : ''}> Papel envejecido (sin imagen de fondo)</label><label class="rchk"><input type="checkbox" data-gk="fondoMarco"${G.fondoMarco !== false ? ' checked' : ''}> Fondo con marco</label></div>
    <div class="field"><label>Imagen de fondo (pieza)</label><select data-gk="fondo" style="width:100%">${regOpts(piezas.some(o => o[0] === G.fondo) || !G.fondo ? piezas : [...piezas, [G.fondo, G.fondo + ' (no está en piezas)']], G.fondo)}</select></div></div>`;
  const q = p.firstElementChild; iconPalette(q.querySelector('.gpal'));
  const val = el => el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value || 0 : el.value, sec = el => G.secciones.find(s => s.id === el.closest('[data-si]')?.dataset.si);
  const luego = full => { clearTimeout(GU.t); if (full) { commit(); renderGuia(); renderGuiaPanel(p); } else GU.t = setTimeout(() => { if (P.guia !== G) return; commit(); if (TAB === 'guia' && MODE === 'graph') renderGuia(); }, 250); };
  q.querySelectorAll('details[data-si]').forEach(d => d.addEventListener('toggle', () => d.open ? GU.abiertas.add(d.dataset.si) : GU.abiertas.delete(d.dataset.si)));
  q.querySelectorAll('textarea, input[data-sk^=titulo], input[data-gk^=titulo], input[data-gk^=subtitulo]').forEach(ta => { ta.addEventListener('focus', () => { lastTA = ta; }); ta.addEventListener('input', () => { // también cuando inserta un icono la paleta
    const o = ta.dataset.gk ? G : sec(ta), k = ta.dataset.gk || ta.dataset.sk; if (/_en$/.test(k) && !ta.value) delete o[k]; else o[k] = ta.value; luego(false); }); });
  q.addEventListener('change', e => {
    const el = e.target, k = el.dataset.gk || el.dataset.sk; if (!k || /^(titulo|subtitulo|texto)/.test(k)) return;
    const o = el.dataset.gk ? G : sec(el); o[k] = val(el); if (k === 'margen') o[k] = Math.max(5, Math.min(40, o[k])); if (k === 'cuerpo') o[k] = Math.max(7, Math.min(16, o[k])); luego(true);
  });
  q.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const L = G.secciones, s = sec(b), i = L.indexOf(s);
    if (b.dataset.ga === 'pdf') return imprimeGuia();
    if (b.dataset.ga === 'add') { const n = guiaSec(q.querySelector('#gnueva').value); GU.abiertas.add(n.id); L.push(n); return luego(true); }
    if (b.dataset.sa === 'up' && i > 0) { L.splice(i - 1, 0, L.splice(i, 1)[0]); return luego(true); }
    if (b.dataset.sa === 'down') { L.splice(i + 1, 0, L.splice(i, 1)[0]); return luego(true); }
    if (b.dataset.sa === 'dup') { const c = { ...clone(s), id: regId() }; GU.abiertas.add(c.id); L.splice(i + 1, 0, c); return luego(true); }
    if (b.dataset.sa === 'del' && (!s.texto || confirm(`¿Quitar la sección «${s.titulo || GUIA_TIPOS[s.tipo]}» con su texto?`))) { L.splice(i, 1); return luego(true); }
  });
}
async function imprimeGuia() {
  const G = guia(); clearTimeout(GU.t); commit(); await document.fonts.ready;
  await imprimeA4(guiaPaginas(G, false).map((pg, i) => guiaPagHTML(G, pg, i)).join(''), 'Preparando el PDF de la guía…');
}
