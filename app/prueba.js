// «🖨 Prueba»: hojas A4 a doble cara con las cartas a tamaño real (9 por hoja), en PDF o PNG RGB. También la impresión directa de cartas sueltas.
const PRUEBA = { ppp: 300, alcance: '' };
const A4 = { w: 210, h: 297, col: 3, fil: 3, cw: 63.5, ch: 88.9, sangre: 1 }; // mm; «sangre» = sangrado que queda alrededor de cada carta
const pxmm = px => px / 300 * 25.4;

function abrirPrueba(alc) {
  if (!allCards().length) return modal('Prueba', '<p>Aún no hay cartas.</p>');
  if (typeof alc === 'string') PRUEBA.alcance = alc; else if (PRUEBA.alcance !== 'esc' && !gnode(PRUEBA.alcance)) PRUEBA.alcance = '';
  const m = modal('Prueba en papel', `<p>Hojas A4 con 9 cartas a tamaño real y sus reversos detrás, para imprimir a doble cara y recortar.</p>
    <div class="row">${alcanceSelect(PRUEBA.alcance)}<label>Resolución <select data-ppp><option value="300">300 ppp</option><option value="600" ${PRUEBA.ppp === 600 ? 'selected' : ''}>600 ppp</option></select></label></div>
    <div class="expo"><button data-f="pdf" class="primary"><b>PDF</b><small>Todas las hojas en un archivo</small></button><button data-f="png"><b>PNG</b><small>Una imagen por página, en un zip</small></button><button data-f="sueltas"><b>Cartas sueltas</b><small>Una cara por página, con la impresora</small></button></div>
    <p class="suave">Imprime a tamaño real (100 %), a doble cara y girando por el lado largo. Es una prueba en RGB: para la imprenta, usa ⇩ Exportar.</p><p class="suave" data-avance></p>`);
  m.querySelector('[data-alc]').onchange = e => { PRUEBA.alcance = e.target.value; };
  m.querySelector('[data-ppp]').onchange = e => { PRUEBA.ppp = +e.target.value; };
  m.querySelector('.expo').onclick = async e => {
    const f = e.target.closest('[data-f]')?.dataset.f; if (!f) return;
    const av = t => { m.querySelector('[data-avance]').textContent = t; status(t); }, cards = alcanceCards(PRUEBA.alcance); if (!cards.length) return av('No hay cartas en esa selección.');
    if (f === 'sueltas') { m.style.display = 'none'; return printAll(cards); }
    m.querySelectorAll('.expo button').forEach(b => { b.disabled = true; });
    try { const n = await pruebaA4(cards, f, PRUEBA.ppp, av); m.style.display = 'none'; status(`Prueba descargada: ${n} páginas A4`); } catch (err) { console.error(err); av('No se pudo crear la prueba: ' + err.message); }
    m.querySelectorAll('.expo button').forEach(b => { b.disabled = false; });
  };
}

const capasVisibles = (r, f) => (r.faces[f]?.nodes || []).filter(n => n.visible);
const tieneTexto = (r, f) => capasVisibles(r, f).some(n => n.type === 'text' && fill(n.text, faceDataOf(r, f)).trim());

// Hojas A4: anversos y, detrás, sus reversos con las columnas invertidas para que casen al girar la hoja por el lado largo.
// Las cartas horizontales se giran a la derecha en el anverso y a la izquierda en el reverso: así las dos caras comparten el borde de arriba.
function montajeA4(lista) {
  const hojas = [], px = A4.cw + 2 * A4.sangre, py = A4.ch + 2 * A4.sangre, x0 = (A4.w - A4.col * px) / 2, y0 = (A4.h - A4.fil * py) / 2;
  for (let i = 0; i < lista.length; i += A4.col * A4.fil) for (const f of [0, 1]) {
    hojas.push({ n: i / (A4.col * A4.fil) + 1, f, celdas: lista.slice(i, i + A4.col * A4.fil).map((carta, k) => {
      const col = k % A4.col, c = f ? A4.col - 1 - col : col;
      return { carta, cx: x0 + (c + .5) * px, cy: y0 + (Math.floor(k / A4.col) + .5) * py };
    }) });
  }
  const marcas = []; // líneas de corte fuera de las cartas: [x1, y1, x2, y2] en mm desde arriba a la izquierda
  for (let c = 0; c < A4.col; c++) for (const s of [-1, 1]) { const x = x0 + (c + .5) * px + s * A4.cw / 2; marcas.push([x, y0 - 5, x, y0 - 1], [x, A4.h - y0 + 1, x, A4.h - y0 + 5]); }
  for (let r = 0; r < A4.fil; r++) for (const s of [-1, 1]) { const y = y0 + (r + .5) * py + s * A4.ch / 2; marcas.push([x0 - 5, y, x0 - 1, y], [A4.w - x0 + 1, y, A4.w - x0 + 5, y]); }
  const textos = h => { // [texto, x del centro, línea base, cuerpo en pt, color, negrita]; entre las marcas de corte, en el margen de la hoja
    const xs = [0, 1, 2].map(c => x0 + (c + .5) * px), arriba = y0 - 2, abajo = A4.h - y0 + 4, aviso = TR('PRUEBA EN RGB'), gris = [90, 90, 90], rojo = [190, 20, 20];
    return [[(P.nombre || '').slice(0, 34), xs[0], arriba, 7, gris], [aviso, xs[1], arriba, 9, rojo, 1], [TR(`Hoja ${h.n}`) + ' · ' + TR(h.f ? 'Reverso' : 'Anverso'), xs[2], arriba, 7, gris],
      [TR('Doble cara: girar por el lado largo'), xs[0], abajo, 7, gris], [aviso, xs[1], abajo, 9, rojo, 1], [TR('Imprimir a tamaño real (100 %)'), xs[2], abajo, 7, gris]].filter(t => t[0]);
  };
  return { hojas, marcas, textos };
}
async function pruebaA4(cards, formato, ppp, avance) {
  await temaPrepara(cards);
  const { hojas, marcas, textos } = montajeA4(copyList(cards)), escala = ppp / 300, k = ppp / 25.4, traseras = new Map();
  const pdf = formato === 'pdf' && pdfRGB(), nombre = ['prueba-A4', slug(P.nombre), IDIOMA === 'en' ? 'EN' : ''].filter(Boolean).join('-'), archivos = [];
  // La misma trasera se repite en muchas cartas: se dibuja una sola vez
  const cara = async (r, f, usar) => {
    if (tieneTexto(r, f)) return usar(await faceCanvas(r, f, escala));
    const d = faceDataOf(r, f), clave = JSON.stringify([sizeOf(r), capasVisibles(r, f).map(n => [n, fill(n.src, d), fill(n.repeat, d)])]);
    if (!f || capasVisibles(r, f).some(n => n.type !== 'image')) return usar(await faceCanvas(r, f, escala));
    if (!traseras.has(clave)) traseras.set(clave, await usar(await faceCanvas(r, f, escala)));
    return traseras.get(clave);
  };
  let i = 0;
  for (const h of hojas) {
    const cv = pdf ? null : Object.assign(document.createElement('canvas'), { width: Math.round(A4.w * k), height: Math.round(A4.h * k) }), cx = cv?.getContext('2d');
    if (cx) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); }
    const imgs = []; avance(`Hoja ${++i} de ${hojas.length}…`);
    for (const c of h.celdas) {
      const r = resolveCard(...c.carta), S = sizeOf(r), land = S.w > S.h, giro = land ? (h.f ? -1 : 1) : 0; // 1 = 90° a la derecha
      if (!capasVisibles(r, h.f).length) continue;
      const w = pxmm(S.w), hh = pxmm(S.h), b = Math.max(0, pxmm(S.bleed || 0) - A4.sangre), vw = (land ? hh : w) - 2 * b, vh = (land ? w : hh) - 2 * b; // parte visible: carta + sangrado
      const img = await cara(r, h.f, pdf ? pdf.imagen : x => x), caja = [c.cx - vw / 2, c.cy - vh / 2, vw, vh];
      if (pdf) {
        const X = c.cx, Y = A4.h - c.cy;
        imgs.push([img, giro === 1 ? [0, -w, hh, 0, X - hh / 2, Y + w / 2] : giro === -1 ? [0, w, -hh, 0, X + hh / 2, Y - w / 2] : [w, 0, 0, hh, X - w / 2, Y - hh / 2], [caja[0], A4.h - caja[1] - vh, vw, vh]]);
      } else {
        cx.save(); cx.beginPath(); cx.rect(...caja.map(v => v * k)); cx.clip(); cx.translate(c.cx * k, c.cy * k); cx.rotate(giro * Math.PI / 2);
        cx.drawImage(img, -w * k / 2, -hh * k / 2, w * k, hh * k); cx.restore();
      }
    }
    if (pdf) { pdf.pagina(A4.w, A4.h, imgs, pdfMarcas(marcas, textos(h))); continue; }
    cx.strokeStyle = '#000'; cx.lineWidth = .1 * k; marcas.forEach(([a, b, c, d]) => { cx.beginPath(); cx.moveTo(a * k, b * k); cx.lineTo(c * k, d * k); cx.stroke(); });
    cx.textAlign = 'center'; textos(h).forEach(([t, x, y, pt, col, neg]) => { cx.font = `${neg ? 'bold ' : ''}${pt * ppp / 72}px Arial, Helvetica, sans-serif`; cx.fillStyle = `rgb(${col})`; cx.fillText(t, x * k, y * k); });
    archivos.push({ name: `${nombre}-${String(h.n).padStart(2, '0')}${h.f ? 'b' : 'a'}.png`, data: await pngPpp(cv, ppp) });
  }
  download(pdf ? pdf.blob() : await makeZip(archivos), nombre + (pdf ? '.pdf' : '.zip'));
  return hojas.length;
}

// ---------- PNG con su resolución (para que otros programas lo impriman a tamaño real) ----------
async function pngPpp(cv, ppp) {
  const b = await lienzoBlob(cv, 'image/png'), ch = new Uint8Array(21), v = new DataView(ch.buffer), m = Math.round(ppp / .0254);
  v.setUint32(0, 9); ch.set([112, 72, 89, 115], 4); v.setUint32(8, m); v.setUint32(12, m); ch[16] = 1; v.setUint32(17, crc32(ch.subarray(4, 17)));
  return new Blob([b.slice(0, 33), ch, b.slice(33)], { type: 'image/png' }); // pHYs justo después de la cabecera (IHDR)
}
const lienzoBlob = (cv, tipo, cal) => new Promise((ok, ko) => cv.toBlob(b => b ? ok(b) : ko(new Error('No hay memoria suficiente para esta resolución. Prueba a 300 ppp.')), tipo, cal));

// ---------- PDF mínimo: páginas en mm con imágenes JPEG RGB ----------
const PTMM = 72 / 25.4, ptmm = v => +(v * PTMM).toFixed(3);
const pdfTxt = s => '(' + [...s].map(c => c === '\\' || c === '(' || c === ')' ? '\\' + c : c.charCodeAt(0) < 256 && c.length === 1 ? c : '?').join('') + ')';
function pdfMarcas(marcas, textos) {
  const med = document.createElement('canvas').getContext('2d');
  return `0 G 0.28 w\n${marcas.map(([a, b, c, d]) => `${ptmm(a)} ${ptmm(A4.h - b)} m ${ptmm(c)} ${ptmm(A4.h - d)} l S`).join('\n')}\n` + textos.map(([t, x, y, pt, col, neg]) => {
    med.font = `${neg ? 'bold ' : ''}100px Arial, Helvetica, sans-serif`; const ancho = med.measureText(t).width / 100 * pt;
    return `BT ${col.map(v => (v / 255).toFixed(3)).join(' ')} rg /${neg ? 'FB' : 'FN'} ${pt} Tf ${(x * PTMM - ancho / 2).toFixed(2)} ${ptmm(A4.h - y)} Td ${pdfTxt(t)} Tj ET`;
  }).join('\n');
}
function pdfRGB() {
  const latin = s => Uint8Array.from(s, c => c.charCodeAt(0)), objs = [null, null, latin('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'), latin('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>')], pags = [];
  const nuevo = (...partes) => objs.push(new Blob(partes)); // devuelve el nº del objeto
  return {
    async imagen(cv) {
      const plano = document.createElement('canvas'); plano.width = cv.width; plano.height = cv.height; const cx = plano.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(cv, 0, 0); // el JPEG no tiene transparencia
      const b = await lienzoBlob(plano, 'image/jpeg', .94);
      return nuevo(latin(`<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.size}>>\nstream\n`), b, latin('\nendstream'));
    },
    // imgs: [nº de imagen, matriz en mm, recorte [x, y, ancho, alto] en mm]; origen abajo a la izquierda
    pagina(w, h, imgs, extra = '', corte = 0) {
      const cont = latin(imgs.map(([o, m, r]) => `q ${r ? r.map(ptmm).join(' ') + ' re W n ' : ''}${m.map(ptmm).join(' ')} cm /I${o} Do Q`).join('\n') + '\n' + extra);
      const c = nuevo(latin(`<</Length ${cont.length}>>\nstream\n`), cont, latin('\nendstream')), res = [...new Set(imgs.map(i => i[0]))].map(o => `/I${o} ${o} 0 R`).join(' ');
      pags.push(nuevo(latin(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${ptmm(w)} ${ptmm(h)}]${corte ? `/TrimBox[${ptmm(corte)} ${ptmm(corte)} ${ptmm(w - corte)} ${ptmm(h - corte)}]` : ''}/Contents ${c} 0 R/Resources<</XObject<<${res}>>/Font<</FN 3 0 R/FB 4 0 R>>>>>>`)));
    },
    blob() {
      objs[0] = latin('<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None/Duplex/DuplexFlipLongEdge>>>>'); objs[1] = latin(`<</Type/Pages/Count ${pags.length}/Kids[${pags.map(p => p + ' 0 R').join(' ')}]>>`);
      const partes = [latin('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')], pos = []; let off = partes[0].length;
      const pon = x => { partes.push(x); off += x.size ?? x.length; };
      objs.forEach((o, i) => { pos.push(off); pon(latin(`${i + 1} 0 obj\n`)); pon(o); pon(latin('\nendobj\n')); });
      const xref = off; pon(latin(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`));
      return new Blob(partes, { type: 'application/pdf' });
    }
  };
}
