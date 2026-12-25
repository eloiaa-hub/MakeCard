// Escenario en dos idiomas. Una sola maquetación: cada carta guarda sus textos en inglés en props.en y todo lo demás es común.
// IDIOMA es el de los textos de las cartas que se ven y se escriben en este momento. En EscCard va con el del programa (INTERFAZ, en interfaz.js);
// en MakeCard las plantillas solo tienen textos en español y cambia solo el programa.
let IDIOMA = MAQ ? 'es' : INTERFAZ;
const IDIOMAS = { es: 'Español', en: 'Inglés' };
const TRADUCIBLES = new Set(['titulo', 'subtitulo', 'rasgos', 'texto', 'ambientacion', 'historia', 'victoria', 'tipo', 'subtipo', 'etiqueta', 'dificultad', 'efecto1', 'efecto2', 'efecto3', 'efecto4', 'encabezado', 'nota']);
// Los campos que añade el usuario («+ Campo») también se traducen, salvo si son una pieza
const traducible = (k, card) => campoPropio(card?.kind, k) ? campoPropio(card.kind, k).clase !== 'cifra' : TRADUCIBLES.has(sinB(k)) || !FIELD_LBL[k] && !FIELD_OPTS[k] && !AUTO_FIELDS.includes(k) && !/^(_|ficha\d)|_img(_b)?$/.test(k) && !!card && !assetByName(String(card.props.data[k] || ''));
// Textos fijos de las cartas: se traducen solos si no se escribe otra cosa
const FIJOS_EN = { 'peligro': 'Hazard', 'adversario': 'Foe', 'lugar': 'Location', 'objeto': 'Item', 'apoyo': 'Ally', 'acción': 'Action', 'talento': 'Talent', 'defecto': 'Flaw', 'defecto básico': 'Basic flaw', 'amenaza': 'Threat', 'objetivo': 'Goal', 'personaje': 'Character', 'historia': 'Story', 'fácil / normal': 'Easy / Standard', 'difícil / experto': 'Hard / Expert' };
// Textos de muestra con los que nace una carta: no cuentan como escritos en español
const MUESTRA_EN = { 'Objeto nuevo': 'New item', 'Acción nueva': 'New action', 'Talento nuevo': 'New talent', 'Personaje nuevo': 'New character', 'Defecto nuevo': 'New flaw', 'Adversario nuevo': 'New foe', 'Mi escenario': 'My scenario', 'Escribe aquí lo que hace.': 'Write here what it does.', 'Subtítulo': 'Subtitle', 'Aliado.': 'Ally.', 'Objeto.': 'Item.' };
function fijoEN(k, v) {
  const b = sinB(k), s = String(v ?? '').trim();
  if (MUESTRA_EN[s] && TRADUCIBLES.has(b)) return MUESTRA_EN[s];
  if (b === 'victoria') { const m = /^Victoria\s+(.+)$/i.exec(s); return m ? 'Victory ' + m[1] : null; }
  if (b === 'titulo') { const m = /^(.+) (\d+)$/.exec(s), e = m && Object.values(CARD_TYPES).some(t => t.label === m[1]) || ['Texto libre', 'Personaje no jugador', 'Objeto del escenario'].includes(m?.[1]) ? INTERFAZ_EN[m[1]] : null; return e ? `${e} ${m[2]}` : null; } // título provisional: «Peligro 2»
  if (!['tipo', 'subtipo', 'etiqueta', 'dificultad'].includes(b)) return null;
  const e = FIJOS_EN[s.toLowerCase()]; return e ? (s.length > 1 && s === s.toUpperCase() ? e.toUpperCase() : e) : null;
}
// Datos propios de la carta en el idioma que se ve: lo que no está traducido sale en español
function propiosDe(card) {
  const d = card.props.data; if (IDIOMA !== 'en' || !card.props.en) return d;
  const o = { ...d }; for (const [k, v] of Object.entries(card.props.en)) if (v !== '' && v != null) o[k] = v; return o;
}
function traduceFijos(card, d) {
  if (enIngles()) for (const k in d) if (!card.props.en?.[k]) { const e = fijoEN(k, d[k]); if (e) d[k] = e; }
  return d;
}
// Hace algo en un idioma y vuelve al que estaba
function enIdioma(i, fn) { const a = IDIOMA; IDIOMA = i; try { return fn(); } finally { IDIOMA = a; } }
function setIdioma(i) {
  if (!IDIOMAS[i] || i === INTERFAZ) return;
  if (typeof closeInPlace === 'function') closeInPlace(true); document.activeElement?.blur?.();
  setInterfaz(i); pintaIdioma();
  if (MAQ) return status(i === 'en' ? 'Programa en inglés' : 'Programa en español');
  IDIOMA = i; G.thumbCache.clear(); BD.cache.clear(); invalidate();
  if (MODE === 'layout') renderLayout(); else { renderMain(); renderInspector(); }
  status(i === 'en' ? enIngles() ? 'Programa y textos en inglés: lo que escribas ahora se guarda como traducción' : 'Programa en inglés. Las cartas siguen en español hasta que escribas la primera traducción' : 'Programa y textos en español');
}
const pintaIdioma = () => { document.body.dataset.idioma = INTERFAZ; document.querySelectorAll('#idioma [data-i]').forEach(b => b.classList.toggle('on', b.dataset.i === INTERFAZ)); };
const hayIngles = () => P.nodes.some(n => n.props.en && Object.keys(n.props.en).length) || !!P.guia && [P.guia, ...P.guia.secciones].some(o => Object.keys(o).some(k => k.endsWith('_en') && o[k]));
// Un proyecto escrito en español y sin nada traducido se ve y sale entero en español aunque el programa esté en inglés: «Hazard» sobre un texto en español no sirve
const conLetras = v => /[a-záéíóúñü]{2}/i.test(String(v ?? '').replace(/\[[^\]]*\]/g, ''));
const hayEspanol = () => P.nodes.some(n => isCard(n) && Object.entries(n.props.data).some(([k, v]) => TRADUCIBLES.has(sinB(k)) && conLetras(v) && !fijoEN(k, v))) || !!P.guia && [P.guia, ...P.guia.secciones].some(o => ['titulo', 'subtitulo', 'texto'].some(k => conLetras(o[k]) && !o[k + '_en'] && !guiaFijo(o[k]) && !fijoEN(k, o[k])));
const enIngles = () => IDIOMA === 'en' && (hayIngles() || !hayEspanol());
// Huella del texto en español que se tradujo, para avisar si luego cambia
const huellaTxt = s => { let h = 5381; for (const ch of String(s ?? '')) h = (h * 33 ^ ch.codePointAt(0)) >>> 0; return h.toString(36); };
function ponEN(card, k, v) {
  const p = card.props;
  if (v === '' || v == null) { if (p.en) { delete p.en[k]; if (!Object.keys(p.en).length) delete p.en; } if (p.enDe) { delete p.enDe[k]; if (!Object.keys(p.enDe).length) delete p.enDe; } return; }
  (p.en ||= {})[k] = v; (p.enDe ||= {})[k] = huellaTxt(p.data[k]);
}
// Textos escritos en español y cómo va su traducción: [{ c, k, es, en, est: 'ok' | 'falta' | 'cambio' }]
function traducciones() {
  return enIdioma('es', () => allCards().flatMap(c => textosDe(c).out.filter(f => traducible(f.k, c) && !fijoEN(f.k, f.v) && /[a-záéíóúñü]{2}/i.test(f.v.replace(/\[[^\]]*\]/g, ''))).map(f => {
    const en = c.props.en?.[f.k] || ''; return { c, k: f.k, es: f.v, en, est: !en ? 'falta' : c.props.enDe?.[f.k] && c.props.enDe[f.k] !== huellaTxt(f.v) ? 'cambio' : 'ok' };
  })));
}
function inglesHTML() {
  const T = REV.ingles = traducciones(), malas = T.filter(t => t.est !== 'ok'), ok = T.length - malas.length, porCarta = [], corto = s => esc(s.length > 150 ? s.slice(0, 150).replace(/\s+\S*$/, '') + '…' : s);
  allCards().forEach(c => { const list = T.map((t, j) => [t, j]).filter(([t]) => t.c === c && t.est !== 'ok').map(([t, j]) => ['aviso', `${esc(lblCampo(t.k, c.kind))}: ${t.est === 'falta' ? 'sin traducir' : 'has cambiado el texto en español después de traducirlo'} <small>${corto(t.es)}</small> <button data-igual="${j}" title="${t.est === 'falta' ? 'Para nombres que no cambian: en inglés sale el mismo texto' : 'La traducción que hay sirve'}">${t.est === 'falta' ? 'Igual en inglés' : 'Sigue bien'}</button>`]); if (list.length) porCarta.push({ c, list }); });
  return `<p>La maquetación es la misma en los dos idiomas. Pulsa <b>EN</b> arriba para ver y escribir los textos en inglés${HERO ? '' : ', o tradúcelos en Excel'}. «Peligro», «Lugar», «Victoria 1.» y otros textos fijos se traducen solos.</p>
    <div class="row"><button data-idi="${IDIOMA === 'en' ? 'es' : 'en'}">Ver las cartas en ${IDIOMA === 'en' ? 'español' : 'inglés'}</button>${HERO ? '' : `<button data-extrad title="Tus textos con una columna _en al lado de cada uno. Rellénala y vuelve a cargar el archivo con «Importar»">⇩ Excel para traducir</button><button data-imtrad>⇪ Importar el Excel traducido</button>`}</div>
    ${guiaSinTraducir() ? `<p class="rv-aviso nav">⚠ La Guía tiene ${guiaSinTraducir()} texto(s) sin traducir. Pulsa EN y escríbelos en su pestaña.</p>` : ''}${T.length ? `<p><b>${ok}</b> de ${T.length} textos traducidos.${malas.length ? ' Los que faltan salen en español. Doble clic en una carta para abrirla.' : ' ✔ No falta ninguno.'}</p>${listaAvisos(porCarta)}` : '<p>Aún no has escrito textos en las cartas.</p>'}`;
}
function accionIngles(b, m, pinta) {
  if (b.dataset.idi) { m.style.display = 'none'; setIdioma(b.dataset.idi); }
  if (b.dataset.extrad != null) exportExcel(true);
  if (b.dataset.imtrad != null) importCartas();
  if (b.dataset.igual != null) { const t = REV.ingles[+b.dataset.igual]; ponEN(t.c, t.k, t.en || t.es); G.thumbCache.clear(); BD.cache.clear(); invalidate(); commit(); renderMain(); renderInspector(); pinta(); }
}
function bindIdioma() { const el = $('#idioma'); if (el) el.onclick = e => { const b = e.target.closest('[data-i]'); if (b) setIdioma(b.dataset.i); }; pintaIdioma(); }
