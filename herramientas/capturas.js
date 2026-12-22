// Capturas de la página principal (img/). Necesita Node y Playwright, y la carpeta servida en una dirección local:
//   python -m http.server 8123          (en otra ventana)
//   node herramientas/capturas.js http://localhost:8123
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8123';
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2 });
  const foto = (p, n) => p.screenshot({ path: `img/${n}.jpg`, type: 'jpeg', quality: 82 });
  const abre = async u => { const p = await c.newPage(); p.on('dialog', d => d.accept()); await p.goto(`${base}/${u}`); await p.waitForSelector('body:not(.cargando)'); await p.waitForTimeout(500); return p; };
  const e = await abre('esccard.html');
  await e.click('#btnExample'); await e.waitForTimeout(600); await e.click('#gfit'); await e.waitForTimeout(600); await foto(e, 'esccard-nodos');
  await e.click('#gtabs [data-tab="mapa"]'); await e.waitForTimeout(500); await e.click('.bcard >> nth=0'); await e.waitForTimeout(500); await foto(e, 'esccard-lugares');
  await e.click('#btnHoja'); await e.waitForTimeout(600); for (let i = 0; i < 3; i++) await e.click('#hoja [data-t="+"]'); await e.waitForTimeout(500); await foto(e, 'esccard-hoja');
  await e.evaluate(() => { document.querySelector('#hoja').style.display = 'none'; });
  await e.click('#gtabs [data-tab="personajes"]'); await e.waitForTimeout(400); await e.dblclick('.bcard >> nth=0'); await e.waitForTimeout(700); await foto(e, 'esccard-carta');
  const m = await abre('makecard.html');
  await m.locator('#comps .comp', { hasText: 'Personaje' }).click(); await m.waitForTimeout(500);
  await m.locator('#layers li', { hasText: 'Nombre' }).first().click(); await m.waitForTimeout(400); await foto(m, 'makecard');
  await m.locator('#comps .comp', { hasText: 'Lugar' }).click(); await m.waitForTimeout(400); await m.click('.orienta button >> nth=1'); await m.waitForTimeout(500); await foto(m, 'makecard-horizontal');
  await b.close();
})();
