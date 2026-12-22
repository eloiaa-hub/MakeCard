// Pestaña «Registro»: hoja de registro de campaña genérica, A4 imprimible (PDF con «Guardar como PDF»).
// Se guarda en P.registro. La hoja se compone de secciones (Personajes, Diario, Escenarios, Caja, Bolsa de fichas)
// que se colocan solas: las de ancho completo ocupan las dos columnas; las de media hoja van en su columna (izq./dcha.).
// Todo lo que se escribe en la hoja (en pantalla) se guarda en P.registro.valores y sale en el PDF; si se deja vacío, la hoja sale en blanco para rellenar a mano.
const REG_A4 = { w: 210, h: 297 }, REG_GAP = 5;
const REG_FICHAS = '+1, 0, -1, -2, -3, -4, -5, -6, -7, -8, [sol], [ojo], [llave], [corona], [fallo], [exito]';
const REG_TIPOS = { personajes: 'Personajes', diario: 'Diario de notas', escenarios: 'Escenarios', caja: 'Caja de texto', bolsa: 'Bolsa de fichas', imagen: 'Imagen (libro abierto)' };
const REG_FONDO_CORTE = { arriba: 140, dcha: 160, abajo: 160, izq: 160 }; // imagen de fondo: el marco se conserva y el centro se estira (px de la imagen)
const regInfo = n => { if (!n) return null; const nn = normName(n), k = Object.keys(ASSET_INFO).find(k => normName(k) === nn); return k ? ASSET_INFO[k] : null; };
let REG_ID = 0;
const regId = () => 'rs' + Date.now().toString(36) + (REG_ID++);
const REG_FILAS = () => [
  { t: 'NOMBRE DEL JUGADOR', h: 1 }, { t: 'PERSONAJE', h: 1 }, { t: 'EXPERIENCIA DISPONIBLE', h: 1 },
  { t: 'SECUELAS', a: '(físicas)', b: '(mentales)', h: 1.3 }, { t: 'DEFECTOS OBTENIDOS', h: 3.6 }, { t: 'OBJETOS ESPECIALES', h: 3.6 }];
function regSeccion(tipo, o = {}) {
  const base = { id: regId(), tipo, pag: 1, ancho: 1, col: 'izq', alto: 60 };
  const por = {
    personajes: { titulo: 'PERSONAJES', ancho: 2, alto: 105, columnas: 4, filas: REG_FILAS() },
    diario: { titulo: 'Notas de campaña', col: 'dcha', alto: 127, interlineado: 7, anillas: true, margenRojo: true },
    escenarios: { titulo: 'Escenarios', alto: 110, lista: 'Prólogo\nEscenario I\nEscenario II\nEscenario III\nInterludio\nEscenario IV\nEscenario V\nEpílogo', casillas: true, notas: true, columnas: 1 },
    caja: { titulo: 'Notas', alto: 43, lineas: true, interlineado: 7 },
    imagen: { titulo: 'Libro', ancho: 2, alto: 127, imagen: '' },
    bolsa: { titulo: 'BOLSA DE FICHAS', ancho: 2, alto: 14, fichas: REG_FICHAS, mostrarFichas: true },
  };
  return Object.assign(base, por[tipo] || {}, o);
}
const REG_PRESETS = {
  basica: { nombre: 'Básica (1 página)', secs: () => [regSeccion('personajes'), regSeccion('escenarios', { alto: 127 }), regSeccion('diario'), regSeccion('bolsa', { transparente: true })] },
  dos: { nombre: 'Ampliada (2 páginas, diario en la 2ª)', secs: () => [regSeccion('personajes'), regSeccion('escenarios', { ancho: 2, alto: 127, columnas: 2 }), regSeccion('bolsa'),
    regSeccion('diario', { pag: 2, ancho: 2, alto: 134 })] },
};
function regDef() {
  return { titulo: 'Registro de campaña:', campana: '', fuenteTit: 'Teutonic', fuenteCamp: 'Teutonic', fuenteTxt: 'Crimson Pro', tinta: '#2a6f86', papel: true, fondo: '', fondoMarco: true, margen: 13,
    secciones: REG_PRESETS.basica.secs(), valores: {} };
}
function reg() {
  if (!P.registro || !Array.isArray(P.registro.secciones)) P.registro = regDef();
  const R = P.registro; R.valores = R.valores || {};
  return R;
}
const RG = { zoom: 0, abiertas: new Set(), t: null };
const regFont = f => FONTS[f] || (f ? `'${f}'` : 'serif');

// ---------- colocación ----------
function regLayout(R) {
  const m = +R.margen || 0, W = REG_A4.w - 2 * m, Hmax = REG_A4.h - m, half = (W - REG_GAP) / 2;
  const nPag = Math.max(1, ...R.secciones.map(s => +s.pag || 1));
  const pages = [];
  for (let p = 1; p <= nPag; p++) {
    const y0 = m + (p === 1 ? 15 : 0); // la 1ª página lleva la cabecera «Registro de campaña: …»
    let yL = y0, yR = y0; const boxes = [];
    R.secciones.filter(s => (+s.pag || 1) === p).forEach(s => {
      const h = Math.max(10, +s.alto || 40);
      if (s.pos) { boxes.push({ s, x: +s.pos.x, y: +s.pos.y, w: Math.max(20, +s.pos.w || half), h }); return; }
      if (+s.ancho === 2) { const y = Math.max(yL, yR); boxes.push({ s, x: m, y, w: W, h }); yL = yR = y + h + REG_GAP; }
      else if (s.col === 'dcha') { boxes.push({ s, x: m + half + REG_GAP, y: yR, w: half, h }); yR += h + REG_GAP; }
      else { boxes.push({ s, x: m, y: yL, w: half, h }); yL += h + REG_GAP; }
    });
    const fin = Math.max(yL - REG_GAP, yR - REG_GAP, ...boxes.filter(b => b.s.pos).map(b => b.y + b.h));
    pages.push({ boxes, sobra: Math.max(0, fin - Hmax), libre: Math.max(0, Math.min(Hmax - (yL - REG_GAP), Hmax - (yR - REG_GAP))) });
  }
  return pages;
}

// ---------- dibujo de la hoja ----------
// Zona rellenable: en pantalla es editable; en el PDF sale con lo escrito (o vacía)
function regCampo(R, k, ed, cls = '', estilo = '') {
  const v = R.valores[k] || '';
  return `<div class="rcampo ${cls}" data-rk="${esc(k)}"${ed ? ' contenteditable="plaintext-only" spellcheck="false"' : ''} style="font-family:${regFont(R.fuenteCamp)};color:${R.tinta};${estilo}">${esc(v)}</div>`;
}
function regFicha(tok) {
  const g = /^\[(\w+)\]$/.exec(tok);
  if (g) return GLYPHS[g[1]] ? `<span class="rfg" style="font-family:${FONTS.Iconos}">${GLYPHS[g[1]]}</span>` : assetByName(g[1]) ? `<img src="${assetByName(g[1])}">` : `<span class="rfn">${esc(g[1])}</span>`;
  return `<span class="rfn">${esc(tok.replace(/^-/, '−'))}</span>`;
}
function regSecHTML(R, b, ed) {
  const s = b.s, k = s.id, tit = esc(s.titulo || ''), F = regFont(R.fuenteTit), T = regFont(R.fuenteTxt), C = regFont(R.fuenteCamp);
  const box = (cls, inner, extra = '') => `<section class="rsec ${cls}${s.pos ? ' libre' : ''}${s.transparente ? ' transp' : ''}" data-sid="${s.id}" style="left:${b.x}mm;top:${b.y}mm;width:${b.w}mm;height:${b.h}mm;font-family:${T};${extra}">${inner}${ed ? '<div class="rmover" title="Arrastra para mover el bloque">✥</div><div class="rtam" title="Arrastra para agrandar o reducir"></div>' : ''}</section>`;
  if (s.tipo === 'imagen') { const img = assetByName(s.imagen); return box('rimgsec rimg', img ? '' : `<div class="hint">Falta la imagen «${esc(s.imagen || '')}»</div>`, img ? `background-image:url('${img}')` : ''); }
  if (s.tipo === 'personajes') {
    const n = Math.max(1, Math.min(8, +s.columnas || 4)), filas = s.filas || [], tot = filas.reduce((a, f) => a + (+f.h || 1), 0) || 1;
    const col = i => `<div class="rcol">${filas.map((f, j) => `<div class="rfila" style="flex:${+f.h || 1}">
        ${f.a || f.b ? `<div class="rsplit"><div><span class="rlbl">${esc(f.t)}</span><span class="rsub">${esc(f.a || '')}</span>${regCampo(R, `${k}.${i}.${j}a`, ed)}</div><div><span class="rsub">${esc(f.b || '')}</span>${regCampo(R, `${k}.${i}.${j}b`, ed)}</div></div>`
        : `<span class="rlbl">${esc(f.t)}</span>${regCampo(R, `${k}.${i}.${j}`, ed)}`}</div>`).join('')}</div>`;
    return box('rinv', `<div class="rcab" style="font-family:${F}">${tit}</div><div class="rcols">${Array.from({ length: n }, (_, i) => col(i)).join('')}</div>`);
  }
  if (s.tipo === 'diario') {
    const il = Math.max(4, +s.interlineado || 7), ancho = b.w / b.h > 1.0, img = assetByName(ancho ? s.imagenAncha : s.imagen) || assetByName(s.imagen);
    if (img) return box('rdiario rimg' + (ancho ? ' ancho' : ''), `<div class="rdtit" style="font-family:${C};color:${R.tinta}">${tit}</div>${regCampo(R, k, ed, 'rdtexto', `line-height:${il}mm;`)}`, `background-image:url('${img}')`);
    return box('rdiario' + (s.anillas ? ' anillas' : ''), `${s.anillas ? '<div class="ranillas"><i></i><i></i><i></i></div>' : ''}<div class="rdtit" style="font-family:${C};color:${R.tinta}">${tit}</div>
      ${regCampo(R, k, ed, 'rlineas' + (s.margenRojo ? ' margen' : ''), `line-height:${il}mm;background-size:100% ${il}mm;`)}`);
  }
  if (s.tipo === 'escenarios') {
    const items = String(s.lista || '').split('\n').filter(l => l.trim());
    const li = (l, i) => {
      const t = l.trim(), hd = t.startsWith('#'), sub = /^(>|\s{2,}|\t)/.test(l), nom = t.replace(/^[#>]\s*/, '');
      if (hd) return `<div class="resc rhd" style="font-family:${C};color:${R.tinta}">${esc(nom)}</div>`;
      return `<div class="resc${sub ? ' rsubesc' : ''}">${s.casillas ? '<span class="rcasilla"></span>' : ''}<div class="rescbox"><span style="font-family:${C};color:${R.tinta}">${esc(nom)}</span>${s.notas ? regCampo(R, `${k}.${i}`, ed, 'rescnota') : ''}</div></div>`;
    };
    // reparto: filas iguales; si no caben a tamaño normal, todo se reduce proporcionalmente
    const cols = +s.columnas === 2 ? 2 : 1, filas = Math.max(1, Math.ceil(items.length / cols)), alto = (s.notas ? 13 : 8.6), k = Math.max(0.45, Math.min(1, (b.h - 15) / (filas * alto)));
    return box('resce', `<div class="rdtit" style="font-family:${C};color:${R.tinta}">${tit}</div><div class="resclist" style="--k:${k.toFixed(3)};grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${filas},1fr)">${items.map(li).join('')}</div>`);
  }
  if (s.tipo === 'bolsa') {
    const toks = String(s.fichas || '').split(',').map(t => t.trim()).filter(Boolean);
    return box('rbolsa', `<div class="rctit" style="font-family:${F}">${tit}</div>${s.mostrarFichas ? `<div class="rfichas">${toks.map((t, i) => `<div class="rficha"><span class="rftok">${regFicha(t)}</span>${regCampo(R, `${k}.${i}`, ed, 'rfcant')}</div>`).join('')}</div>` : regCampo(R, k, ed, 'rlibre')}`);
  }
  // caja de texto
  const il = Math.max(4, +s.interlineado || 7);
  return box('rcaja', `<div class="rctit" style="font-family:${F}">${tit}</div>${regCampo(R, k, ed, 'rlibre' + (s.lineas ? ' rlineas gris' : ''), s.lineas ? `line-height:${il}mm;background-size:100% ${il}mm;` : '')}`);
}
// Papel de las hojas A4 (Registro y Guía): imagen de fondo con su marco, papel envejecido o blanco
const hojaClase = R => R.fondo && assetByName(R.fondo) ? 'confondo' : R.papel ? 'papel' : 'blanco';
function hojaFondo(R) {
  const fondo = R.fondo && assetByName(R.fondo), fi = fondo && regInfo(R.fondo), C = REG_FONDO_CORTE; if (!fondo) return '';
  const mmx = fi ? REG_A4.w / fi.w : 0; // mm por px de la imagen (el ancho de la imagen = ancho del A4)
  return `<div class="rfondo" style="${R.fondoMarco !== false && fi ? `border-style:solid;border-width:${C.arriba * mmx}mm ${C.dcha * mmx}mm ${C.abajo * mmx}mm ${C.izq * mmx}mm;border-image:url('${fondo}') ${C.arriba} ${C.dcha} ${C.abajo} ${C.izq} fill stretch;box-sizing:border-box` : `background-image:url('${fondo}');background-size:100% 100%`}"></div>`;
}
function regPageHTML(R, pg, i, ed) {
  const cab = i === 0 ? `<header class="rhead" style="left:${R.margen}mm;width:${REG_A4.w - 2 * R.margen}mm;top:${R.margen}mm;height:12.5mm"><span class="rtit" style="font-family:${regFont(R.fuenteTit)}">${esc(R.titulo || '')}</span>
    ${R.campana ? `<span class="rcamp" style="font-family:${regFont(R.fuenteCamp)};color:${R.tinta}">${esc(R.campana)}</span>` : regCampo(R, 'campana', ed, 'rcamp rcampo-l')}</header>` : '';
  return `<div class="rpage ${hojaClase(R)}">${hojaFondo(R)}${cab}${pg.boxes.map(b => regSecHTML(R, b, ed)).join('')}</div>`;
}

// ---------- pestaña ----------
function renderRegistro() {
  const R = reg(), host = $('#registro'); if (!host) return;
  const pages = regLayout(R), st = host.scrollTop;
  host.innerHTML = `<div class="rtools"><button data-rz="-">−</button><span>${Math.round(regZoom() * 100)} %</span><button data-rz="+">+</button><button data-rz="0" title="Ajustar al ancho">⤢</button>
    <span class="suave">Puedes escribir directamente en la hoja: lo escrito sale en el PDF. Déjalo vacío para una hoja en blanco.</span></div>
    <div class="rpages" style="zoom:${regZoom()}">${pages.map((pg, i) => `<div class="rpagewrap"><div class="rpagelbl">Página ${i + 1}${pg.sobra ? ` · <b class="rmal">no cabe: sobran ${Math.ceil(pg.sobra)} mm</b>` : ''}</div>${regPageHTML(R, pg, i, true)}</div>`).join('')}</div>`;
  host.scrollTop = st;
}
function regZoom() { if (RG.zoom) return RG.zoom; const h = $('#registro'); const w = h ? h.clientWidth - 40 : 800; return Math.max(0.3, Math.min(2, w / (REG_A4.w * 96 / 25.4))); }
function bindRegistro() {
  const host = $('#registro');
  host.addEventListener('input', e => {
    const c = e.target.closest('[data-rk]'); if (!c) return;
    const R = reg(), v = c.innerText.replace(/\n$/, '');
    if (v) R.valores[c.dataset.rk] = v; else delete R.valores[c.dataset.rk];
    clearTimeout(RG.t); RG.t = setTimeout(commit, 600);
  });
  host.addEventListener('click', e => {
    const z = e.target.closest('[data-rz]'); if (!z) return;
    const cur = regZoom(); RG.zoom = z.dataset.rz === '0' ? 0 : Math.max(0.3, Math.min(3, cur * (z.dataset.rz === '+' ? 1.15 : 1 / 1.15))); renderRegistro();
  });
  window.addEventListener('resize', () => { if (TAB === 'registro' && !RG.zoom) renderRegistro(); });
  // mover (✥) y cambiar el tamaño (esquina) de un bloque con el ratón; rejilla de 1 mm, sin salir del A4
  host.addEventListener('pointerdown', e => {
    const hd = e.target.closest('.rmover, .rtam'); if (!hd || e.button !== 0) return;
    const el = hd.closest('.rsec'), R = reg(), s = R.secciones.find(q => q.id === el.dataset.sid); if (!s) return;
    e.preventDefault(); hd.setPointerCapture(e.pointerId);
    const mmpx = 96 / 25.4 * regZoom(), x0 = Math.round(parseFloat(el.style.left)), y0 = Math.round(parseFloat(el.style.top)), w0 = Math.round(parseFloat(el.style.width)), h0 = Math.round(parseFloat(el.style.height));
    const mover = hd.classList.contains('rmover'), sx = e.clientX, sy = e.clientY; let x = x0, y = y0, w = w0, h = h0;
    el.classList.add('arrastrando');
    const mv = ev => {
      const dx = Math.round((ev.clientX - sx) / mmpx), dy = Math.round((ev.clientY - sy) / mmpx);
      if (mover) { x = Math.max(0, Math.min(REG_A4.w - w0, x0 + dx)); y = Math.max(0, Math.min(REG_A4.h - h0, y0 + dy)); el.style.left = x + 'mm'; el.style.top = y + 'mm'; }
      else { w = Math.max(20, Math.min(REG_A4.w - x0, w0 + dx)); h = Math.max(10, Math.min(REG_A4.h - y0, h0 + dy)); el.style.width = w + 'mm'; el.style.height = h + 'mm'; }
    };
    const up = () => {
      hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up);
      el.classList.remove('arrastrando');
      if (x === x0 && y === y0 && w === w0 && h === h0) { renderRegistro(); return; }
      s.pos = { x, y, w }; s.alto = h; commit(); renderRegistro(); renderInspector();
    };
    hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
  });
}
function regOpts(list, cur) { return list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`).join(''); }
function regSecPanel(s, i, n) {
  const ch = (k, l) => `<label class="rchk"><input type="checkbox" data-sk="${k}"${s[k] ? ' checked' : ''}> ${l}</label>`;
  const num = (k, l, min, max, step = 1) => `<label>${l} <input type="number" data-sk="${k}" value="${esc(s[k])}" min="${min}" max="${max}" step="${step}"></label>`;
  let extra = '';
  if (s.tipo === 'personajes') extra = `<div class="row">${num('columnas', 'Columnas', 1, 8)}</div><div class="rfilas">${(s.filas || []).map((f, j) => `<div class="rfilaed" data-fi="${j}">
      <input type="text" data-fk="t" value="${esc(f.t)}" title="Etiqueta"><input type="number" data-fk="h" value="${esc(f.h)}" min="0.3" max="10" step="0.1" title="Alto relativo de la fila">
      <input type="text" data-fk="a" value="${esc(f.a || '')}" placeholder="dividir: izq." title="Si escribes algo aquí o en la derecha, la fila se divide en dos (como SECUELAS)"><input type="text" data-fk="b" value="${esc(f.b || '')}" placeholder="dcha.">
      <button data-fa="up" title="Subir">▲</button><button data-fa="del" title="Quitar fila">✕</button></div>`).join('')}</div><div class="row"><button data-fa="add">+ Fila</button></div>
      <div class="hint">Alto = proporción de la fila. Escribe textos en «izq./dcha.» para dividir la fila en dos.</div>`;
  const pz = [['', '(dibujado)'], ...Object.keys(ASSETS).sort().map(a => [a, a])];
  const selImg = (k, l) => `<div class="field"><label>${l}</label><select data-sk="${k}" style="width:100%">${regOpts(pz.some(o => o[0] === s[k]) || !s[k] ? pz : [...pz, [s[k], s[k] + ' (no está en piezas)']], s[k] || '')}</select></div>`;
  if (s.tipo === 'imagen') extra = selImg('imagen', 'Imagen');
  if (s.tipo === 'diario') extra = selImg('imagen', 'Imagen del diario') + selImg('imagenAncha', 'Imagen del diario ancho (se usa cuando el bloque es más ancho que alto)') + `<div class="row">${num('interlineado', 'Interlineado (mm)', 4, 15, 0.5)}</div><div class="row">${ch('anillas', 'Anillas')}${ch('margenRojo', 'Margen rojo')}</div>`;
  if (s.tipo === 'escenarios') extra = `<div class="field"><label>Lista (una línea por escenario · «#» = encabezado sin casilla · «&gt;» = sangrado)</label><textarea data-sk="lista" rows="7">${esc(s.lista || '')}</textarea></div>
      <div class="row">${ch('casillas', 'Casillas')}${ch('notas', 'Línea para notas')}<label>Columnas <select data-sk="columnas">${regOpts([[1, '1'], [2, '2']], s.columnas || 1)}</select></label></div>`;
  if (s.tipo === 'caja') extra = `<div class="row">${ch('lineas', 'Con líneas')}${num('interlineado', 'Interlineado (mm)', 4, 15, 0.5)}</div>`;
  if (s.tipo === 'bolsa') extra = `<div class="row">${ch('mostrarFichas', 'Mostrar las fichas (si no, una línea en blanco)')}</div><div class="field"><label>Fichas (separadas por comas · iconos: [sol] [ojo] [llave] [corona] [fallo] [exito] o [nombre de pieza])</label><textarea data-sk="fichas" rows="3">${esc(s.fichas || '')}</textarea></div>`;
  if (s.tipo !== 'imagen' && s.tipo !== 'personajes') extra += `<div class="row">${ch('transparente', 'Fondo transparente')}</div>`;
  return `<details class="rsecpan" data-si="${i}"${RG.abiertas.has(s.id) ? ' open' : ''}><summary><b>${esc(REG_TIPOS[s.tipo] || s.tipo)}</b> · ${esc(s.titulo || '')} <span class="suave">(pág. ${s.pag || 1}${+s.ancho === 2 ? ', ancho completo' : s.col === 'dcha' ? ', dcha.' : ', izq.'})</span></summary>
    <div class="field"><label>Título</label><input type="text" data-sk="titulo" value="${esc(s.titulo || '')}" style="width:100%"></div>
    <div class="row"><label>Página <select data-sk="pag">${regOpts([[1, '1'], [2, '2'], [3, '3']], s.pag || 1)}</select></label>
      <label>Ancho <select data-sk="ancho">${regOpts([[2, 'Completo'], [1, 'Media hoja']], s.ancho || 1)}</select></label>
      ${+s.ancho === 2 ? '' : `<label>Columna <select data-sk="col">${regOpts([['izq', 'Izquierda'], ['dcha', 'Derecha']], s.col || 'izq')}</select></label>`}
      ${num('alto', 'Alto (mm)', 10, 290)}</div>
    ${s.pos ? `<div class="row"><label>X <input type="number" data-pk="x" value="${s.pos.x}" min="0" max="200"></label><label>Y <input type="number" data-pk="y" value="${s.pos.y}" min="0" max="290"></label><label>Ancho <input type="number" data-pk="w" value="${s.pos.w}" min="20" max="210"></label> mm</div>
      <div class="row"><button data-sa="auto" title="Deja de estar donde lo moviste y vuelve a colocarse solo en su columna">↺ Colocación automática</button></div>` : '<div class="hint">Mueve el bloque con ✥ y cambia su tamaño con la esquina de abajo a la derecha, directamente en la hoja.</div>'}
    ${extra}
    <div class="row"><button data-sa="up"${i ? '' : ' disabled'}>▲ Subir</button><button data-sa="down"${i < n - 1 ? '' : ' disabled'}>▼ Bajar</button><button data-sa="dup">⧉ Duplicar</button><button data-sa="del" class="danger">✕ Quitar</button></div>
  </details>`;
}
function renderRegistroPanel(p) {
  const R = reg(), pages = regLayout(R), fonts = Object.keys(FONTS).filter(f => !/^Iconos$/.test(f)).map(f => [f, f]);
  const piezas = [['', '(ninguna)'], ...Object.keys(ASSETS).sort().map(a => [a, a])];
  p.innerHTML = `<div id="regpan"><h3>Hoja de registro de campaña</h3>
    <div class="row"><button class="primary" data-ra="pdf" title="Abre la impresión: elige «Guardar como PDF». Tamaño A4, sin márgenes de impresora">🖨 Crear PDF A4</button><button data-ra="vaciar" title="Borra lo que se ha escrito en la hoja (no toca la estructura)">Vaciar lo escrito</button></div>
    ${pages.some(pg => pg.sobra) ? `<div class="hint rmal">⚠ ${pages.map((pg, i) => pg.sobra ? `La página ${i + 1} no cabe (sobran ${Math.ceil(pg.sobra)} mm): baja el alto de alguna sección o pásala a otra página.` : '').join(' ')}</div>` : ''}
    <div class="field"><label>Título fijo</label><input type="text" data-rg="titulo" value="${esc(R.titulo)}" style="width:100%"></div>
    <div class="field"><label>Nombre de la campaña (vacío = línea para escribirlo a mano)</label><input type="text" data-rg="campana" value="${esc(R.campana)}" style="width:100%"></div>
    <div class="row"><label>Títulos <select data-rg="fuenteTit">${regOpts(fonts, R.fuenteTit)}</select></label><label>Etiquetas <select data-rg="fuenteTxt">${regOpts(fonts, R.fuenteTxt)}</select></label></div>
    <div class="row"><label>Letra «a mano» <select data-rg="fuenteCamp">${regOpts(fonts, R.fuenteCamp)}</select></label><label>Tinta <input type="color" data-rg="tinta" value="${esc(R.tinta)}"></label></div>
    <div class="row"><label class="rchk"><input type="checkbox" data-rg="papel"${R.papel ? ' checked' : ''}> Papel envejecido (sin imagen de fondo)</label><label class="rchk"><input type="checkbox" data-rg="fondoMarco"${R.fondoMarco !== false ? ' checked' : ''} title="Conserva el marco del fondo sin deformarlo y estira solo el centro"> Fondo con marco</label><label>Margen (mm) <input type="number" data-rg="margen" value="${esc(R.margen)}" min="0" max="25"></label></div>
    <div class="field"><label>Imagen de fondo (pieza)</label><select data-rg="fondo" style="width:100%">${regOpts(piezas.some(o => o[0] === R.fondo) || !R.fondo ? piezas : [...piezas, [R.fondo, R.fondo + ' (no está en piezas)']], R.fondo)}</select></div>
    <h3>Secciones</h3>
    <div id="rsecs">${R.secciones.map((s, i) => regSecPanel(s, i, R.secciones.length)).join('')}</div>
    <div class="row"><select id="rnueva">${regOpts(Object.entries(REG_TIPOS), 'caja')}</select><button data-ra="add">+ Añadir sección</button></div>
    <div class="row"><select id="rpreset">${regOpts(Object.entries(REG_PRESETS).map(([k, v]) => [k, v.nombre]), 'basica')}</select><button data-ra="preset" title="Sustituye las secciones por las de la plantilla elegida">↺ Usar plantilla</button></div>
    <div class="hint">Las secciones de media hoja se apilan en su columna; las de ancho completo empiezan debajo de la columna más larga. ${pages.map((pg, i) => `Página ${i + 1}: quedan ${Math.floor(pg.libre)} mm libres.`).join(' ')}</div></div>`;
  bindRegistroPanel(p.firstElementChild, p);
}
function bindRegistroPanel(p, host) {
  const R = reg(), upd = (full) => { commit(); renderRegistro(); if (full) renderRegistroPanel(host); };
  const val = el => el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value;
  p.querySelectorAll('details.rsecpan').forEach(d => d.addEventListener('toggle', () => { const s = R.secciones[+d.dataset.si]; if (s) d.open ? RG.abiertas.add(s.id) : RG.abiertas.delete(s.id); }));
  p.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.rg) { R[el.dataset.rg] = val(el); return upd(el.tagName === 'SELECT' || el.type === 'checkbox' || el.dataset.rg === 'margen'); }
    const d = el.closest('[data-si]'); if (!d) return; const s = R.secciones[+d.dataset.si];
    if (el.dataset.pk && s.pos) { s.pos[el.dataset.pk] = +el.value; return upd(false); }
    if (el.dataset.sk) { s[el.dataset.sk] = val(el); return upd(el.tagName === 'SELECT' || el.type === 'checkbox' || el.dataset.sk === 'alto'); }
    const fi = el.closest('[data-fi]'); if (fi && el.dataset.fk) { const f = s.filas[+fi.dataset.fi]; f[el.dataset.fk] = el.type === 'number' ? +el.value : el.value; if (!f.a) delete f.a; if (!f.b) delete f.b; upd(false); }
  });
  p.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const ra = b.dataset.ra;
    if (ra === 'pdf') return printRegistro();
    if (ra === 'vaciar') { if (Object.keys(R.valores).length && !confirm('¿Borrar todo lo escrito en la hoja?')) return; R.valores = {}; return upd(false); }
    if (ra === 'add') { const s = regSeccion($('#rnueva').value); s.pag = Math.max(1, ...R.secciones.map(q => +q.pag || 1)); RG.abiertas.add(s.id); R.secciones.push(s); return upd(true); }
    if (ra === 'preset') { if (!confirm('¿Sustituir todas las secciones por las de la plantilla? (lo escrito se pierde)')) return; R.secciones = REG_PRESETS[$('#rpreset').value].secs(); R.valores = {}; return upd(true); }
    const d = b.closest('[data-si]'); if (!d) return; const i = +d.dataset.si, s = R.secciones[i];
    if (b.dataset.sa === 'up' && i) { R.secciones.splice(i - 1, 0, R.secciones.splice(i, 1)[0]); return upd(true); }
    if (b.dataset.sa === 'down') { R.secciones.splice(i + 1, 0, R.secciones.splice(i, 1)[0]); return upd(true); }
    if (b.dataset.sa === 'auto') { s.pos = null; return upd(true); }
    if (b.dataset.sa === 'dup') { const c = JSON.parse(JSON.stringify(s)); c.id = regId(); if (c.pos) c.pos.y = Math.min(REG_A4.h - c.alto, c.pos.y + 8); RG.abiertas.add(c.id); R.secciones.splice(i + 1, 0, c); return upd(true); }
    if (b.dataset.sa === 'del') { if (!confirm(`¿Quitar la sección «${s.titulo || REG_TIPOS[s.tipo]}»?`)) return; R.secciones.splice(i, 1); Object.keys(R.valores).forEach(k => { if (k === s.id || k.startsWith(s.id + '.')) delete R.valores[k]; }); return upd(true); }
    const fi = b.closest('[data-fi]');
    if (b.dataset.fa === 'add') { s.filas.push({ t: 'NUEVA FILA', h: 1 }); return upd(true); }
    if (fi && b.dataset.fa === 'up') { const j = +fi.dataset.fi; if (j) s.filas.splice(j - 1, 0, s.filas.splice(j, 1)[0]); return upd(true); }
    if (fi && b.dataset.fa === 'del') { s.filas.splice(+fi.dataset.fi, 1); return upd(true); }
  });
}
async function printRegistro() {
  const R = reg(), pages = regLayout(R);
  if (pages.some(pg => pg.sobra) && !confirm('Alguna página no cabe en el A4 y saldrá cortada. ¿Crear el PDF igualmente?')) return;
  await imprimeA4(pages.map((pg, i) => regPageHTML(R, pg, i, false)).join(''), 'Preparando el PDF del registro…');
}
async function imprimeA4(html, aviso) {
  const pa = $('#printarea'); pa.className = 'regPrint'; pa.innerHTML = html;
  $('#pagesize').textContent = '@page { size: 210mm 297mm; margin: 0 }';
  status(aviso);
  const urls = [...new Set([...pa.querySelectorAll('img')].map(i => i.src))];
  await Promise.race([Promise.all(urls.map(u => new Promise(ok => { const im = new Image(); im.onload = im.onerror = ok; im.src = u; }))), new Promise(ok => setTimeout(ok, 5000))]);
  await document.fonts.ready; status('');
  window.print();
  if (!window.QT_VENTANA) setTimeout(() => { pa.className = ''; }, 1000);
}
