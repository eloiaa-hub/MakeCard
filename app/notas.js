// Notas de partida: apuntes en cada carta mientras se prueba el escenario, y la lista «📝 Notas» con lo pendiente.
// En la carta: props.notas = [{ id, t: texto, tipo, f: fecha, hecho }] · generales del escenario: P.notas (igual)
const NOTA_TIPOS = { fuerte: 'Demasiado fuerte', debil: 'Demasiado débil', noentiende: 'No se entiende', errata: 'Errata', otra: 'Otra' };
const NOTAS = { hechas: false };
const notasDe = c => (c ? c.props.notas : P.notas) || [];
const pendientes = c => notasDe(c).filter(n => !n.hecho);
const todasNotas = () => [[null, notasDe(null)], ...allCards().map(c => [c, notasDe(c)])].flatMap(([c, L]) => L.map(n => ({ c, n })));
function ponNotas(c, L) {
  const o = c ? c.props : P; if (L.length) o.notas = L; else delete o.notas;
  commit(); pintaNotas();
}
function nuevaNota(c, tipo, t) { ponNotas(c, [...notasDe(c), { id: uid(), t: String(t || '').trim(), tipo, f: Date.now(), hecho: false }]); status(`Nota apuntada en ${c ? '«' + cardTitle(c) + '»' : 'el escenario'}`); }
const cambiaNota = (c, id, o) => ponNotas(c, notasDe(c).map(n => n.id === id ? { ...n, ...o } : n));
const quitaNota = (c, id) => ponNotas(c, notasDe(c).filter(n => n.id !== id));
// Número de pendientes en el botón de la barra y marca en las cartas de las pestañas
function pintaNotas() {
  const b = $('#btnNotas'); if (!b || MAQ) return; const n = todasNotas().filter(x => !x.n.hecho).length;
  b.innerHTML = `📝 Notas${n ? ` <b class="ncuenta">${n}</b>` : ''}`;
  document.querySelectorAll('#board .bcard').forEach(d => { const k = pendientes(gnode(d.dataset.id) || { props: {} }), v = d.querySelector('.bnota'); v?.remove(); if (k.length) d.insertAdjacentHTML('beforeend', `<span class="bnota" title="${esc(k.map(x => NOTA_TIPOS[x.tipo] + (x.t ? ': ' + x.t : '')).join('\n'))}">📝${k.length > 1 ? ' ' + k.length : ''}</span>`); });
}
const notaForm = (tipo, t = '') => `<div class="nform"><div class="ntipos">${Object.entries(NOTA_TIPOS).map(([k, l]) => `<button data-nt="${k}" class="${k === tipo ? 'on' : ''}">${l}</button>`).join('')}</div><div class="row"><input type="text" data-ntxt placeholder="Qué ha pasado o qué cambiarías (opcional)" value="${esc(t)}"><button data-nadd class="primary">Apuntar</button></div></div>`;
const notaLi = (c, n) => `<li data-nid="${n.id}" data-nc="${c?.id || ''}" class="${n.hecho ? 'hecha' : ''}"><label title="Márcala cuando la hayas resuelto"><input type="checkbox" data-nok ${n.hecho ? 'checked' : ''}> <b>${NOTA_TIPOS[n.tipo] || n.tipo}</b></label>${n.t ? ' ' + esc(n.t) : ''} <small>${new Date(n.f).toLocaleDateString(INTERFAZ, { day: 'numeric', month: 'short' })}</small> <button data-ndel title="Borrar la nota">✕</button></li>`;
// Formulario y lista comparten los clics; al apuntar o cambiar algo se vuelve a pintar con «repinta»
function bindNotas(box, carta, repinta) {
  const add = () => { const f = box.querySelector('.nform'), t = f.querySelector('[data-ntxt]').value.trim(), tipo = f.querySelector('.on').dataset.nt; if (tipo === 'otra' && !t) return f.querySelector('[data-ntxt]').focus(); nuevaNota(carta(), tipo, t); repinta(); };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'), li = e.target.closest('[data-nid]'), c = li && (li.dataset.nc ? gnode(li.dataset.nc) : null);
    if (b?.dataset.nt) box.querySelectorAll('[data-nt]').forEach(x => x.classList.toggle('on', x === b));
    if (b?.dataset.nadd != null) add();
    if (b?.dataset.ndel != null) { quitaNota(c, li.dataset.nid); repinta(); }
  });
  box.addEventListener('change', e => { if (e.target.dataset.nok == null) return; const li = e.target.closest('[data-nid]'); cambiaNota(li.dataset.nc ? gnode(li.dataset.nc) : null, li.dataset.nid, { hecho: e.target.checked }); repinta(); });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.ntxt != null) { e.preventDefault(); add(); } });
}
// En el panel de cada carta
function notasPanel(c, row) {
  const L = notasDe(c), d = row(`<details class="notas" ${pendientes(c).length ? 'open' : ''}><summary>📝 Notas de partida${L.length ? ` (${pendientes(c).length} pendiente${pendientes(c).length === 1 ? '' : 's'})` : ''}</summary>${L.length ? `<ul>${L.map(n => notaLi(c, n)).join('')}</ul>` : ''}${notaForm('fuerte')}</details>`);
  bindNotas(d, () => c, renderInspector);
}
// Ventana pequeña para apuntar sin salir de «Robar»
function notaRapida(id, fin) {
  const c = gnode(id); if (!c) return; const m = modal(`Nota en «${cardTitle(c)}»`, `<div class="notas">${notaForm('fuerte')}</div>`); m.querySelector('[data-ntxt]').focus();
  bindNotas(m.querySelector('.notas'), () => c, () => { m.style.display = 'none'; fin?.(); });
}
function abrirNotas() {
  const m = modal('Notas de partida', '<div class="notas" id="notasq"></div>'); m.querySelector('.mbox').classList.add('ancha'); const q = m.querySelector('#notasq');
  const pinta = () => {
    const T = todasNotas(), pend = T.filter(x => !x.n.hecho), ver = NOTAS.hechas ? T : pend, nb = numbering(), grupos = new Map(); ver.forEach(x => { if (!grupos.has(x.c)) grupos.set(x.c, []); grupos.get(x.c).push(x.n); });
    q.innerHTML = `<div class="row revctl"><b>${pend.length} pendiente${pend.length === 1 ? '' : 's'}</b><label><input type="checkbox" data-nver ${NOTAS.hechas ? 'checked' : ''}> Ver también las resueltas (${T.length - pend.length})</label><span class="crece"></span><button data-ncopia ${ver.length ? '' : 'disabled'} title="Copia la lista como texto">⧉ Copiar la lista</button></div>
      ${ver.length ? `<ul class="revlist">${[...grupos].map(([c, L]) => `<li>${c ? `<b><i class="dot" style="background:${KINDS[c.kind].color}"></i>nº ${esc((nb[c.id] || {}).rango || '—')} · ${esc(cardTitle(c))}</b> <button data-nir="${c.id}">✎ Abrir la carta</button>` : '<b>Todo el escenario</b>'}<ul>${L.map(n => notaLi(c, n)).join('')}</ul></li>`).join('')}</ul>` : '<p>No hay notas pendientes. Apúntalas desde el panel de cada carta o con 📝 mientras pruebas en 🎴 Robar.</p>'}
      <h4>Nota para todo el escenario</h4>${notaForm('otra')}`;
  };
  bindNotas(q, () => null, pinta);
  q.addEventListener('change', e => { if (e.target.dataset.nver != null) { NOTAS.hechas = e.target.checked; pinta(); } });
  q.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (b?.dataset.nir) { m.style.display = 'none'; openCardEditor(b.dataset.nir); }
    if (b?.dataset.ncopia != null) {
      const nb = numbering(), t = todasNotas().filter(x => NOTAS.hechas || !x.n.hecho).map(({ c, n }) => `${n.hecho ? '[x]' : '[ ]'} ${c ? `nº ${(nb[c.id] || {}).rango || '—'} ${cardTitle(c)}` : 'Escenario'}: ${NOTA_TIPOS[n.tipo]}${n.t ? '. ' + n.t : ''}`).join('\n');
      try { await navigator.clipboard.writeText(t); b.textContent = '✔ Copiada'; } catch (x) { modal('Lista de notas', `<textarea rows="16" style="width:100%">${esc(t)}</textarea>`); }
    }
  });
  pinta();
}
