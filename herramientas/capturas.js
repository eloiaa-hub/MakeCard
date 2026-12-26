// Capturas de la página principal (img/). Necesita Node y Playwright, y la carpeta servida en una dirección local:
//   python -m http.server 8123          (en otra ventana)
//   node herramientas/capturas.js http://localhost:8123
const { chromium } = require('playwright');
//   node herramientas/capturas.js http://localhost:8123 en   (solo las del programa en inglés, en img/en/)
const base = process.argv[2] || 'http://localhost:8123', en = process.argv[3] === 'en', T = en ? { Personaje: 'Character', Nombre: 'Name', Lugar: 'Location' } : { Personaje: 'Personaje', Nombre: 'Nombre', Lugar: 'Lugar' };
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2 });
  const foto = async (p, n) => { await p.waitForFunction('!TM.trabajo'); await p.waitForTimeout(700); return p.screenshot({ path: `img/${en ? 'en/' : ''}${n}.jpg`, type: 'jpeg', quality: 82 }); };
  const abre = async u => { const p = await c.newPage(); p.on('dialog', d => d.accept()); await p.goto(`${base}/${u}?idioma=${en ? 'en' : 'es'}`); await p.waitForSelector('body:not(.cargando)'); await p.waitForTimeout(500); return p; };
  const h = await abre('herocard.html');
  await h.click('#gtabs [data-tab="heroes"]'); await h.click('#btnExample'); await h.waitForTimeout(600); await h.click('.hcsuyas .hcfam >> nth=0'); await h.waitForTimeout(400); await foto(h, 'herocard-personajes');
  await h.click('#gtabs [data-tab="clases"]'); await h.click('.hccol .hcfam:has(.hcniv ~ .hcniv) >> nth=0'); await h.waitForTimeout(400); await foto(h, 'herocard-clases');
  // con «heroes» detrás del idioma, solo las de HeroCard
  if (process.argv.includes('heroes')) return b.close();
  const i = await c.newPage(); await i.goto(`${base}/printcard.html?idioma=${en ? 'en' : 'es'}`); await i.click('#b3'); await i.waitForFunction(() => base && donde);
  await i.evaluate(async () => { await listas; const a = caras.filter(f => !f.rev); eligeVarias([a[4], a[6]]); grupoNuevo(); ponRetoque({ claridad: -8, amarillo: -15 }); eligeCara(a[0]); ponRetoque({ claridad: 20, magenta: -10 }); fijo = true; lugar = [410, 420]; }); await i.waitForTimeout(500); await i.screenshot({ path: `img/${en ? 'en/' : ''}printcard.jpg`, type: 'jpeg', quality: 82 }); await i.close();
  if (process.argv.includes('imprenta')) return b.close(); // y con «imprenta», también la de PrintCard
  const e = await abre('esccard.html');
  await e.click('#btnExample'); await e.waitForTimeout(600); await e.click('#gfit'); await e.waitForTimeout(600); await foto(e, 'esccard-nodos');
  await e.click('#gtabs [data-tab="mapa"]'); await e.waitForTimeout(500); await e.click('.bcard >> nth=0'); await e.waitForTimeout(500); await foto(e, 'esccard-lugares');
  await e.click('#btnHoja'); await e.waitForTimeout(600); for (let i = 0; i < 3; i++) await e.click('#hoja [data-t="+"]'); await e.waitForTimeout(500); await foto(e, 'esccard-hoja');
  await e.evaluate(() => { document.querySelector('#hoja').style.display = 'none'; });
  await e.click('#gtabs [data-tab="personajes"]'); await e.waitForTimeout(400); await e.dblclick('.bcard >> nth=0'); await e.waitForTimeout(700); await foto(e, 'esccard-carta');
  const m = await abre('makecard.html');
  await m.locator('#comps .comp', { hasText: T.Personaje }).click(); await m.waitForTimeout(500);
  await m.locator('#layers li', { hasText: T.Nombre }).first().click(); await m.waitForTimeout(400); await foto(m, 'makecard');
  await m.locator('#comps .comp', { hasText: T.Lugar }).click(); await m.waitForTimeout(400); await m.click('.orienta button >> nth=1'); await m.waitForTimeout(500); await foto(m, 'makecard-horizontal');
  if (en) return b.close();
  // muestras para elegir el tema
  const t = await abre('esccard.html'); await t.click('#btnExample');
  for (const k of await t.evaluate('Object.keys(TEMAS)')) {
    const u = await t.evaluate(async k => { ponTema(k); const c = P.nodes.find(n => n.kind === 'personaje'), m = document.createElement('canvas'); cardHTML(resolveCard(c)); await temaListo(); const f = await faceCanvas(resolveCard(c), 0, 1, { recorte: 36 }); m.width = 300; m.height = 420; const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(f, 0, 0, 300, 420); return m.toDataURL('image/jpeg', .86); }, k);
    require('fs').writeFileSync(`img/tema-${k}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  }
  // los personajes de ejemplo
  for (const [i, u] of (await t.evaluate(async () => {
    ponTema('madera'); const l = []; for (const c of P.nodes.filter(n => n.kind === 'personaje')) { cardHTML(resolveCard(c)); await temaListo(); const f = await faceCanvas(resolveCard(c), 0, 1, { recorte: 36 }), m = document.createElement('canvas'); m.width = 600; m.height = 840; const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(f, 0, 0, 600, 840); l.push(m.toDataURL('image/jpeg', .84)); } return l;
  })).entries()) require('fs').writeFileSync(`img/personaje-${i + 1}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  // una carta de cada tipo con su ilustración de ejemplo
  for (const [k, u] of await t.evaluate(async () => {
    const E = { objeto: ['Linterna de aceite', 'Objeto linterna IA'], accion: ['Junto al fuego', 'Accion hoguera IA'], talento: ['Peón contra rey', 'Talento ajedrez IA'], adversario: ['Gaviota furiosa', 'Adversario gaviota IA'], adversario_unico: ['Reina del hielo', 'Unico reina IA'], defecto: ['Miedo a las alturas', 'Defecto altura IA'], peligro: ['Desde el fondo', 'Peligro tentaculos IA'], lugar: ['Isla del faro', 'Lugar faro IA'] }, l = [];
    for (const [k, [titulo, ilustracion]] of Object.entries(E)) { const c = newGNode(k, 0, 0, { data: { titulo, ilustracion } }); cardHTML(resolveCard(c)); await temaListo(); const f = await faceCanvas(resolveCard(c), k === 'lugar' ? 1 : 0, 1, { recorte: 36 }), m = document.createElement('canvas'); m.width = 600; m.height = 840; const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(f, 0, 0, 600, 840); l.push([k, m.toDataURL('image/jpeg', .84)]); } return l;
  })) require('fs').writeFileSync(`img/ejemplo-${k}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  // el Apoyo Historia del ejemplo: anverso, su reverso y la trasera de escenario
  for (const [i, u] of (await t.evaluate(async () => {
    const c = P.nodes.find(n => n.kind === 'apoyo_historia'), l = [];
    for (const [reverso, cara] of [['Historia', 0], ['Historia', 1], ['Trasera de escenario', 1]]) { const r = resolveCard({ ...c, props: { ...c.props, data: { ...c.props.data, reverso } } }); cardHTML(r); await temaListo(); const f = await faceCanvas(r, cara, 1, { recorte: 36 }), m = document.createElement('canvas'); m.width = 600; m.height = 840; const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(f, 0, 0, 600, 840); l.push(m.toDataURL('image/jpeg', .84)); } return l;
  })).entries()) require('fs').writeFileSync(`img/apoyo-${i + 1}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  // muestras de tipos propios
  await t.evaluate(() => ponTema('madera'));
  const tipos = {
    hechizo: [{ nombre: 'Hechizo', color: '#5b3c8e', base: 'arriba', campos: [{ k: 'mana', nombre: 'Maná', clase: 'cifra', color: '#235a8c' }, { k: 'dano', nombre: 'Daño', clase: 'cifra', icono: 'dano', color: '#9b2a26' }, { k: 'alcance', nombre: 'Alcance', clase: 'linea' }, { k: 'al_lanzarlo', nombre: 'Al lanzarlo', clase: 'parrafo' }] },
      { titulo: 'Luz de la escalera', rasgos: 'Fuego. Ritual.', mana: '2', dano: '3', alcance: 'una sala', texto: 'Ilumina la sala hasta tu próximo turno.', al_lanzarlo: 'Roba una carta.', ambientacion: 'Alguien ha dejado la puerta abierta.', ilustracion: 'Escena escalera IA' }],
    vehiculo: [{ nombre: 'Vehículo', color: '#2f5f6e', base: 'abajo', campos: [{ k: 'velocidad', nombre: 'Velocidad', clase: 'cifra', icono: 'destreza', color: '#2c6b38' }, { k: 'casco', nombre: 'Casco', clase: 'cifra', color: '#8a6a2f' }, { k: 'pasajeros', nombre: 'Pasajeros', clase: 'cifra', color: '#235a8c' }] },
      { titulo: 'La Gaviota', rasgos: 'Barco.', velocidad: '4', casco: '6', pasajeros: '3', texto: 'Mueve a todos los pasajeros con el barco.', ambientacion: 'Vieja, lenta y muy querida.', ilustracion: 'Escena costa IA' }],
    edificio: [{ nombre: 'Edificio', color: '#7d4518', base: 'entera', campos: [{ k: 'coste_obra', nombre: 'Coste', clase: 'cifra', color: '#8a6a2f' }, { k: 'produce', nombre: 'Produce', clase: 'linea' }] },
      { titulo: 'El faro', rasgos: 'Costa. Torre.', coste_obra: '5', produce: '1 de luz cada turno', texto: 'Los barcos no pierden velocidad de noche.', ambientacion: 'Se ve desde tres pueblos.', ilustracion: 'Lugar faro IA' }],
  };
  for (const [k, [def, datos]] of Object.entries(tipos)) {
    const u = await t.evaluate(async ([k, def, datos]) => { const pl = plantillaPropia(propioLimpio({ id: 'propio_' + k, ...def }), 'v'), d = { ...pl.defaults, ...datos }, r = { faces: pl.faces, data: d, faceData: [d, d], size: pl.size }; cardHTML(r); await temaListo(); const f = await faceCanvas(r, 0, 1, { recorte: 36 }), m = document.createElement('canvas'); m.width = 600; m.height = 840; const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(f, 0, 0, 600, 840); return m.toDataURL('image/jpeg', .84); }, [k, def, datos]);
    require('fs').writeFileSync(`img/tipo-${k}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  }
  await b.close();
})();
