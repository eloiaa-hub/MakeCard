// Exportar desde el navegador: PNG en un zip y PDF en RGB, una cara por página, con su línea de corte.
const PT_PX = 72 / 300; // puntos de PDF por píxel a 300 ppp

// paginas: [{ jpg: Uint8Array, pw, ph (px de la imagen), w, h (px a 300 ppp), corte (px de sangrado) }]
function hazPDF(paginas, titulo) {
  const enc = new TextEncoder(), partes = [], pos = []; let off = 0;
  const mete = x => { const b = typeof x === 'string' ? enc.encode(x) : x; partes.push(b); off += b.length; };
  const obj = (n, ...xs) => { pos[n] = off; mete(`${n} 0 obj\n`); xs.forEach(mete); mete('\nendobj\n'); };
  const hex = s => '<FEFF' + [...Array(s.length).keys()].map(i => s.charCodeAt(i).toString(16).padStart(4, '0')).join('') + '>', num = v => +v.toFixed(3);
  mete('%PDF-1.4\n'); mete(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title ${hex(titulo)} /Producer (MakeCard) >>`);
  paginas.forEach((p, i) => {
    const n = 4 + i * 3, W = num(p.w * PT_PX), H = num(p.h * PT_PX), c = num(p.corte * PT_PX), dib = `q ${W} 0 0 ${H} 0 0 cm /I Do Q`;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /BleedBox [0 0 ${W} ${H}] /TrimBox [${c} ${c} ${num(W - c)} ${num(H - c)}] /Resources << /XObject << /I ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
    obj(n + 1, `<< /Length ${dib.length} >>\nstream\n${dib}\nendstream`);
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`, p.jpg, '\nendstream');
  });
  const xref = off, n = pos.length;
  mete(`xref\n0 ${n}\n0000000000 65535 f \n${pos.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${n} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(partes, { type: 'application/pdf' });
}

// Ventana «Exportar»: qué cartas, en qué formato y si llevan sangrado
function exportarMenu(alc) {
  if (!allCards().length) return modal('Nada que exportar', '<p>Aún no hay cartas.</p>');
  const m = modal('Exportar', `<div class="row">${alcanceSelect(typeof alc === 'string' ? alc : '')}<label>Resolución <select data-esc><option value="1">300 ppp</option><option value="2">600 ppp</option></select></label></div>
    <div class="row"><label class="rchk"><input type="checkbox" data-corte checked> Con sangrado (3 mm por lado, para la imprenta)</label></div>
    <div class="expo"><button data-f="pdf" class="primary"><b>PDF</b><small>Una página por cara, en RGB</small></button><button data-f="png"><b>PNG</b><small>Una imagen por cara, en un zip</small></button><button data-f="imprenta"><b>PrintCard</b><small>Hojas A4 en CMYK para la imprenta</small></button><button data-f="cmyk"><b>CMYK</b><small>${WEB ? 'TIFF y PDF: con la versión descargable' : 'TIFF y PDF en la carpeta salida/'}</small></button>${MAQ || HERO ? '' : '<button data-f="movil"><b>📱 Móvil</b><small>Para leer las cartas y la guía durante la partida</small></button>'}</div><p class="suave" data-avance></p>`);
  m.querySelector('.expo').onclick = async e => {
    const f = e.target.closest('[data-f]')?.dataset.f; if (!f) return;
    const a = m.querySelector('[data-alc]').value, op = { escala: +m.querySelector('[data-esc]').value, corte: m.querySelector('[data-corte]').checked, avance: t => { m.querySelector('[data-avance]').textContent = t; status(t); } };
    if (f === 'cmyk') { m.style.display = 'none'; return exportCMYK(a); }
    if (f === 'movil') { try { await descargaMovil(op.avance); } catch (err) { op.avance('No se pudo exportar: ' + err.message); } return; }
    const cs = alcanceCards(a); if (!cs.length) return op.avance('No hay cartas en esa selección.');
    m.querySelectorAll('.expo button').forEach(b => b.disabled = true);
    try { if (f === 'imprenta') await enviarAPrintCard(cs, op); else { await exportaCaras(cs, f, op); m.style.display = 'none'; } } catch (err) { console.error(err); op.avance('No se pudo exportar: ' + err.message); }
    m.querySelectorAll('.expo button').forEach(b => b.disabled = false);
  };
}
async function exportaCaras(cards, formato, { escala, corte, avance }) {
  const hechas = [], lista = copyList(cards), quien = slug(P.nombre || '') || 'cartas';
  for (const [i, [c, ci]] of lista.entries()) {
    const r = resolveCard(c, ci);
    for (let f = 0; f < r.faces.length; f++) {
      if (!r.faces[f].nodes.length) continue;
      avance(`Preparando ${formato.toUpperCase()}… ${i + 1} de ${lista.length}`);
      const S = sizeOf(r), b = S.bleed || 0, cv = await faceCanvas(r, f, escala, { fondo: formato === 'pdf' ? '#fff' : '', recorte: corte ? 0 : b });
      const blob = await new Promise(ok => cv.toBlob(ok, formato === 'pdf' ? 'image/jpeg' : 'image/png', 0.95)), datos = new Uint8Array(await blob.arrayBuffer());
      if (formato === 'pdf') hechas.push({ jpg: datos, pw: cv.width, ph: cv.height, w: cv.width / escala, h: cv.height / escala, corte: corte ? b : 0 });
      else hechas.push({ name: fileBase(c, ci) + (f ? '-b' : '-a') + '.png', data: datos });
    }
  }
  download(formato === 'pdf' ? hazPDF(hechas, P.nombre || 'Cartas') : await makeZip(hechas), `${quien}.${formato === 'pdf' ? 'pdf' : 'zip'}`);
  status(`Exportadas ${hechas.length} caras en ${formato.toUpperCase()}`);
}
