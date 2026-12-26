// PrintCard · las miniaturas y los grupos de retoque. La ventana está en printcard.js; aquí, elegir caras a la vista y darles color por grupos.
// Una «cara» es una imagen distinta: { rev, cartas: [índices], archivo, g: su grupo (null = el retoque general), mini, … }. Las traseras repetidas
// son una sola cara, con todas sus cartas: así llevan siempre el mismo color y no se distinguen al barajar. carta.f = [cara del anverso, cara del reverso]
const LADO_MINI = 190, COLORES = ['#d6336c', '#2f9e44', '#e8890c', '#7048e8', '#0c8599', '#a0522d', '#5c940d', '#1864ab'];
let caras = [], grupos = [], turnoMinis = 0, listas = Promise.resolve(); const asignadas = new Map(); // «nombre de la carta|a» → id de su grupo: para recordarlo la próxima vez
const claveCara = (c, rev) => `${c.nombre}|${rev ? 'b' : 'a'}`, caraDe = (i, rev) => cartas[i]?.f?.[+rev] || null, vista = () => pdf ? null : caraDe(actual, reverso);
const elegidas = () => pdf ? [] : [...sel], usados = () => grupos.filter(g => caras.some(f => f.g === g)); // los grupos que tienen alguna cara de las que hay abiertas
const retoqueCara = f => f?.g || retoque, puesto = () => retoqueCara(vista());

// ---------- recordar ----------
function leeGrupos(G) {
  const color = c => COLORES.includes(c) ? c : COLORES[0], lista = x => Array.isArray(x) ? x.filter(y => y && typeof y === 'object') : [];
  grupos = lista(G.grupos).map(g => ({ ...retoqueLimpio(g), id: +g.id || 0, color: color(g.color) })).filter(g => g.nombre && g.id);
  for (const [n, id] of lista(G.caras)) if (grupos.some(g => g.id === id)) asignadas.set(String(n), id);
  if (!G.grupos) for (const [n, r] of lista(G.apartes)) { // los retoques aparte de la versión 1.12: un grupo por cada retoque distinto
    if (!r) continue; const x = retoqueLimpio(r), g = grupos.find(q => mismoRetoque(q, x)) || grupos[grupos.push({ ...x, ...grupoLibre(grupos) }) - 1]; asignadas.set(`${n}|a`, g.id); if (r.reverso) asignadas.set(`${n}|b`, g.id);
  }
}
function anotaGrupos() {
  for (const f of caras) for (const i of f.cartas) { const k = claveCara(cartas[i], f.rev); asignadas.delete(k); if (f.g) asignadas.set(k, f.g.id); }
  const l = [...asignadas].slice(-4000), ids = new Set(l.map(x => x[1])); return { grupos: grupos.filter(g => ids.has(g.id)), caras: l };
}
// Nombre y color que no estén en uso
function grupoLibre(en) { let n = 1; while (en.some(g => g.nombre === `${TR('Grupo')} ${n}`)) n++; return { id: Math.max(0, ...grupos.map(g => g.id)) + 1, nombre: `${TR('Grupo')} ${n}`, color: COLORES.find(c => !en.some(g => g.color === c)) || COLORES[en.length % COLORES.length] }; }

// ---------- abrir: una cara por imagen, y sus miniaturas poco a poco ----------
function abreCaras() {
  caras = []; const porArchivo = new Map(), de = k => grupos.find(g => g.id === asignadas.get(k)) || null;
  cartas.forEach((c, i) => { c.f = [c.anverso, c.reverso].map((a, rev) => {
    if (!a) return null; const k = `${a.idCara} ${rev}`; let f = porArchivo.get(k);
    if (f) f.cartas.push(i); else { f = { rev: !!rev, cartas: [i], archivo: a, g: null, mini: null, sucia: true }; porArchivo.set(k, f); caras.push(f); }
    f.g ||= de(claveCara(c, rev)); return f;
  }); });
  const mio = ++turnoMinis, hechas = new Map(), total = caras.length; let n = 0, repinta = 0;
  const avanza = () => { if (mio !== turnoMinis) return; n++; $('#tMinis').textContent = n < total ? `Preparando las miniaturas: ${n} de ${total}` : ''; $('#tMinis').hidden = n >= total; repinta ||= setTimeout(() => { repinta = 0; if (mio === turnoMinis) pintaGaleria(); }, 150); };
  listas = Promise.all([...caras].map(async f => {
    try {
      const m = await HILOS.haz(async () => {
        if (mio !== turnoMinis) throw 0; const b = await f.archivo.arrayBuffer(), h = `${await huella(b) || f.archivo.idCara} ${f.rev}`; if (mio !== turnoMinis) throw 0;
        const otra = hechas.get(h); if (otra) { juntaCaras(otra, f); throw 0; } hechas.set(h, f); return { tarea: 'mini', datos: b, lado: LADO_MINI };
      }, true);
      if (mio === turnoMinis) { f.T = await tablaDe(m.icc); f.mini = m; f.sucia = true; }
    } catch (e) { if (e) f.falla = e.message; }
    avanza();
  })); $('#tMinis').hidden = !total; $('#tMinis').textContent = '';
}
// Dos archivos con la misma imagen son la misma cara
function juntaCaras(f, otra) {
  f.cartas = [...f.cartas, ...otra.cartas].sort((a, b) => a - b); for (const i of otra.cartas) cartas[i].f[+f.rev] = f; f.g ||= otra.g; f.sucia = true;
  caras = caras.filter(x => x !== otra); if (sel.delete(otra)) sel.add(f); guarda(); pintaMandos();
}

// ---------- las miniaturas ----------
const nombreCara = f => { const c = cartas[f.cartas[0]], n = f.cartas.length; return n === 1 ? bonito(c.nombre) : f.rev ? `Trasera de ${n} cartas` : `${bonito(c.nombre)} (+${n - 1})`; };
const parteDe = f => !f.rev ? 1 : f.cartas.length > 1 ? 0 : 2; // las traseras comunes (una por modelo), arriba para que no se pierdan entre las demás
const ordenadas = () => [...caras].sort((a, b) => parteDe(a) - parteDe(b) || a.cartas[0] - b.cartas[0]);
const mira = new IntersectionObserver(es => { for (const e of es) e.target.f.visible = e.isIntersecting; colorea(); }, { rootMargin: '200px' });
function hazFicha(f) {
  const d = f.dom = el('div', { className: 'ficha', onclick: e => eligeCara(f, e), ondblclick: () => galeriaGrande(false) }), n = el('span'), lienzo = el('canvas', { width: 63, height: 88 });
  const marca = el('button', { className: 'marca', textContent: '✓', title: 'Marcar o quitar, sin perder las demás', tabIndex: -1, onclick: e => { e.stopPropagation(); eligeCara(f, { ctrlKey: true }); }, ondblclick: e => e.stopPropagation() });
  d.f = f; d.setAttribute('role', 'option'); d.append(el('div', { className: 'foto' }, lienzo, marca, el('b')), n, el('small')); mira.observe(d); return d;
}
function pintaFicha(f) {
  const d = f.dom || hazFicha(f), c = cartas[f.cartas[0]], t = nombreCara(f), una = f.cartas.length === 1, s = sel.has(f), fuera = f.cartas.every(i => !cartas[i].copias);
  d.className = 'ficha' + (s ? ' sel' : '') + (f === vista() ? ' viendo' : '') + (fuera ? ' fuera' : '') + (f.g ? ' con' : ''); d.setAttribute('aria-selected', s); d.style.setProperty('--grupo', f.g?.color || 'transparent');
  const [, n, g] = d.children, copias = d.querySelector('b'); n.textContent = n.title = t; una || !f.rev ? n.setAttribute('translate', 'no') : n.removeAttribute('translate');
  copias.textContent = f.rev || !una ? '' : '×' + c.copias; copias.hidden = f.rev || !una; g.textContent = f.falla ? 'No se puede leer' : f.g?.nombre || ''; f.g && !f.falla ? g.setAttribute('translate', 'no') : g.removeAttribute('translate'); return d;
}
function pintaGaleria() {
  const L = $('#lista'), sube = L.scrollTop, o = ordenadas(), parte = (titulo, n) => { const l = o.filter(f => parteDe(f) === n); return l.length ? [el('div', { className: 'seccion' }, el('span', { textContent: titulo }), el('button', { onclick: e => e.currentTarget.f.every(f => sel.has(f)) ? quitaSeleccion(l) : eligeVarias(l), f: l })), ...l.map(pintaFicha)] : []; };
  L.replaceChildren(...['Traseras comunes', 'Anversos', 'Reversos'].flatMap(parte)); L.scrollTop = sube; pintaSeleccion(); colorea();
}
function pintaSeleccion() { $('#ninguna').hidden = !!pdf; $('#ninguna').disabled = !sel.size; for (const b of $$('#fCopias button')) b.disabled = !sel.size; for (const b of $$('#lista .seccion button')) b.textContent = b.f.every(f => sel.has(f)) ? 'Quitar todos' : 'Elegir todos'; }
// Se vuelven a pintar con su retoque las que hacen falta y están a la vista, sin parar la ventana
let coloreando = 0; const ensucia = g => { for (const f of caras) if (g === undefined || f.g === g) f.sucia = true; colorea(); };
function colorea() {
  coloreando ||= requestAnimationFrame(() => {
    coloreando = 0; const fin = performance.now() + 14, lim = limite() || 0;
    for (const f of caras) if (f.sucia && f.visible && f.mini && f.dom) {
      if (performance.now() > fin) return colorea(); f.sucia = false; const { u8, w, h } = f.mini, k = f.dom.querySelector('canvas'); k.width = w; k.height = h; k.getContext('2d').putImageData(new ImageData(aPantalla(limitarTinta(retocar(u8, retoqueCara(f)), lim)[0], f.T), w, h), 0, 0);
    }
  });
}
function galeriaGrande(si) { document.body.classList.toggle('galeria', si); $('#grande').textContent = si ? 'Volver a la carta' : 'Ver en grande'; if (!si) { zoom = 0; pinta(); } vista()?.dom?.scrollIntoView({ block: 'nearest' }); }

// ---------- elegir ----------
function veCara(f) { if (!f.cartas.includes(actual) || cartas[actual].f[+f.rev] !== f) actual = f.cartas[0]; reverso = f.rev; }
function eligeCara(f, e = {}) {
  if (e.shiftKey) { const o = ordenadas(), [a, b] = [o.indexOf(vista()), o.indexOf(f)].sort((x, y) => x - y); for (const x of o.slice(Math.max(0, a), b + 1)) sel.add(x); getSelection()?.removeAllRanges(); }
  else if (e.ctrlKey || e.metaKey) { if (sel.has(f)) { sel.delete(f); f = f === vista() ? [...sel].at(-1) || f : vista(); } else sel.add(f); }
  else sel = new Set([f]);
  veCara(f); trasElegir();
}
function eligeVarias(l) { if (!l.length) return; const v = vista(); sel = new Set(l); if (!sel.has(v)) veCara(l[0]); trasElegir(); }
const quitaSeleccion = l => { for (const f of l) sel.delete(f); if (sel.size && !sel.has(vista())) veCara([...sel].at(-1)); trasElegir(); }; // se sigue viendo la misma cara, aunque ya no esté elegida ninguna
function trasElegir() { for (const f of caras) pintaFicha(f); pintaSeleccion(); vista()?.dom?.scrollIntoView({ block: 'nearest' }); pintaCaras(); pintaMandos(); pinta(); }
const otraCara = d => { const o = ordenadas(); if (o.length) eligeCara(o[(o.indexOf(vista()) + d + o.length) % o.length]); };

// ---------- grupos ----------
// Los mandos cambian el retoque de la cara que se está viendo: el de su grupo o el general
function cambia(r) { const g = vista()?.g || null; Object.assign(g || retoque, r); if (!pdf) ensucia(g); guarda(); pinta(); }
function ponGrupo(g) { for (const f of elegidas()) { f.g = g; f.sucia = true; } trasElegir(); guarda(); colorea(); }
function grupoNuevo() { const g = { ...retoqueLimpio(puesto()), ...grupoLibre(usados()) }; grupos.push(g); ponGrupo(g); }
function deshaceGrupo(g) { for (const f of caras) if (f.g === g) { f.g = null; f.sucia = true; } trasElegir(); guarda(); colorea(); }
function pintaGrupos() {
  const us = usados(), v = vista(), l = elegidas(), n = l.length, cuantas = g => caras.filter(f => f.g === g).length, num = g => { const k = cuantas(g); return el('small', { textContent: k === 1 ? '1 cara' : `${k} caras` }); };
  const fila = (g, ...h) => { const d = el('div', { className: (v?.g || null) === g ? 'on' : '', title: 'Elegir todas sus caras', onclick: () => eligeVarias(ordenadas().filter(f => f.g === g)) }, el('i'), ...h); d.style.setProperty('--grupo', g?.color || 'transparent'); return d; };
  $('#grupos').replaceChildren(...us.length ? [fila(null, el('span', { textContent: 'General, para las demás' }), num(null)), ...us.map(g => {
    const x = el('input', { type: 'text', value: g.nombre, maxLength: 40, title: 'Nombre del grupo', spellcheck: false, onclick: e => e.stopPropagation(), onchange: () => { g.nombre = x.value.trim() || g.nombre; guarda(); trasElegir(); }, onkeydown: e => { if (e.key === 'Enter') x.blur(); } });
    return fila(g, x, num(g), el('button', { textContent: '✕', title: 'Deshacer el grupo: sus caras vuelven al retoque general', onclick: e => { e.stopPropagation(); if (confirm(`¿Deshacer «${g.nombre}»? Sus caras vuelven al retoque general.`)) deshaceGrupo(g); } }));
  })] : []);
  $('#alcance').hidden = !!pdf; $('#nuevoGrupo').textContent = n === 1 ? 'Grupo nuevo con esta cara' : `Grupo nuevo con las ${n} elegidas`; $('#nuevoGrupo').hidden = !n || !!l[0].g && l.every(f => f.g === l[0].g) && cuantas(l[0].g) === n; // ya son un grupo entero
  const s = $('#pasa'); s.hidden = !us.length || !n; s.replaceChildren(el('option', { value: '', textContent: n === 1 ? 'Pasar esta cara a…' : `Pasar las ${n} elegidas a…` }), el('option', { value: '0', textContent: 'General' }), ...us.map(g => { const o = el('option', { value: g.id, textContent: g.nombre }); o.setAttribute('translate', 'no'); return o; })); s.value = '';
  $('#tGrupos').hidden = us.length > 0; $('#tColor').textContent = v?.g ? `Color de «${v.g.nombre}»` : us.length ? 'Color general' : 'Color de todas las cartas'; $('#tColor').style.setProperty('--grupo', v?.g?.color || 'transparent'); $('#tColor').classList.toggle('mio', !!v?.g);
}
