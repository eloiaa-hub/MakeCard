// «⇄ Comparar»: qué cartas y textos cambian entre dos versiones de un proyecto. Solo mira: no cambia ninguna.
const CMP = { a: '', b: '*', arch: {}, r: null }; // '*' = lo que está abierto · 'p:…' proyectos/ · 'c:…' copias · 'f:…' otro archivo

// Hace algo con otro proyecto y vuelve al de la pantalla
function conProyecto(p, fn) { const mio = P; P = p; registraPropios(); invalidate(); try { return enIdioma('es', fn); } finally { P = mio; registraPropios(); invalidate(); } }
function preparaProyecto(o) { // como al abrirlo
  if (!esProyecto(o)) throw new Error('Ese archivo no es un proyecto de EscCard.');
  if (esDeHeroes(o) !== HERO) throw new Error('Es un proyecto del otro programa.');
  return conProyecto(o, () => { P.library = P.library || {}; P.view = P.view || { x: 40, y: 40, z: 0.8 }; ensureTipos(); limpiaCopias(); board('mapa'); board('avance'); ensureGroups(true); return P; });
}
async function cmpLee(v) {
  if (v === '*') return preparaProyecto(clone(sinCopia(P)));
  if (v.startsWith('f:')) return preparaProyecto(clone(CMP.arch[v]));
  const r = await pide((v[0] === 'c' ? 'proyectos/copias/' : 'proyectos/') + encodeURIComponent(v.slice(2)), { cache: 'no-store' }); if (!r.ok) throw new Error('No se puede leer ese archivo.');
  return preparaProyecto(await r.json());
}
// Lo que se compara de cada carta
const cmpFichas = p => conProyecto(p, () => {
  const nb = numbering();
  return allCards().map(c => {
    const d = {}; for (const [k, v] of Object.entries(c.props.data || {})) if (!k.startsWith('_') && v != null && typeof v !== 'object' && String(v) !== '' && k !== 'copias') d[k] = String(v);
    if (c.kind === 'referencia') ['copyright', 'icono'].forEach(k => { if (c.props[k]) d['#' + k] = String(c.props[k]); });
    return { c, id: c.id, kind: c.kind, color: KINDS[c.kind].color, tipo: CARD_TYPES[c.kind].label, titulo: cardTitle(c), num: nb[c.id]?.rango || '', col: colOf(c)?.props.nombre || '', copias: copiasDe(c), d, en: c.props.en || {}, maq: c.props.maq?.faces || null, pl: nombrePl(tipoIdDe(c)) };
  });
});
// Empareja las cartas: por su identificador y, si no, por tipo, título y colección
function cmpPares(A, B) {
  const pares = [], libreA = new Set(A), libreB = new Set(B), t = x => normName(x.titulo);
  const pasa = (clave, vale = () => true) => { const m = new Map(); libreB.forEach(b => { const k = clave(b); if (!m.has(k)) m.set(k, []); m.get(k).push(b); }); [...libreA].forEach(a => { const l = m.get(clave(a)) || [], i = l.findIndex(b => vale(a, b)); if (i < 0) return; const b = l.splice(i, 1)[0]; pares.push([a, b]); libreA.delete(a); libreB.delete(b); }); };
  pasa(x => x.id, (a, b) => a.kind === b.kind || t(a) === t(b));
  pasa(x => [x.kind, t(x), x.col].join('|')); pasa(x => [x.kind, t(x)].join('|')); pasa(t);
  return { pares, quitadas: [...libreA], nuevas: [...libreB] };
}
const CMP_REF = { '#copyright': 'Copyright', '#icono': 'Icono del escenario' };
function cmpCarta(a, b) { // con el proyecto de «después» puesto: → { campos: [[nombre, antes, después]], diseno, numero }
  const cmpCampo = k => CMP_REF[k] || lblCampo(k, b.kind), campos = [], pon = (n, x, y) => { if (String(x) !== String(y)) campos.push([n, String(x), String(y)]); };
  pon('Tipo de carta', a.tipo, b.tipo);
  [...new Set([...Object.keys(a.d), ...Object.keys(b.d)])].forEach(k => pon(cmpCampo(k), a.d[k] || '', b.d[k] || ''));
  [...new Set([...Object.keys(a.en), ...Object.keys(b.en)])].forEach(k => pon(cmpCampo(k) + ' (inglés)', a.en[k] || '', b.en[k] || ''));
  pon('Copias', a.copias, b.copias); pon('Colección', a.col, b.col); pon('Plantilla', a.pl, b.pl);
  return { campos, diseno: !igualCapas(a.maq, b.maq), numero: a.num !== b.num };
}
function cmpGuia(ga, gb) {
  const out = [], txt = o => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => /^(titulo|subtitulo|texto)(_en)?$/.test(k) && v)), T = { titulo: 'Título', subtitulo: 'Subtítulo', texto: 'Texto' };
  const mira = (nombre, a, b) => { const x = txt(a), y = txt(b), cs = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(k => (x[k] || '') !== (y[k] || '')).map(k => [T[k.replace('_en', '')] + (/_en$/.test(k) ? ' (inglés)' : ''), x[k] || '', y[k] || '']); if (cs.length) out.push({ nombre, campos: cs }); };
  const A = [...(ga?.secciones || [])], B = [...(gb?.secciones || [])]; mira('Portada de la guía', ga, gb);
  const usadas = new Set(), par = b => A.find(a => !usadas.has(a) && a.id === b.id) || A.find(a => !usadas.has(a) && !B.some(x => x.id === a.id) && a.titulo && a.titulo === b.titulo);
  B.forEach(b => { const a = par(b); if (a) usadas.add(a); mira((b.titulo || 'Sección sin título') + (a ? '' : ' (nueva)'), a, b); });
  A.filter(a => !usadas.has(a)).forEach(a => mira((a.titulo || 'Sección sin título') + ' (quitada)', a, null));
  return out;
}
const cmpCaminos = p => conProyecto(p, () => { const s = new Set(); (P.mapa?.edges || []).forEach(e => { const a = gnode(e.from), b = gnode(e.to); if (!a || !b) return; const n = [cardTitle(a), cardTitle(b)]; s.add(e.both ? n.sort().join(' ↔ ') : n.join(' → ')); }); return s; });
function compara(pa, pb) {
  const { pares, quitadas, nuevas } = cmpPares(cmpFichas(pa), cmpFichas(pb)), cambian = [], numero = []; let iguales = 0;
  conProyecto(pb, () => pares.forEach(([a, b]) => { const x = cmpCarta(a, b); if (x.campos.length || x.diseno) cambian.push({ a, b, ...x }); else if (x.numero) numero.push([a, b]); else iguales++; }));
  const plant = Object.keys(pb.tipos || {}).filter(id => pa.tipos?.[id] && revPl(pa.tipos[id].props) !== revPl(pb.tipos[id].props) && conProyecto(pb, () => cartasDePl(id).length)).map(id => pb.tipos[id].props.name);
  const ca = cmpCaminos(pa), cb = cmpCaminos(pb), limpia = r => JSON.stringify(canon(r || {}));
  return { pa, pb, cambian, numero, iguales, quitadas, nuevas, plant, guia: cmpGuia(pa.guia, pb.guia), registro: limpia(pa.registro) !== limpia(pb.registro), tema: pa.tema !== pb.tema, masCam: [...cb].filter(x => !ca.has(x)), menosCam: [...ca].filter(x => !cb.has(x)) };
}
// Diferencia palabra a palabra: lo quitado tachado y lo nuevo marcado; los trozos largos iguales se resumen
function cmpTexto(a, b) {
  const X = a.split(/(\s+)/), Y = b.split(/(\s+)/), n = X.length, m = Y.length;
  if (n * m > 6e6) return `<del>${esc(a)}</del> <ins>${esc(b)}</ins>`;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = X[i] === Y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0; const pon = (t, s) => { const u = out[out.length - 1]; if (u?.[0] === t) u[1] += s; else out.push([t, s]); };
  while (i < n || j < m) { if (i < n && j < m && X[i] === Y[j]) { pon('', X[i]); i++; j++; } else if (j >= m || i < n && L[i + 1][j] >= L[i][j + 1]) pon('del', X[i++]); else pon('ins', Y[j++]); }
  return out.map(([t, s], q) => t ? `<${t}>${esc(s)}</${t}>` : esc(s.length > 200 ? (q ? s.slice(0, 70) : '') + ' … ' + (q < out.length - 1 ? s.slice(-70) : '') : s)).join('');
}

const cmpCampos = cs => cs.map(([n, x, y]) => `<div><span class="campo">${esc(n)}</span> <div class="cmptxt" translate="no">${!x ? `<ins>${esc(y)}</ins>` : !y ? `<del>${esc(x)}</del>` : cmpTexto(x, y)}</div></div>`).join('');
function cmpHTML(R) {
  const lin = f => `<div class="cmpc" style="--c:${f.color}"><b translate="no">${esc(f.titulo)}</b> <small class="suave">${esc(f.tipo)}${f.num ? ` · nº ${esc(f.num)}` : ''}</small>`;
  const sec = (t, n, html, abierta) => n ? `<details ${abierta ? 'open' : ''}><summary>${t} (${n})</summary>${html()}</details>` : '';
  const nada = !(R.cambian.length + R.nuevas.length + R.quitadas.length + R.guia.length + R.numero.length + R.plant.length + R.masCam.length + R.menosCam.length) && !R.registro && !R.tema;
  return (nada ? '<p>✔ Las dos versiones son iguales.</p>' : `<p class="suave">Lo que se ha quitado sale <del>tachado</del> y lo nuevo, <ins>marcado</ins>. ${R.iguales} cartas son iguales.</p>`) +
    sec('Cartas que cambian', R.cambian.length, () => R.cambian.map((x, i) => `${lin(x.b)}${cmpCampos(x.campos)}${x.diseno ? '<div class="campo">Cambian los ajustes de capas de esta carta.</div>' : ''}<div class="row"><button data-dos="${i}">Ver las dos cartas</button></div><div class="plpar" hidden></div></div>`).join(''), true) +
    sec('Cartas nuevas', R.nuevas.length, () => R.nuevas.map(f => lin(f) + '</div>').join(''), true) +
    sec('Cartas quitadas', R.quitadas.length, () => R.quitadas.map(f => lin(f) + '</div>').join(''), true) +
    sec('Textos de la guía', R.guia.length, () => R.guia.map(g => `<div class="cmpc"><b translate="no">${esc(g.nombre)}</b>${cmpCampos(g.campos)}</div>`).join('')) +
    sec('Caminos entre lugares', R.masCam.length + R.menosCam.length, () => `<div class="cmpc" translate="no">${R.menosCam.map(x => `<div><del>${esc(x)}</del></div>`).join('')}${R.masCam.map(x => `<div><ins>${esc(x)}</ins></div>`).join('')}</div>`) +
    sec('Plantillas con otro diseño', R.plant.length, () => `<div class="cmpc" translate="no">${R.plant.map(esc).join(', ')}</div>`) +
    sec('Solo cambia el número', R.numero.length, () => `<div class="cmpc" translate="no">${R.numero.map(([a, b]) => `<div>${esc(b.titulo)}: ${esc(a.num || '—')} → ${esc(b.num || '—')}</div>`).join('')}</div>`) +
    (R.tema ? '<p class="suave">También cambia el tema de las cartas.</p>' : '') +
    (R.registro ? '<p class="suave">También cambia la hoja de registro.</p>' : '');
}
function cmpCaras(p, f, pre) {
  return conProyecto({ ...p, tema: P.tema }, () => { // con el tema de la pantalla, que ya está preparado
    const r = resolveCard(f.c), S = sizeOf(r), w = S.w > S.h ? 235 : 175, k = w / S.w; return r.faces.map((x, i) => x.nodes.length ? `<div class="plcara" style="width:${w}px;height:${Math.round(S.h * k)}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:scale(${k});transform-origin:0 0;pointer-events:none">${cardHTML(r, i).replaceAll('data-id="', `data-id="${pre}${i}_`)}</div></div>` : '').join(''); });
}
async function abrirComparar() {
  let ps = [], cs = [];
  if (SERVER) try { [ps, cs] = await Promise.all(['', '?copias=1'].map(async q => soloMios(await (await pide('api/proyectos' + q)).json()))); } catch (e) {}
  const op = (v, t, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''} ${v === '*' ? '' : 'translate="no"'}>${esc(t)}</option>`, corto = a => a.replace(/(\.makecard)?\.json$/, '');
  const ops = cur => `<option value="">Elige una versión…</option>${op('*', 'Lo que tengo abierto', cur)}${ps.length ? `<optgroup label="Proyectos">${ps.map(p => op('p:' + p, corto(p), cur)).join('')}</optgroup>` : ''}${cs.length ? `<optgroup label="Copias de seguridad">${cs.map(p => op('c:' + p, corto(p), cur)).join('')}</optgroup>` : ''}${Object.keys(CMP.arch).map(v => op(v, corto(v.slice(2)), cur)).join('')}<option value="+">Otro archivo…</option>`;
  CMP.b = '*'; const suyo = deArchivo()?.archivo; CMP.a = ps.includes(suyo) ? 'p:' + suyo : '';
  const m = modal('Comparar dos versiones', `<div class="cmpcab"><label>Antes<select data-v="a"></select></label><label>Después<select data-v="b"></select></label></div><div class="cmp"></div>`), d = m.querySelector('.cmp'); m.querySelector('.mbox').classList.add('plancha');
  const sel = () => m.querySelectorAll('[data-v]').forEach(s => { s.innerHTML = ops(CMP[s.dataset.v]); });
  let turno = 0;
  const pinta = async () => {
    sel(); const yo = ++turno; CMP.r = null; if (!CMP.a || !CMP.b) { d.innerHTML = '<p class="suave">Elige las dos versiones. No se cambia ninguna.</p>'; return; }
    d.innerHTML = '<p>Comparando…</p>';
    try { const [a, b] = await Promise.all([cmpLee(CMP.a), cmpLee(CMP.b)]); if (yo !== turno) return; CMP.r = compara(a, b); d.innerHTML = cmpHTML(CMP.r); }
    catch (e) { if (yo === turno) d.innerHTML = `<p class="rv-aviso">⚠ ${esc(e.message)}</p>`; }
  };
  m.querySelector('.cmpcab').onchange = e => {
    const k = e.target.dataset.v, v = e.target.value; if (v !== '+') { CMP[k] = v; return pinta(); }
    sel(); pickFiles('.json', false, async ([f]) => { if (!f) return; let o; try { o = JSON.parse(await f.text()); } catch (x) { d.innerHTML = '<p class="rv-aviso">⚠ Ese archivo no es un proyecto.</p>'; return; } CMP.arch['f:' + f.name] = o; CMP[k] = 'f:' + f.name; pinta(); });
  };
  d.onclick = e => {
    const b = e.target.closest('[data-dos]'); if (!b) return; const box = b.parentElement.nextElementSibling, x = CMP.r.cambian[+b.dataset.dos];
    box.hidden = !box.hidden; b.textContent = box.hidden ? 'Ver las dos cartas' : 'Ocultar las cartas'; if (box.hidden || box.innerHTML) return;
    box.innerHTML = `<div><h4>Antes</h4><div class="plcaras">${cmpCaras(CMP.r.pa, x.a, 'ca')}</div></div><div><h4>Después</h4><div class="plcaras">${cmpCaras(CMP.r.pb, x.b, 'cb')}</div></div>`; ajusta(box);
  };
  pinta();
}
