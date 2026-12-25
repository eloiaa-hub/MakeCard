// «🎴 Robar»: baraja el mazo de escenario del escenario y roba cartas en pantalla, para probarlo sin imprimir.
// La partida no se guarda; solo se recuerda en el proyecto qué cartas se ponen aparte (P.robar.aparte).
const MAZO_KINDS = ['peligro', 'adversario', 'adversario_unico'];
const RB = { alcance: '', inv: 2, mazo: [], actual: [], juego: [], descarte: [], barajados: 0, abierto: false };
const robarAparte = () => new Set(P.robar?.aparte || []);
const cartasMazo = () => alcanceCards(RB.alcance).filter(c => MAZO_KINDS.includes(c.kind));
function barajar(a) { // Fisher–Yates con azar del sistema
  for (let i = a.length - 1; i > 0; i--) { const r = new Uint32Array(1); do crypto.getRandomValues(r); while (r[0] >= 4294967296 - 4294967296 % (i + 1)); const j = r[0] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function robarEmpezar() {
  const ap = robarAparte();
  RB.mazo = barajar(copyList(cartasMazo().filter(c => !ap.has(c.id))).map(([c, i]) => ({ id: c.id, i, k: c.id + '-' + i })));
  RB.actual = []; RB.juego = []; RB.descarte = []; RB.barajados = 0;
}
// Lo robado antes se coloca solo: los Peligros al descarte y los Adversarios en juego
function robarRecoge() { RB.actual.forEach(e => (gnode(e.id)?.kind === 'peligro' ? RB.descarte : RB.juego).push(e)); RB.actual = []; }
function robarCartas(n) {
  robarRecoge();
  for (let j = 0; j < n; j++) {
    if (!RB.mazo.length && RB.descarte.length) { RB.mazo = barajar(RB.descarte); RB.descarte = []; RB.barajados++; }
    if (!RB.mazo.length) break;
    RB.actual.push(RB.mazo.pop());
  }
  renderRobar();
}
function robarMueve(k, a) {
  let e = null;
  for (const z of ['actual', 'juego', 'descarte']) { const i = RB[z].findIndex(x => x.k === k); if (i >= 0) e = RB[z].splice(i, 1)[0]; }
  if (!e) return;
  if (a === 'descarte') RB.descarte.push(e);
  if (a === 'juego') RB.juego.push(e);
  if (a === 'arriba') RB.mazo.push(e);
  if (a === 'mazo') { RB.mazo.push(e); barajar(RB.mazo); }
  renderRobar();
}
function openRobar(alc) {
  if (typeof alc === 'string') RB.alcance = alc;
  if (RB.alcance && RB.alcance !== 'esc' && !gnode(RB.alcance)) RB.alcance = '';
  robarEmpezar(); $('#robar').style.display = 'flex'; document.activeElement?.blur?.(); renderRobar();
}
const cierraRobar = () => { $('#robar').style.display = 'none'; $('#robar').innerHTML = ''; };
// Una cara recortada por la línea de corte, de «alto» px (las apaisadas ocupan lo mismo a lo ancho)
function robarCara(id, i, alto, cara = 0) {
  const r = resolveCard(gnode(id), i), S = sizeOf(r), b = S.bleed || 0, w = S.w - 2 * b, h = S.h - 2 * b, k = alto / Math.max(w, h);
  return `<div class="rbcara" style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"><div class="card" style="width:${S.w}px;height:${S.h}px;transform:translate(${-b * k}px,${-b * k}px) scale(${k});transform-origin:0 0">${cardHTML(r, cara)}</div></div>`;
}
function renderRobar() {
  const box = $('#robar'); if (box.style.display === 'none') return;
  const cs = cartasMazo(), ap = robarAparte(), vivo = e => gnode(e.id); // por si se borró alguna carta
  ['mazo', 'actual', 'juego', 'descarte'].forEach(z => { RB[z] = RB[z].filter(vivo); });
  const n = RB.mazo.length, enem = RB.mazo.filter(e => gnode(e.id).kind !== 'peligro').length, p = n ? Math.round(enem / n * 100) : 0;
  const ficha = (e, zona) => { const c = gnode(e.id), T = c.kind === 'peligro'; return `<figure data-k="${e.k}" class="rbf">${zona === 'actual' ? robarCara(e.id, e.i, RB.actual.length > 2 ? 380 : 470) : robarCara(e.id, e.i, 175)}<figcaption>${zona === 'actual' ? '' : `<b>${esc(cardTitle(c))}</b>`}<span>${zona !== 'descarte' ? '<button data-a="descarte" title="La pone en el descarte">Descartar</button>' : ''}${zona !== 'juego' ? `<button data-a="juego" title="${T ? 'Para los Peligros que se quedan en la zona de amenaza o en un lugar' : 'La deja en juego'}">En juego</button>` : ''}<button data-a="mazo" title="La devuelve al mazo y lo baraja">Al mazo</button><button data-a="nota" title="Apunta algo sobre esta carta para corregirlo después">📝${pendientes(c).length ? ' ' + pendientes(c).length : ''}</button>${zona === 'actual' ? '<button data-a="editar" title="Abre la carta para cambiarla">✎ Editar</button>' : ''}</span></figcaption></figure>`; };
  const tr = RB.mazo[n - 1], dorso = tr || RB.actual[0] || RB.juego[0] || RB.descarte[0];
  box.innerHTML = `<div class="hbar"><b>Robar cartas de prueba</b>${alcanceSelect(RB.alcance)}
      <button data-b="uno" class="primario" ${n || RB.descarte.length ? '' : 'disabled'} title="Barra espaciadora">Robar 1</button>
      <button data-b="todos" ${n || RB.descarte.length ? '' : 'disabled'} title="Una carta por jugador">Una por jugador: robar ${RB.inv}</button>
      <label>Jugadores <select data-inv>${[1, 2, 3, 4].map(x => `<option ${x === RB.inv ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <span class="crece"></span><button data-b="nuevo" title="Recoge todas las cartas y baraja otra vez">🔀 Empezar de nuevo</button><button data-b="cerrar">✕ Cerrar</button></div>
    ${!cs.length ? '<p class="rbvacio">No hay Adversarios ni Peligros aquí. Añádelos en sus pestañas o elige otra colección.</p>' : `<div class="rbmesa">
    <aside>
      <h3>Mazo <small>${n}</small></h3>
      <div class="rbpila" data-b="uno" title="Clic para robar una carta">${n ? robarCara(dorso.id, 0, 215, 1) : '<div class="rbhueco">Vacío</div>'}</div>
      <p class="suave">${n ? `Quedan ${enem} de Adversario y ${n - enem} de Peligro. La próxima es un Adversario con un ${p} % de probabilidad.` : RB.descarte.length ? 'Al robar se baraja el descarte y vuelve a ser el mazo.' : 'No quedan cartas.'}${RB.barajados ? ` Descarte barajado ${RB.barajados} ${RB.barajados > 1 ? 'veces' : 'vez'}.` : ''}</p>
      <details ${RB.abierto ? 'open' : ''}><summary>Qué cartas van en el mazo</summary><p class="suave">Quita las que se ponen aparte al preparar. Se guarda con el proyecto y empieza de nuevo.</p>${cs.map(c => `<label class="rbap"><input type="checkbox" data-ap="${c.id}" ${ap.has(c.id) ? '' : 'checked'}> <i class="dot" style="background:${KINDS[c.kind].color}"></i>${esc(cardTitle(c))}${copiasDe(c) > 1 ? ` <small>×${copiasDe(c)}</small>` : ''}</label>`).join('')}</details>
    </aside>
    <main>
      <section class="rbactual">${RB.actual.length ? RB.actual.map(e => ficha(e, 'actual')).join('') : '<p class="rbvacio">Pulsa el mazo o la barra espaciadora para robar.</p>'}</section>
      ${RB.juego.length ? `<h3>En juego <small>${RB.juego.length}</small></h3><section>${RB.juego.map(e => ficha(e, 'juego')).join('')}</section>` : ''}
      ${RB.descarte.length ? `<h3>Descarte <small>${RB.descarte.length}</small></h3><section>${[...RB.descarte].reverse().map(e => ficha(e, 'descarte')).join('')}</section>` : ''}
    </main></div>`}`;
  box.querySelectorAll('.card').forEach(autofit);
}
function bindRobar() {
  const box = $('#robar');
  $('#btnRobar').onclick = () => openRobar();
  box.onclick = e => {
    const b = e.target.closest('[data-b]')?.dataset.b, a = e.target.closest('[data-a]')?.dataset.a, k = e.target.closest('[data-k]')?.dataset.k;
    if (b && e.target.closest('button')) e.target.closest('button').blur();
    if (b === 'uno') robarCartas(1); if (b === 'todos') robarCartas(RB.inv); if (b === 'cerrar') cierraRobar();
    if (b === 'nuevo') { robarEmpezar(); renderRobar(); }
    if (a === 'nota') return notaRapida([...RB.actual, ...RB.juego, ...RB.descarte].find(x => x.k === k)?.id, renderRobar);
    if (a === 'editar') { const id = [...RB.actual].find(x => x.k === k)?.id; cierraRobar(); if (id) openCardEditor(id); } else if (a) robarMueve(k, a);
  };
  box.onchange = e => {
    const t = e.target;
    if (t.dataset.alc != null) { RB.alcance = t.value; robarEmpezar(); }
    if (t.dataset.inv != null) RB.inv = +t.value;
    if (t.dataset.ap) { const s = robarAparte(); t.checked ? s.delete(t.dataset.ap) : s.add(t.dataset.ap); P.robar = { aparte: [...s].filter(id => gnode(id)) }; commit(); RB.abierto = true; robarEmpezar(); }
    t.blur(); renderRobar();
  };
  window.addEventListener('keydown', e => {
    if (box.style.display !== 'flex' || $('#modal').style.display === 'flex') return;
    e.stopImmediatePropagation(); // las teclas del lienzo de detrás no actúan
    if (e.code === 'Space' && !isTyping()) { e.preventDefault(); if (!e.repeat) robarCartas(1); }
    if (e.key === 'Escape') cierraRobar();
  }, true);
}
