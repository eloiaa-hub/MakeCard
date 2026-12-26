// Exportar en CMYK: qué cartas, tinta máxima y «solo lo que ha cambiado» desde una exportación anterior.
// P.exportes = últimas exportaciones: { f: fecha, i: idioma, n: cartas, q: qué, d: carpeta, aj: ajustes, c: { 'id-copia': 'contenido.número.imágenes' }, t: { id: título } }
// Cada una guarda el estado de todas las cartas ya exportadas hasta entonces, no solo el de las de esa vez.
const EXPORTES_MAX = 6;

// ---------- Huellas ----------
// La fecha y el tamaño del archivo de una pieza (iniciar.py) o la imagen incluida en el proyecto
function firmaPieza(nombre) {
  if (!nombre) return '';
  const lib = P.library[nombre]; return nombre + ':' + (!lib && ajustable(nombre) ? ajClave() : '') + (lib ? huellaTxt(lib.src) : regInfo(nombre)?.firma || '');
}
function piezasDeTexto(t) {
  return [...t.matchAll(/\[(?:(img|col):)?([^\]=]+)\]/gi)].map(m => m[1]?.toLowerCase() === 'col' ? iconoDeColeccion(m[2].trim()) : m[2].trim()).filter(n => n && assetByName(n));
}
// No se comparan las cartas ya dibujadas: cada navegador las dibuja un poco distintas
function huellaCarta(c, ci, firmas) {
  const r = resolveCard(c, ci), S = sizeOf(r), caras = [], piezas = new Set(); // el tema cambia el aspecto de los marcos y los símbolos
  r.faces.forEach((f, i) => {
    const d = faceDataOf(r, i), sin = { ...d, numero: d.numero ? '#' : '', posicion: d.posicion ? '#' : '' };
    caras.push(f.nodes.filter(n => n.visible).map(n => {
      const { id, name, locked, ...x } = n;
      if (n.type === 'image' || n.type === 'icon' && !n.glyph) piezas.add(fill(n.src, d));
      if (n.type === 'text') piezasDeTexto(fill(n.text, d)).forEach(p => piezas.add(p));
      return fill(JSON.stringify(Object.entries(x).sort((a, b) => a[0] < b[0] ? -1 : 1)), sin);
    }));
  });
  const firma = n => { if (!firmas.has(n)) firmas.set(n, firmaPieza(n)); return firmas.get(n); };
  return [huellaTxt(JSON.stringify([S.w, S.h, S.bleed || 0, temaDe(), caras])), huellaTxt([r.data.numero, r.data.posicion].join('|')), huellaTxt([...piezas].filter(Boolean).sort().map(firma).join('|'))].join('.');
}
function huellasCartas(lista) { const firmas = new Map(); return Object.fromEntries(lista.map(([c, ci]) => [`${c.id}-${ci}`, huellaCarta(c, ci, firmas)])); }
// Lo que afecta a todas las cartas a la vez
const ajustesExporte = () => { const A = ajustesControl(); return String(A.bajar ? A.tinta : 0); };

const EXP_QUE = { nueva: 'nueva', contenido: 'texto o diseño', imagen: 'imagen', numero: 'solo el número' };
function cambiosDesde(rec, lista) { // → [[carta, copia, qué ha cambiado]]
  const ahora = huellasCartas(lista);
  return lista.map(([c, ci]) => {
    const a = (rec.c[`${c.id}-${ci}`] || '').split('.'), b = ahora[`${c.id}-${ci}`].split('.');
    return [c, ci, !a[0] ? 'nueva' : a[0] !== b[0] ? 'contenido' : a[2] !== b[2] ? 'imagen' : a[1] !== b[1] ? 'numero' : ''];
  }).filter(x => x[2]);
}
const exportesDe = i => (P.exportes || []).filter(e => e.i === i).reverse(); // la más reciente primero
function sobranDesde(rec) { // cartas que se exportaron y ya no están: { título: copias }
  const hay = new Set(copyList(allCards()).map(([c, i]) => `${c.id}-${i}`)), r = {};
  Object.keys(rec.c).filter(k => !hay.has(k)).forEach(k => { const id = k.replace(/-\d+$/, ''), t = gnode(id) ? cardTitle(gnode(id)) : rec.t?.[id] || id; r[t] = (r[t] || 0) + 1; });
  return r;
}
// base = la exportación con la que se comparó; así, lo que se dejó sin exportar sigue saliendo como cambiado
function apuntaExporte({ i, lista, alc, carpeta, base, huellas }) {
  const hay = new Set(copyList(allCards()).map(([c, n]) => `${c.id}-${n}`)), c = Object.fromEntries(Object.entries({ ...(base || exportesDe(i)[0])?.c, ...huellas }).filter(([k]) => hay.has(k)));
  const col = alc && alc !== 'esc' && gnode(alc);
  P.exportes = [...(P.exportes || []), { f: Date.now(), i, n: lista.length, q: col ? col.props.nombre || 'Colección' : alc === 'esc' ? 'Solo escenario' : '', d: carpeta, aj: ajustesExporte(), c, t: Object.fromEntries(allCards().map(x => [x.id, cardTitle(x)])) }].slice(-EXPORTES_MAX);
  lastSnap = snapshot(); save(); // no es un paso de Deshacer
}
const fechaExporte = f => new Date(f).toLocaleString(INTERFAZ, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// ---------- Ventana ----------
function exportCMYK(alc) {
  if (!allCards().length) return modal('Exportar en CMYK', '<p>Aún no hay cartas.</p>');
  const fija = typeof alc === 'string', bi = hayIngles(), A = ajustesControl(), hayCol = P.nodes.some(n => n.kind === 'coleccion');
  const m = modal(fija && gnode(alc) ? `Exportar en CMYK «${gnode(alc).props.nombre || 'Colección'}»` : 'Exportar en CMYK', `<div class="cmyk">
    ${!fija && hayCol || bi ? `<div class="row">${fija || !hayCol ? '' : alcanceSelect('')}${bi ? `<select data-idi title="Idioma de los textos"><option value="es">En español</option><option value="en" ${IDIOMA === 'en' ? 'selected' : ''}>En inglés</option><option value="es,en">En los dos (dos carpetas)</option></select>` : ''}</div>` : ''}
    ${bi ? '<p class="suave" data-faltan></p>' : ''}
    <label class="prop"><input type="checkbox" data-bajar ${A.bajar ? 'checked' : ''}><span><b>Bajar la tinta a <input type="number" data-tinta min="200" max="400" step="10" value="${A.tinta}"> % como máximo</b><small>Pregunta el límite a tu imprenta: muchas piden entre 280 y 330 %. Solo cambia los archivos exportados; tus imágenes no se tocan.</small></span></label>
    <label class="prop" data-lsolo><input type="checkbox" data-solo><span><b>Exportar solo lo que ha cambiado</b><small data-desde></small></span></label>
    <div data-lista></div>
    <div class="row"><button class="primary" data-go></button></div></div>`);
  if (bi) { const n = traducciones().filter(t => t.est !== 'ok').length; if (n) m.querySelector('[data-faltan]').textContent = `Hay ${n} texto(s) sin traducir o con el español cambiado: los que faltan saldrían en español. Míralos en ⚠ Revisar → Inglés.`; }
  const q = s => m.querySelector(s), idis = () => (q('[data-idi]')?.value || IDIOMA).split(','), sel = () => fija ? alc : q('[data-alc]')?.value || '';
  const E = { num: true, base: {} }; // base: exportación elegida por idioma
  const baseDe = i => exportesDe(i).find(e => e.f === E.base[i]) || exportesDe(i)[0];
  const listaDe = i => { // copias que se exportan en ese idioma
    const todas = copyList(alcanceCards(sel())), b = baseDe(i); if (!q('[data-solo]').checked || !b) return todas;
    return enIdiomaLimpio(i, () => cambiosDesde(b, todas)).filter(x => E.num || x[2] !== 'numero');
  };
  const pinta = () => {
    const is = idis(), hay = is.every(i => baseDe(i)), solo = q('[data-solo]');
    solo.disabled = !hay; if (!hay) solo.checked = false; q('[data-lsolo]').classList.toggle('apagada', !hay);
    q('[data-desde]').innerHTML = !hay ? 'Disponible después de la primera exportación.' : is.length > 1 ? 'Se compara con la última exportación en cada idioma.' : `Desde la del <select data-base>${exportesDe(is[0]).map(e => `<option value="${e.f}" ${e === baseDe(is[0]) ? 'selected' : ''}>${esc(fechaExporte(e.f))} · ${e.q ? esc(e.q) + ' · ' : ''}${e.n} carta${e.n === 1 ? '' : 's'}</option>`).join('')}</select>`;
    let n = 0, html = '';
    for (const i of is) {
      n += listaDe(i).length; if (!solo.checked) continue;
      const b = baseDe(i), todos = enIdiomaLimpio(i, () => cambiosDesde(b, copyList(alcanceCards(sel())))), porCarta = new Map(), nb = numbering();
      todos.forEach(([c, ci, k]) => { if (!porCarta.has(c)) porCarta.set(c, { n: 0, k: new Set() }); const x = porCarta.get(c); x.n++; x.k.add(k); });
      const num = todos.filter(x => x[2] === 'numero').length, sob = Object.entries(sobranDesde(b));
      html += (is.length > 1 ? `<h4>${IDIOMAS[i]}</h4>` : '') + (b.aj !== ajustesExporte() ? '<p class="rv-aviso nav">⚠ Aquella vez se exportó con otro límite de tinta. Las cartas nuevas pueden notarse algo distintas de las que ya tienes.</p>' : '') +
        (todos.length ? `<ul class="expolista">${[...porCarta].map(([c, x]) => `<li class="${!E.num && x.k.size === 1 && x.k.has('numero') ? 'fuera' : ''}"><i class="dot" style="background:${KINDS[c.kind].color}"></i>nº ${esc((nb[c.id] || {}).rango || '—')} · <b>${esc(cardTitle(c))}</b>${x.n > 1 ? ` <small>${x.n} copias</small>` : ''} <span class="suave">${[...x.k].map(k => EXP_QUE[k]).join(', ')}</span></li>`).join('')}</ul>` : '<p>✔ No ha cambiado ninguna carta desde esa exportación.</p>') +
        (num ? `<label><input type="checkbox" data-num ${E.num ? 'checked' : ''}> Incluir las ${num} que solo cambian de número</label>` : '') +
        (sob.length ? `<p class="suave">Ya no están en el proyecto, retira las que tengas impresas: ${sob.map(([t, k]) => esc(t) + (k > 1 ? ` (${k} copias)` : '')).join(', ')}.</p>` : '');
    }
    q('[data-lista]').innerHTML = html;
    q('[data-go]').textContent = `⇩ Exportar ${n} carta${n === 1 ? '' : 's'}`; q('[data-go]').disabled = !n;
  };
  q('.cmyk').onchange = e => {
    const t = e.target, d = t.dataset;
    if (d.base != null) E.base[idis()[0]] = +t.value;
    if (d.num != null) E.num = t.checked;
    if (d.bajar != null || d.tinta != null) { const v = Math.round(+q('[data-tinta]').value) || 0, tinta = v >= 200 && v <= 400 ? v : CONTROL_DEF.tinta; q('[data-tinta]').value = tinta; if (tinta !== ajustesControl().tinta) REV.imprenta = null; P.control = { ...ajustesControl(), tinta, bajar: q('[data-bajar]').checked }; commit(); }
    pinta();
  };
  q('[data-go]').onclick = () => {
    const is = idis(), solo = q('[data-solo]').checked, trabajos = is.map(i => ({ i, lista: listaDe(i), base: solo ? baseDe(i) : null })).filter(t => t.lista.length);
    m.style.display = 'none'; exportCMYKde(sel(), trabajos, solo);
  };
  pinta();
}
// Como enIdioma, pero sin dejar números ni orden calculados en el otro idioma
const enIdiomaLimpio = (i, fn) => { if (i === IDIOMA) return fn(); invalidate(); try { return enIdioma(i, fn); } finally { invalidate(); } };

async function exportCMYKde(alc, trabajos, solo) {
  const col = alc && alc !== 'esc' && gnode(alc), antes = IDIOMA, hechos = [], A = ajustesControl(), varios = trabajos.length > 1;
  try {
    for (const { i, lista, base } of trabajos) {
      IDIOMA = i; invalidate();
      const huellas = huellasCartas(lista), zip = await printPackage(null, { lista }), ing = i === 'en' ? 'EN' : '';
      if (WEB) { download(zip, `paquete-impresion${ing ? '-EN' : ''}.zip`); apuntaExporte({ i, lista, alc, carpeta: '', base, huellas }); continue; }
      status(`Exportando en CMYK${varios ? ' · ' + IDIOMAS[i].toLowerCase() : ''}…`);
      const nombre = [col ? col.props.nombre || 'coleccion' : alc === 'esc' || ing ? 'escenario' : '', solo ? 'cambios' : '', ing].filter(Boolean).join('-');
      const r = await (await pide('api/exportar?' + new URLSearchParams({ pdf: 1, ...(nombre ? { nombre } : {}), tinta: A.tinta, bajar: A.bajar ? 1 : 0 }), { method: 'POST', body: zip })).json();
      hechos.push({ i, n: lista.length, ...r }); if (r.ok) apuntaExporte({ i, lista, alc, carpeta: r.nombre || '', base, huellas });
    }
    if (WEB) return modal('Paquete para CMYK descargado', `<p>Para el PDF de la imprenta en hojas A4 no hace falta nada de esto: usa ⇩ Exportar → PrintCard.</p><p>Si necesitas los TIFF, se ha descargado un paquete con las cartas elegidas. Para convertirlo:</p><ol><li><a href="https://github.com/eloiaa-hub/MakeCard/archive/refs/heads/main.zip">Descarga MakeCard</a> y descomprímelo.</li><li>Ejecuta <b>Instalar-librerias</b> (solo la primera vez).</li><li>Pon el paquete en esa carpeta y ejecuta:<pre>python exportar_cmyk.py paquete-impresion.zip --salida salida --pdf${A.bajar ? ` --tinta ${A.tinta} --bajar-tinta` : ''}</pre></li></ol><p class="suave">También puedes trabajar directamente con la versión descargada: ahí el botón CMYK lo hace todo.</p>`);
    const bien = hechos.every(r => r.ok); status(bien ? 'Exportación CMYK terminada' : 'Error al exportar');
    modal(bien ? 'Exportación CMYK terminada' : 'Error al exportar', hechos.map(r => `${r.ok ? `<p>${varios ? `<b>${IDIOMAS[r.i]}</b> ` : ''}<span>${r.n} carta${r.n === 1 ? '' : 's'} en:</span><br><b translate="no">${esc(r.carpeta)}</b></p>` : `<p>${esc(r.error)}</p>`}<pre>${esc(r.log || '')}</pre>`).join('') +
      (bien ? '<p class="suave">Las fuentes son las mismas que ves en pantalla. Guarda el proyecto para que recuerde esta exportación.</p><p>Para montarlas en hojas A4 para la imprenta, abre esa carpeta con <a href="printcard.html" target="printcard">PrintCard</a></p>' : ''));
  } catch (e) { console.error(e); status('Error al exportar'); modal('Error al exportar', esc(e.message)); }
  finally { IDIOMA = antes; invalidate(); }
}
