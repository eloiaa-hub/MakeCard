// ⚠ Revisar → «Guía»: lo que dice la guía contra las cartas de verdad (nombres, copias, números, colecciones, resoluciones, iconos).
// Revisa siempre los textos en español. Cada aviso: { s: sección, g: gravedad, t: texto, k, i, n: dónde, sub: corrección, conocido }
const singular = w => w.replace(/^(.*[aeiou]c)es$/, (m, r) => r.slice(0, -1) + 'z').replace(/^(.{3,}[^aeiou])es$/, '$1').replace(/^(.{3,})s$/, '$1');
// Palabras de un texto con su sitio: [{ w: palabra, n: sin tildes, mayúsculas ni plural, i }]
const palabras = t => [...t.matchAll(/[\p{L}\d][\p{L}\d'’]*/gu)].map(m => ({ w: m[0], n: singular(llano(m[0])), i: m.index }));
// Las etiquetas ([col:…], [antiguo]) no son texto: se tapan con espacios para no mover las posiciones
const sinEtiquetas = t => t.replace(/\[[^\]\n]*\]/g, m => ' '.repeat(m.length));

function nombresCartas() { // [{ t: título, ns, cards, copias, max }], los más largos primero
  const N = new Map();
  allCards().forEach(c => { const r = resolveCard(c); new Set([r.data.titulo, tieneTexto(r, 1) ? r.data.titulo_b : ''].filter(Boolean)).forEach(t => {
    const ns = palabras(t).map(p => p.n), k = ns.join(' '); if (!k) return; if (!N.has(k)) N.set(k, { t, ns, cards: [] }); N.get(k).cards.push(c);
  }); });
  return [...N.values()].map(x => ({ ...x, copias: x.cards.map(copiasDe) })).sort((a, b) => b.ns.length - a.ns.length);
}

function revisarGuia() {
  const av = [], G = P.guia; if (!G?.secciones) return { av, faltan: [] };
  const cards = allCards(), nb = numbering(), cols = P.nodes.filter(n => n.kind === 'coleccion').map(c => { const cs = cards.filter(x => colOf(x) === c), nums = cs.flatMap(x => nb[x.id]?.numeros || []).map(Number); return { c, t: c.props.nombre || '', ns: palabras(c.props.nombre || '').map(p => p.n), k: cs.reduce((s, x) => s + copiasDe(x), 0), ini: Math.min(...nums), fin: Math.max(...nums) }; }).filter(c => c.k && c.ns.length);
  const nombres = nombresCartas(), citadas = new Set(), total = cards.reduce((s, c) => s + copiasDe(c), 0);
  // Cuántas cartas puede decir la guía: el total, con o sin cada colección, y lo que tiene cada una
  let sumas = [total]; cols.forEach(c => { sumas = [...sumas, ...sumas.map(s => s - c.k)]; }); const cuentas = new Set([...sumas, ...cols.map(c => c.k), ...cards.map(copiasDe)]);
  const reso = G.secciones.filter(s => s.tipo === 'resolucion'), titReso = new Set(reso.map(s => llano(s.titulo || '').trim())), usadas = new Set();
  const conocidas = new Set(TERMINOS.lista.flatMap(x => palabras(x.t).map(p => p.n))), enTitulos = new Set([...nombres, ...cols].flatMap(x => x.ns));
  [...cards.map(c => resolveCard(c).data.rasgos), ...referencias().map(cardTitle), P.nombre, G.titulo, G.subtitulo, ...G.secciones.map(s => s.titulo)].forEach(t => palabras(String(t || '')).forEach(p => conocidas.add(p.n)));
  [...Object.values(CARD_TYPES).flatMap(x => palabras(x.label).map(p => p.n)), 'carta', 'ficha', 'historia', 'resolucion', 'final', 'coleccion', 'escenario', 'campana', 'mazo', 'preparacion', 'introduccion', 'variante', 'mapa', 'jugador', 'personaje', 'director'].forEach(w => conocidas.add(w)); const dichas = new Set();
  // Fichas, frentes y demás cosas propias que la guía explica: en negrita al empezar un párrafo o en un título pequeño
  G.secciones.forEach(s => [...String(s.texto || '').matchAll(/^(?:-- )?\*\*(.+?)\*\*|^#+\s*(.+)$/gm)].forEach(m => palabras(m[1] || m[2]).forEach(p => conocidas.add(p.n))));
  const numDe = (kind, n) => cards.filter(c => c.kind === kind && String(baseData(c).orden) === String(n));
  const refReso = (t, pon) => [...t.matchAll(/Resoluci[oó]n\s+(\d+|[IVX]+\b)(\s*\([^)\n]+\))?/g)].forEach(m => {
    const con = llano(m[0]).trim(), sin = llano(m[0].replace(m[2] || '', '')).trim(), k = titReso.has(con) ? con : titReso.has(sin) ? sin : ''; if (k) usadas.add(k); else pon(m);
  });
  const refFlecha = (t, pon) => [...t.matchAll(/→\s*R\s*(\d+)/g)].forEach(m => { const ks = [...titReso].filter(x => new RegExp(`^resolucion ${m[1]}(?!\\d)`).test(x)); ks.length ? ks.forEach(k => usadas.add(k)) : pon(m); }); // «(→R1)»

  G.secciones.forEach(s => {
    const pon = (g, t, k, i, n, o = {}) => av.push({ s, g, t, k, i, n, ...o });
    if (s.tipo === 'imagen' && s.imagen && !assetByName(s.imagen)) pon('grave', `Falta la imagen «${esc(s.imagen)}»`);
    ['titulo', 'texto'].forEach(k => {
      const v = String(s[k] || ''); if (!v.trim()) return;
      // 1. Iconos e imágenes
      for (const m of v.matchAll(/\[(?:(col|img):)?([^\]=/\n]+)\]/gi)) {
        const n = m[2].trim(), key = n.toLowerCase(), tipo = m[1]?.toLowerCase(); if (key === 'centro') continue;
        const ok = tipo === 'col' ? assetByName(iconoDeColeccion(n)) : tipo === 'img' ? assetByName(n) : GLYPHS[key] || SIMBOLOS_TY[key] || assetByName(n);
        if (!ok) pon('grave', tipo === 'col' ? `No hay ninguna colección «${esc(n)}» con icono` : `«${esc(m[0])}» no es ningún icono ni pieza: saldría escrito tal cual`, k, m.index, m[0].length);
      }
      if (k === 'titulo') return;
      const t = sinEtiquetas(v), narra = i => s.tipo === 'intro' || /^\s*>/.test(t.slice(t.lastIndexOf('\n', i - 1) + 1, i + 1)), W = palabras(t), libre = W.map(() => true);
      const fin = j => W[j].i + W[j].w.length, junto = (a, b) => !/[\n.:;!?]/.test(t.slice(fin(a), W[b].i).replace(/^\./, W[a].w.length < 4 ? '' : '.')); // «Dra. Cordelia»
      // 2. Nombres de cartas y colecciones que sí existen
      const halla = (lista, usar) => lista.forEach(x => { for (let j = 0; j + x.ns.length <= W.length; j++) if (libre[j] && x.ns.every((n, q) => W[j + q].n === n && libre[j + q]) && /^[\p{Lu}\d]/u.test(W[j].w) && x.ns.every((n, q) => !q || junto(j + q - 1, j + q))) { for (let q = 0; q < x.ns.length; q++) libre[j + q] = false; usar(x, W[j].i, fin(j + x.ns.length - 1), j); } });
      halla(nombres, (x, a, b) => {
        x.cards.forEach(c => citadas.add(c)); const tras = t.slice(b).replace(/^[*»"”\s]+/, ''), antes = t.slice(Math.max(0, a - 40), a), max = x.copias.reduce((p, q) => p + q, 0), dice = `«${esc(x.t)}» tiene ${[...new Set(x.copias)].join(' o ')} ${max === 1 ? 'copia' : 'copias'}`;
        let m = /^\((\d+) copias?\b/.exec(tras); if (m && !x.copias.includes(+m[1]) && +m[1] !== max) pon('aviso', `${dice}, y la guía dice ${m[1]}`, k, a, b - a);
        m = /(?:^|\s)(\d+) (?:copias? de )?(?:(?:la|el|las|los) )?[*«"“]*$/.exec(antes); if (m && +m[1] > max && !/(?:de|la|del|n[ºo.]|a la|amenaza|objetivo) \d+ [*«"“]*$/i.test(antes)) pon('aviso', `${dice}, y la guía habla de ${m[1]}`, k, a, b - a);
        m = /^\(?(?:n[ºo.°]+|número)\s*(\d+)/i.exec(tras); if (m && !x.cards.some(c => (nb[c.id]?.numeros || []).some(n => +n === +m[1]))) pon('aviso', `«${esc(x.t)}» es la nº ${x.cards.map(c => nb[c.id]?.rango).filter(Boolean).join(' o ')}, y la guía dice ${m[1]}`, k, a, b - a);
        m = /^\((Amenaza|Objetivo) (\d+)/.exec(tras); const hs = m && x.cards.filter(c => c.kind === m[1].toLowerCase()); if (m && !hs.some(c => String(baseData(c).orden) === m[2])) pon('aviso', hs.length ? `«${esc(x.t)}» es ${m[1]} ${hs.map(c => baseData(c).orden).join(' o ')}, y la guía dice ${m[2]}` : `«${esc(x.t)}» no es ${m[1] === 'Amenaza' ? 'una' : 'un'} ${m[1]}`, k, a, b - a);
      });
      halla(cols, () => {});
      // 3. Nombres que no existen: los parecidos a una carta (se propone corregir) y los demás, en cursiva o con mayúscula a media frase
      for (let j = 0; j < W.length; j++) {
        if (!libre[j] || !/^\p{Lu}/u.test(W[j].w) || narra(W[j].i)) continue;
        const p = nombres.find(x => { const m = x.ns.length, lx = x.ns.join(' '); if (lx.length < 6 || j + m > W.length || !x.ns.every((_, q) => libre[j + q] && (!q || junto(j + q - 1, j + q)))) return false; const d = distancia(W.slice(j, j + m).map(y => y.n).join(' '), lx); return d && d <= (lx.length > 9 ? 2 : 1); });
        if (p && !(p.ns.length === 1 && conocidas.has(W[j].n))) { const m = p.ns.length, a = W[j].i, n = fin(j + m - 1) - a; for (let q = 0; q < m; q++) libre[j + q] = false; pon('aviso', `«${esc(t.slice(a, a + n))}» se parece a la carta «${esc(p.t)}»`, k, a, n, { sub: p.t }); continue; }
        const cursiva = /(?<!\*)\*$/.test(t.slice(0, W[j].i)); let q = j + 1; // el nombre sigue mientras haya mayúsculas, solas o detrás de «de», «la»…
        for (let e = q; e < W.length && e - q < 3 && libre[e] && junto(e - 1, e) && !/[*,()]/.test(t.slice(fin(e - 1), W[e].i)); e++) if (/^\p{Lu}/u.test(W[e].w)) q = e + 1; else if (!/^(de|del|la|las|el|los|en|y|bajo)$/.test(W[e].w)) break;
        const trozo = W.slice(j, q), sabe = x => conocidas.has(x.n) || enTitulos.has(x.n) || /^(de|del|la|las|el|los|en|y|bajo)$/.test(x.w);
        if (!trozo.every(sabe) && (cursiva || !empiezaFrase(t, W[j].i))) { const a = W[j].i, n = fin(q - 1) - a, w = t.slice(a, a + n); if (w.length > 1 && !dichas.has(llano(w))) pon('info', `«${esc(w)}»: ninguna carta se llama así`, k, a, n, { conocido: w }); dichas.add(llano(w)); }
        j = q - 1;
      }
      // 4. Cuántas cartas tiene cada colección y qué números ocupa
      let pos = 0;
      for (const l of v.split('\n')) {
        const i0 = pos; pos += l.length + 1; const enLinea = cols.flatMap(c => { const r = [], ll = llano(l), n = llano(c.t); for (let i = ll.indexOf(n); i >= 0; i = ll.indexOf(n, i + 1)) r.push({ c, a: i, b: i + n.length }); return r; });
        for (const m of l.matchAll(/(?<![\d/])(\d+) cartas\b/g)) {
          const n = +m[1], a = m.index, cerca = enLinea.map(x => ({ x, entre: x.a > a ? l.slice(a + m[0].length, x.a) : l.slice(x.b, a) })).filter(q => q.entre.length < 90 && !/menos|salvo|excepto|qued|normal|[.;](?!\]?\*\*)\s/i.test(q.entre) && !/qued\S*\s$/i.test(l.slice(0, a))).sort((p, q) => p.entre.length - q.entre.length)[0];
          if (cerca) { if (n !== cerca.x.c.k) pon('aviso', `La colección «${esc(cerca.x.c.t)}» tiene ${cerca.x.c.k} cartas, y la guía dice ${n}`, k, i0 + a, m[0].length); }
          else if (n >= 30 && !cuentas.has(n)) pon('aviso', `Ninguna cuenta da ${n} cartas: el proyecto tiene ${total}${cols.length ? ` (${cols.map(c => `${esc(c.t)}, ${c.k}`).join('; ')})` : ''}`, k, i0 + a, m[0].length);
        }
        const m = /\bde la (\d+) a la (\d+)\b(?!\/)/i.exec(l), c = m && enLinea.length && enLinea.sort((p, q) => Math.abs(p.a - m.index) - Math.abs(q.a - m.index))[0].c;
        if (c && (+m[1] !== c.ini || +m[2] !== c.fin)) pon('aviso', `«${esc(c.t)}» va de la ${c.ini} a la ${c.fin}, y la guía dice de la ${m[1]} a la ${m[2]}`, k, i0 + m.index, m[0].length);
      }
      for (const m of v.matchAll(/(?<![\d/])(\d+)\/(\d+)(?![\d/])/g)) if (+m[2] > 4 && cols.length && (!cols.some(c => c.k === +m[2]) || +m[1] > +m[2])) pon('aviso', `${m[0]}: ${+m[1] > +m[2] ? 'el primer número es mayor que el segundo' : `ninguna colección tiene ${m[2]} cartas`}`, k, m.index, m[0].length);
      // 5. Amenazas, Objetivos y Resoluciones por su número
      for (const m of t.matchAll(/\b(Amenaza|Objetivo) (\d+)\b/g)) if (!numDe(m[1].toLowerCase(), m[2]).length) pon('aviso', `No hay ${m[1] === 'Amenaza' ? 'ninguna' : 'ningún'} ${m[1]} ${m[2]}`, k, m.index, m[0].length);
      refReso(t, m => pon('aviso', `La guía no tiene la «${esc(m[0])}»`, k, m.index, m[0].length));
      refFlecha(t, m => pon('aviso', `La guía no tiene la Resolución ${m[1]}`, k, m.index, m[0].length));
    });
  });
  (G.cajas || []).forEach(c => { if (c.img && !assetByName(c.img)) av.push({ g: 'grave', t: `Falta la imagen «${esc(c.img)}» de la página ${c.pag}` }); });
  // 6. Lo que dicen las cartas de la guía
  if (reso.length) cards.forEach(c => { const p = resolveCard(c).data; ['texto', 'texto_b', 'encabezado', 'notas', 'notas_b'].forEach(k => { const x = m => av.push({ c, g: 'aviso', t: `Manda a la «${esc(m[0])}», que no está en la guía` }); refReso(String(p[k] || ''), x); refFlecha(String(p[k] || ''), x); }); });
  if (usadas.size) reso.forEach(s => { if (/\d|[ivx]+$/.test(llano(s.titulo || '')) && !usadas.has(llano(s.titulo).trim())) av.push({ s, g: 'info', t: 'Ni la guía ni las cartas mandan a esta resolución' }); });
  return { av, faltan: cards.filter(c => colOf(c) && !citadas.has(c)) };
}

function guiaRevHTML() {
  if (!P.guia?.secciones?.some(s => (s.texto || '').trim())) return '<p>La guía aún no tiene textos. Escríbela en la pestaña <b>Guía</b>.</p>';
  const { av, faltan } = enIdiomaLimpio('es', revisarGuia), n = av.filter(a => a.g !== 'info').length, nI = av.length - n; REV.guia = av;
  const li = (a, j) => { const v = a.s && a.k && a.s[a.k]; return `<li class="rv-${a.g}">${REV_ICO[a.g]} ${a.t}${v && a.i != null ? ' ' + contexto(v, a.i, a.n) : ''}${a.sub ? ` <button data-gcorr="${j}" title="Cambia solo este texto por «${esc(a.sub)}». Se puede deshacer con Ctrl+Z">Corregir</button>` : ''}${a.conocido ? ` <button data-conocido="${esc(a.conocido)}" title="Lo apunta en «Nombres conocidos» y no vuelve a avisar">Está bien</button>` : ''}</li>`; };
  const grupo = (cab, f) => { const L = av.map((a, j) => [a, j]).filter(([a]) => f(a)); return L.length ? cab(L.map(([a, j]) => li(a, j)).join('')) : ''; };
  const html = P.guia.secciones.map(s => grupo(x => `<li><b>${esc(s.titulo || GUIA_TIPOS[s.tipo])}</b> <button data-girs="${s.id}" title="Abre este apartado en la pestaña Guía">Ir</button><ul>${x}</ul></li>`, a => a.s === s)).join('') +
    grupo(x => `<li><b>Imágenes sueltas</b><ul>${x}</ul></li>`, a => !a.s && !a.c) + [...new Set(av.map(a => a.c).filter(Boolean))].map(c => grupo(x => `<li data-id="${c.id}"><b><i class="dot" style="background:${KINDS[c.kind].color}"></i>${esc(cardTitle(c))}</b> <small>carta</small><ul>${x}</ul></li>`, a => a.c === c)).join('');
  return `<p>Compara los textos de la guía con las cartas: nombres, copias, números, colecciones, resoluciones e iconos.${IDIOMA === 'en' ? ' Revisa siempre los textos en español.' : ''}</p>` +
    (av.length ? `<p><b>${n}</b> aviso(s) y <b>${nI}</b> nota(s).</p><ul class="revlist">${html}</ul>` : '<p>✔ La guía cuadra con las cartas.</p>') +
    (faltan.length ? `<details class="revminis"><summary>${faltan.length} carta(s) de una colección que la guía no nombra</summary><p class="suave">Puede estar bien: es solo por si falta decir cuándo entran.</p>${listaAvisos(faltan.map(c => ({ c, list: [['info', esc(colOf(c).props.nombre)]] })))}</details>` : '');
}
function corregirGuia(a) {
  const v = a?.s[a.k]; if (typeof v !== 'string' || a.i + a.n > v.length) return;
  a.s[a.k] = v.slice(0, a.i) + a.sub + v.slice(a.i + a.n); commit(); if (TAB === 'guia' && MODE === 'graph') { renderGuia(); renderInspector(); }
}
function irAGuia(sid) {
  $('#modal').style.display = 'none'; GU.abiertas.add(sid); if (MODE !== 'graph') leaveCardEdit(); setTab('guia');
  setTimeout(() => { document.querySelector(`#guiapan [data-si="${sid}"]`)?.scrollIntoView({ block: 'nearest' }); document.querySelector(`#guia [data-gs="${sid}"]`)?.scrollIntoView({ block: 'center' }); }, 60);
}
