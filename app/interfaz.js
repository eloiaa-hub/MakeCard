// Idioma del programa (menús, botones, avisos). El programa está escrito en español; en inglés, cada texto que aparece en pantalla
// se busca en INTERFAZ_EN (interfaz-en.js) y se cambia. Un texto que no esté allí se queda en español.
// No se tocan las cartas, la guía, la hoja de registro ni lo que se escribe en los campos: eso es del proyecto (idioma.js).
const CLAVE_IDIOMA = 'makecard.idioma';
let INTERFAZ = 'es'; try { const pide = new URLSearchParams(location.search).get('idioma'); if (pide === 'es' || pide === 'en') { INTERFAZ = pide; localStorage.setItem(CLAVE_IDIOMA, pide); } else if (localStorage.getItem(CLAVE_IDIOMA) === 'en') INTERFAZ = 'en'; } catch (e) {}
if (location.search.includes('idioma=')) try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {} // la página en inglés abre el programa con ?idioma=en; al recargar vale lo último elegido
const enPagina = p => INTERFAZ === 'en' ? p.replace('.html', '-en.html') : p; // página principal y manual en el idioma del programa

// ---------- traducir un texto ----------
// En las claves, {0} es cualquier texto, {0n} un número y {0s} un plural («s» o nada)
const enSitio = (antes, t) => antes.match(/^\s*/)[0] + t + antes.match(/\s*$/)[0]; // con los espacios que tenía alrededor
const ITF = (() => {
  const exactas = new Map(), patrones = [], hechas = new Map();
  const letras = s => (s.match(/\p{L}/gu) || []).length, reesc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [es, en] of Object.entries(INTERFAZ_EN)) {
    if (!/\{\d+[ns]?\}/.test(es)) { exactas.set(es, en); continue; }
    const ids = [], fijo = es.replace(/\{\d+[ns]?\}/g, '');
    const re = es.split(/(\{\d+[ns]?\})/).map((t, i) => {
      if (i % 2 === 0) return reesc(t).replace(/^ | $/g, '\\s*'); // lo variable puede estar vacío
      const [, id, tipo] = /\{(\d+)([ns]?)\}/.exec(t); ids.push([id, tipo]);
      return tipo === 'n' ? '([\\d.,]+)' : tipo === 's' ? '(s?)' : '([\\s\\S]*?)';
    }).join('');
    // Los patrones con poco texto fijo («Borrar {0}») solo valen si lo variable también es del programa: así no se tocan los nombres del usuario
    patrones.push({ re: new RegExp(`^${re}$`), en, ids, peso: letras(fijo), flojo: letras(fijo) < 14 && (!letras(fijo) || !/[:«(]/.test(fijo)) });
  }
  patrones.sort((a, b) => b.peso - a.peso);
  function busca(s) {
    if (exactas.has(s)) return exactas.get(s);
    const may = s[0].toUpperCase() + s.slice(1); // «ilustración» → «Ilustración»
    if (may !== s && exactas.has(may)) { const e = exactas.get(may); return e[0].toLowerCase() + e.slice(1); }
    for (const p of patrones) {
      const m = p.re.exec(s); if (!m) continue;
      const v = {}; let vale = true;
      p.ids.forEach(([id, tipo], i) => { const x = m[i + 1], t = tipo || letras(x) < 2 ? x : traduce(x); if (t === null && p.flojo) vale = false; v[id] = t === null || t === x ? x : enSitio(x, t); });
      if (vale) return p.en.replace(/\{(\d+)[ns]?\}/g, (_, id) => v[id] ?? '').replace(/ {2,}/g, ' ').trim();
    }
    // Un « · » al final, un icono delante («⚠ Sin ilustración»), datos separados por « · » y listas o frases seguidas (estas, solo si están todas)
    const ico = /^(?:ℹ|[^\p{L}\p{N}\s«¿¡([{+–-]+) /u.exec(s); if (ico) { const t = traduce(s.slice(ico[0].length)); if (t !== null) return ico[0] + t; }
    if (s.endsWith(' ·')) { const t = traduce(s.slice(0, -2)); return t && t + ' ·'; }
    const parte = (sep, todas) => { const ps = s.split(sep); if (ps.length < 2) return null; const ts = ps.map(x => letras(x) < 2 ? x : traduce(x)); return ts.some((t, i) => t !== null && t !== ps[i]) && !(todas && ts.includes(null)) ? ts.map((t, i) => t ?? ps[i]) : null; };
    const datos = parte(' · '); if (datos) return datos.join(' · ');
    const lista = parte(', ', true); if (lista) return lista.join(', ');
    const frases = parte(/(?<=[.:?!]) /, true); if (frases) return frases.join(' ');
    return null;
  }
  // null = no está en el diccionario
  function traduce(txt) {
    const s = txt.replace(/\s+/g, ' ').trim(); if (letras(s) < 2) return null;
    if (!hechas.has(s)) { if (hechas.size > 5000) hechas.clear(); hechas.set(s, busca(s)); }
    return hechas.get(s);
  }
  return traduce;
})();
// Texto del programa en el idioma elegido, para lo que no pasa por la página (avisos del navegador, dibujos en un canvas)
function TR(txt) {
  if (INTERFAZ !== 'en' || typeof txt !== 'string') return txt;
  const t = ITF(txt); return t === null ? txt : enSitio(txt, t);
}
for (const f of ['alert', 'confirm', 'prompt']) { const nativo = window[f].bind(window); window[f] = (txt, ...r) => nativo(TR(txt), ...r); }

// ---------- la página ----------
const ITF_ATRIB = ['title', 'placeholder', 'alt', 'aria-label', 'label'];
const ITF_FUERA = '.card, .gpag, .rpage, script, style, textarea, code, [contenteditable], [translate="no"]';
const itfHecho = new WeakMap(); // nodo de texto o elemento → { nombre: [español, inglés] }
function itfCambia(n, k, lee, pon) {
  const v = lee(); if (!v) return;
  const h = itfHecho.get(n); if (h?.[k]?.[1] === v) return; // ya está en inglés
  const t = TR(v); if (t === v) return;
  itfHecho.set(n, { ...h, [k]: [v, t] }); pon(t);
}
function itfNodo(n) {
  if (n.nodeType === 3) {
    const p = n.parentElement; if (!p || p.closest(ITF_FUERA)) return;
    if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', p.value); // sin value, el valor de la opción es su texto
    itfCambia(n, 'txt', () => n.nodeValue, t => { n.nodeValue = t; });
  } else if (n.nodeType === 1) for (const a of ITF_ATRIB) if (n.hasAttribute(a) && !n.closest('.card, .gpag')) itfCambia(n, a, () => n.getAttribute(a), t => n.setAttribute(a, t));
}
function itfRecorre(raiz, fn) {
  fn(raiz); if (raiz.nodeType !== 1) return;
  const w = document.createTreeWalker(raiz, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, n => n.nodeType === 1 && n.matches('.card, .gpag') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  while (w.nextNode()) fn(w.currentNode);
}
const itfMira = new MutationObserver(ms => ms.forEach(m => { if (m.type === 'childList') m.addedNodes.forEach(n => n.isConnected && itfRecorre(n, itfNodo)); else itfNodo(m.target); }));
function pintaInterfaz() {
  itfMira.disconnect(); document.documentElement.lang = INTERFAZ; document.querySelector('.marca a').href = enPagina('index.html');
  const raices = [document.querySelector('title'), document.body];
  if (INTERFAZ === 'en') {
    raices.forEach(r => itfRecorre(r, itfNodo));
    itfMira.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ITF_ATRIB });
  } else raices.forEach(r => itfRecorre(r, n => {
    const h = itfHecho.get(n); if (!h) return; itfHecho.delete(n);
    for (const [k, [es, en]] of Object.entries(h)) if (k === 'txt') { if (n.nodeValue === en) n.nodeValue = es; } else if (n.getAttribute(k) === en) n.setAttribute(k, es);
  }));
}
function setInterfaz(i) { INTERFAZ = i; try { localStorage.setItem(CLAVE_IDIOMA, i); } catch (e) {} pintaInterfaz(); }
pintaInterfaz(); // antes del primer dibujo: el programa se abre en el idioma de la última vez
