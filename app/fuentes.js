// Fuentes de las cartas. Todas son libres y vienen en fuentes/ (fuentes.json dice familia, peso, autor y licencia).
// Se incrustan en FONT_CSS para que la pantalla, los PNG, el PDF y el CMYK usen siempre la misma.
let FUENTES = [];

// Solo las que usa esa cara, para no cargar megas de más en cada dibujo
const fuCss = xhtml => FONT_CSS.split('\n').filter(l => { const f = /font-family:'([^']+)'/.exec(l)?.[1]; return f && (f === 'Iconos' ? /class="ahi"/.test(xhtml) : xhtml.includes(f)); }).join('\n');

async function cargarFuentes(R) {
  FUENTES = R.fuentes;
  const css = await Promise.all(FUENTES.map(async f => {
    try {
      const r = await pide(f.url); if (!r.ok) throw new Error('HTTP ' + r.status);
      const fmt = { otf: 'opentype', woff2: 'woff2', woff: 'woff' }[f.archivo.split('.').pop().toLowerCase()] || 'truetype', b64 = (await readURL(await r.blob())).split(',')[1];
      if (!FONTS[f.familia]) FONTS[f.familia] = `'${f.familia}'`;
      return `@font-face{font-family:'${f.familia}';src:url(data:font/${fmt === 'truetype' ? 'ttf' : fmt};base64,${b64}) format('${fmt}');font-weight:${f.peso || 400};font-style:${f.estilo || 'normal'};}`;
    } catch (e) { console.warn('fuente', f, e); return ''; }
  }));
  FONT_CSS = css.filter(Boolean).join('\n') + '\n'; $('#fontcss').textContent = FONT_CSS;
  Object.keys(GLYPH_TOP_CACHE).forEach(k => delete GLYPH_TOP_CACHE[k]); // medidas de las fuentes anteriores
  await Promise.all([...document.fonts].map(f => f.load().catch(() => {})));
}

function abrirFuentes() {
  const fam = [...new Set(FUENTES.map(f => f.familia))].map(n => ({ n, fs: FUENTES.filter(f => f.familia === n) }));
  const licencia = f => !f.licencia ? '<span class="suave">Comprueba su licencia antes de publicar</span>' : esc(f.licencia) + (f.archivo_licencia ? ` · <a href="fuentes/${esc(f.archivo_licencia)}" target="_blank">leer</a>` : '');
  modal('Fuentes de las cartas', `<table class="fuTabla"><tr><th>Fuente</th><th>Para qué</th><th>Autor y licencia</th></tr>
    ${fam.map(({ n, fs }) => { const f = fs.find(x => x.licencia) || fs[0], muestra = n === 'Iconos' ? Object.values(GLYPHS).slice(0, 8).join(' ') : 'Aa Bb 123';
      return `<tr><td><b>${esc(n)}</b><br><span style="font:26px '${esc(n)}'">${muestra}</span><br><span class="suave">${fs.length} ${fs.length > 1 ? 'estilos' : 'estilo'}</span></td><td>${esc(f.uso || (f.propia ? 'La has hecho tú en «Aa Tipos»' : ''))}</td><td>${f.autor ? esc(f.autor) + '<br>' : ''}${licencia(f)}</td></tr>`; }).join('')}</table>
    <p class="suave">${WEB ? 'Para usar otra fuente, ábrela con <b>Aa Tipos</b> y guárdala con su nombre: se queda en este navegador.' : 'Para usar otra fuente, copia su archivo en la carpeta <b>fuentes/</b> y pulsa <b>⟳ Recargar</b>.'} Al cambiar de fuente, pasa <b>⚠ Revisar</b> por si algún texto ya no cabe.</p>`);
}
