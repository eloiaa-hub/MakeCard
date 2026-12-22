// «📊 Resumen»: cuántas cartas hay de cada tipo y las medias de sus valores, para ver si el escenario está equilibrado.
// Todo cuenta las copias. Los valores con [porjugador] se multiplican por el número de jugadores elegido.
const RES = { alcance: '', inv: 2 };
const nota1 = (v, d = 1) => v == null ? '—' : String(+v.toFixed(d)).replace('.', ',');
// '3' → 3 · '2[porjugador]' → 2 × jugadores · 'X', '-' o vacío → null
function valorNum(v, inv = 1) { const m = /^\s*(\d+)\s*(\[porjugador\])?/i.exec(String(v ?? '')); return m ? +m[1] * (m[2] ? inv : 1) : null; }
function medidas(cards, campo, inv) {
  const vs = []; let sin = 0;
  cards.forEach(c => { const v = valorNum(resolveCard(c).data[campo], inv), n = copiasDe(c); if (v == null) sin += n; else for (let i = 0; i < n; i++) vs.push(v); });
  return { media: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null, min: vs.length ? Math.min(...vs) : null, max: vs.length ? Math.max(...vs) : null, total: vs.reduce((a, b) => a + b, 0), n: vs.length, sin };
}
const cuantas = cs => cs.reduce((s, c) => s + copiasDe(c), 0);
// Pruebas de habilidad de un texto: «[mente] (3)»
function pruebasDe(c) {
  const out = []; textosDe(c).out.filter(f => f.reglas).forEach(f => { for (const m of f.v.matchAll(/\[(mente|saber|fuerza|destreza)\](?:\*\*)?\s*\((\d+|X)\)/gi)) out.push({ hab: m[1].toLowerCase(), dif: /^\d/.test(m[2]) ? +m[2] : null }); });
  return out;
}
function resumenDatos(alcance, inv) {
  const cards = alcanceCards(alcance), de = (...ks) => cards.filter(c => ks.includes(c.kind));
  const tipos = Object.keys(CARD_TYPES).map(k => ({ k, cs: de(k) })).filter(t => t.cs.length).map(t => ({ k: t.k, distintas: t.cs.length, total: cuantas(t.cs) }));
  const enem = de('adversario', 'adversario_unico'), lug = de('lugar'), pels = de('peligro'), ams = de('amenaza'), objs = de('objetivo'), enc = [...enem, ...pels];
  const pruebas = {}; enc.forEach(c => pruebasDe(c).forEach(p => { const x = pruebas[p.hab] ||= { n: 0, difs: [] }, k = copiasDe(c); x.n += k; if (p.dif != null) for (let i = 0; i < k; i++) x.difs.push(p.dif); }));
  const conEjemplo = cards.filter(c => (enem.includes(c) ? ['combate', 'vida', 'evitar'] : lug.includes(c) ? ['esfuerzo', 'pistas'] : []).some(k => k in resolveCard(c).data && !(c.props.data[k] ?? '')));
  return { cards, tipos, enem, lug, pels, ams, objs, enc, pruebas, conEjemplo,
    adversarios: ['combate', 'vida', 'evitar', 'herida', 'miedo'].map(k => [k, medidas(enem, k, inv)]), lugares: ['esfuerzo', 'pistas'].map(k => [k, medidas(lug, k, inv)]),
    pistas: medidas(lug, 'pistas', inv).total, avance: medidas(objs, 'umbral', inv), limite: medidas(ams, 'limite', inv) };
}
function abrirResumen() {
  const m = modal('Resumen del escenario', '<div id="resucuerpo"></div>'); m.querySelector('.mbox').classList.add('ancha');
  const d = m.querySelector('#resucuerpo'), pinta = () => { d.innerHTML = resumenHTML(); };
  d.onchange = e => { if (e.target.dataset.alc != null) RES.alcance = e.target.value; if (e.target.dataset.inv != null) RES.inv = +e.target.value; pinta(); };
  pinta();
}
function resumenHTML() {
  if (RES.alcance && RES.alcance !== 'esc' && !gnode(RES.alcance)) RES.alcance = '';
  const R = resumenDatos(RES.alcance, RES.inv), tot = cuantas(R.cards), nEnc = cuantas(R.enc), pct = n => nEnc ? ` (${Math.round(n / nEnc * 100)} %)` : '';
  const NOM = { combate: 'Combate', vida: 'Vida', evitar: 'Evitar', herida: 'Daño', miedo: 'Miedo', esfuerzo: 'Esfuerzo', pistas: 'Pistas' };
  const tabla = (cab, filas) => `<table><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr>${filas.join('')}</table>`;
  const fila = (cs, cls = '') => `<tr class="${cls}">${cs.map(c => `<td>${c}</td>`).join('')}</tr>`;
  const val = ms => tabla(['', 'Media', 'Mín.', 'Máx.', 'Total'], ms.map(([k, x]) => fila([NOM[k] + (x.sin ? ` <small class="suave">(${x.sin} sin cifra)</small>` : ''), nota1(x.media), nota1(x.min), nota1(x.max), x.total])));
  const avisos = [];
  if (R.objs.length && R.lug.length && R.avance.n && R.pistas < R.avance.total) avisos.push(['aviso', `En los lugares hay ${R.pistas} pistas y los Objetivos piden ${R.avance.total}, con ${RES.inv} jugador${RES.inv > 1 ? 'es' : ''}. Comprueba que haya otra forma de conseguirlas.`]);
  const hs = Object.entries(R.pruebas), nP = hs.reduce((s, [, x]) => s + x.n, 0), top = hs.sort((a, b) => b[1].n - a[1].n)[0];
  if (nP >= 4 && top[1].n / nP > 0.6) avisos.push(['info', `El ${Math.round(top[1].n / nP * 100)} % de las pruebas del mazo de escenario son de ${esc(GLYPH_LBL[top[0]] || top[0])}.`]);
  if (R.conEjemplo.length) avisos.push(['info', `${R.conEjemplo.length} carta(s) tienen alguna cifra de ejemplo de la plantilla, y aquí cuentan como si fueran suyas: ${R.conEjemplo.slice(0, 6).map(c => esc(cardTitle(c))).join(', ')}${R.conEjemplo.length > 6 ? '…' : ''}.`]);
  return `<div class="row revctl">${alcanceSelect(RES.alcance)}<label>Jugadores <select data-inv title="Multiplica los valores con [porjugador]">${[1, 2, 3, 4].map(n => `<option ${n === RES.inv ? 'selected' : ''}>${n}</option>`).join('')}</select></label><span class="suave">Todo cuenta las copias.</span></div>
    ${avisos.map(([g, t]) => `<div class="nav rv-${g}">${REV_ICO[g]} ${t}</div>`).join('')}
    <div class="resu">
    <section><h3>Cartas</h3>${R.tipos.length ? tabla(['Tipo', 'Distintas', 'Con copias'], [...R.tipos.map(t => fila([`<i class="dot" style="background:${KINDS[t.k].color}"></i>${esc(KINDS[t.k].label)}`, t.distintas, t.total])), fila(['Total', R.cards.length, tot], 'tot')]) : '<p class="suave">No hay cartas.</p>'}</section>
    ${nEnc ? `<section><h3>Mazo de escenario</h3>${tabla(['', 'Cartas'], [fila(['Adversarios', cuantas(R.enem) + pct(cuantas(R.enem))]), fila(['Peligros', cuantas(R.pels) + pct(cuantas(R.pels))]), fila(['Total', nEnc], 'tot')])}<p class="suave">Cuenta todos los Adversarios y Peligros, también los que se ponen aparte al preparar.</p></section>` : ''}
    ${R.enem.length ? `<section><h3>Adversarios</h3>${val(R.adversarios)}</section>` : ''}
    ${R.lug.length ? `<section><h3>Lugares</h3>${val(R.lugares)}</section>` : ''}
    ${nP ? `<section><h3>Pruebas de habilidad en el mazo</h3>${tabla(['', 'Pruebas', 'Dificultad media'], hs.map(([h, x]) => fila([`<span class="ahi" style="font-family:Iconos">${GLYPHS[h]}</span> ${h[0].toUpperCase() + h.slice(1)}`, x.n, nota1(x.difs.length ? x.difs.reduce((a, b) => a + b, 0) / x.difs.length : null)])))}<p class="suave">Las que están escritas como [mente] (3).</p></section>` : ''}
    ${R.ams.length || R.objs.length ? `<section><h3>Ritmo</h3>${tabla(['', 'Total'], [R.ams.length ? fila(['Límite de todas las Amenazas', R.limite.n ? R.limite.total : '—']) : '', R.objs.length ? fila(['Pistas que piden los Objetivos', R.avance.n ? R.avance.total : '—']) : '', R.lug.length ? fila(['Pistas en los Lugares', R.pistas]) : ''])}${R.limite.n ? `<p class="suave">Sin límite extra, la partida dura como mucho ${R.limite.total} rondas.</p>` : ''}</section>` : ''}
    </div>`;
}
