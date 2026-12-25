// Imágenes de primera-carta.html (img/primera-*.jpg) y de primera-carta-en.html (img/en/). Sigue los cinco pasos de la guía en un navegador vacío
// y comprueba que cada uno funciona. Necesita lo mismo que capturas.js:
//   python -m http.server 8123          (en otra ventana)
//   node herramientas/primera-carta.js http://localhost:8123
const { chromium } = require('playwright'), fs = require('fs');
const base = process.argv[2] || 'http://localhost:8123';
const DATOS = {
  es: { proyecto: 'Mi primer juego', titulo: 'Araña del desván', combate: '3', vida: '2', evitar: '4', rasgos: 'Bestia. Desván.', texto: 'Cazador.\n**Obligado** – Cuando esta araña te ataque: pierdes 1 [accion].', ambientacion: 'Primero oyes las patas. Luego, nada.', herida: '1', miedo: '2', ilustrador: 'Tu nombre' },
  en: { proyecto: 'My first game', titulo: 'Attic Spider', combate: '3', vida: '2', evitar: '4', rasgos: 'Beast. Attic.', texto: 'Hunter.\n**Forced** – When this spider attacks you: lose 1 [accion].', ambientacion: 'First you hear the legs. Then, nothing.', herida: '1', miedo: '2', ilustrador: 'Your name' },
};
// recuadros rojos numerados encima de lo que hay que pulsar
const marcas = l => { document.querySelectorAll('.marcaGuia').forEach(e => e.remove()); l.forEach((r, i) => { const m = document.createElement('div'); m.className = 'marcaGuia';
  m.style.cssText = `position:fixed;z-index:99999;pointer-events:none;border:3px solid #d4271b;border-radius:8px;left:${r.x - 4}px;top:${r.y - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;box-sizing:border-box`;
  m.innerHTML = `<b style="position:absolute;right:-13px;${r.y < 20 ? 'bottom' : 'top'}:-13px;width:26px;height:26px;border-radius:50%;background:#d4271b;color:#fff;font:700 16px/26px system-ui,sans-serif;text-align:center">${i + 1}</b>`; document.body.append(m); }); };

async function guia(b, idioma) {
  const d = DATOS[idioma], c = await b.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 2, acceptDownloads: true }), p = await c.newPage(), sale = `img/${idioma === 'en' ? 'en/' : ''}primera-`;
  p.setDefaultTimeout(20000); p.on('pageerror', e => { throw e; });
  const caja = k => p.locator('.fgroup .field:visible').filter({ has: p.locator('.key', { hasText: `{${k}}` }) }).first(), lista = p.locator('.fgroup .field:visible select').first();
  const foto = async (n, m, clip) => { await p.waitForFunction('!TM.trabajo'); await p.waitForTimeout(900); await p.evaluate(marcas, await Promise.all(m.map(x => x.boundingBox()))); await p.screenshot({ path: `${sale}${n}.jpg`, type: 'jpeg', quality: 82, clip }); await p.evaluate(marcas, []); };
  // 1. añadir la carta
  await p.goto(`${base}/esccard.html?idioma=${idioma}`); await p.waitForSelector('body:not(.cargando)'); await p.waitForFunction('!TM.trabajo'); await p.waitForTimeout(500);
  const tab = p.locator('#gtabs [data-tab="adversarios"]'), nueva = p.locator('#comps .comp').first();
  await tab.click(); await nueva.click(); await p.waitForTimeout(1200); await foto('1', [tab, nueva, p.locator('.bcard').first()], { x: 0, y: 0, width: 1360, height: 735 });
  // 2. escribir
  await p.setViewportSize({ width: 1360, height: 1045 }); await p.locator('.bcard').first().dblclick();
  for (const k of ['titulo', 'combate', 'vida', 'evitar', 'rasgos', 'texto', 'ambientacion', 'herida', 'miedo', 'ilustrador']) { const e = caja(k).locator('input,textarea').first(); await e.fill(d[k]); await e.press('Tab'); }
  await lista.scrollIntoViewIfNeeded(); const editor = { x: 330, y: 225, width: 1030, height: 795 };
  await foto('2', [caja('combate'), caja('titulo'), caja('texto')], editor);
  // 3. la ilustración: una del programa o la tuya
  await lista.selectOption('Adversario arana IA'); await p.waitForTimeout(1200); await foto('3', [lista, p.locator('#btnLib')], { x: 330, y: 0, width: 1030, height: 1020 });
  const [f] = await Promise.all([p.waitForEvent('filechooser'), p.click('#btnLib')]); await f.setFiles({ name: 'Mi foto.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync('piezas/Ejemplo/Escena noche IA.jpg') }); await p.waitForTimeout(1200);
  if (!await lista.evaluate(s => [...s.options].some(o => o.textContent.includes('Mi foto')))) throw Error('la imagen subida no sale en la lista'); console.log(idioma, 'imagen propia: sale en la lista');
  // 4. guardar el archivo
  await p.setViewportSize({ width: 1360, height: 850 }); await p.fill('#pname', d.proyecto); await p.locator('#pname').press('Tab');
  const [a] = await Promise.all([p.waitForEvent('download'), p.click('#btnBajar')]); console.log(idioma, 'archivo:', a.suggestedFilename());
  await foto('4', [p.locator('#pname'), p.locator('#btnBajar')], { x: 0, y: 0, width: 1360, height: 225 });
  // 5. la carta en PNG y la hoja A4
  await tab.click(); await p.locator('.bcard').first().click(); await p.waitForTimeout(1000);
  const png = p.locator('#inspector button', { hasText: 'PNG' }).first(); await foto('5', [png, p.locator('#btnPrint')], { x: 400, y: 0, width: 960, height: 830 });
  const bajados = []; p.on('download', x => bajados.push(x)); await png.click(); await p.waitForTimeout(4000); console.log(idioma, 'PNG:', bajados.map(x => x.suggestedFilename()).join(', '));
  const carta = fs.readFileSync(await bajados.find(x => x.suggestedFilename().endsWith('-a.png')).path()).toString('base64');
  fs.writeFileSync(`${sale}carta.jpg`, Buffer.from(await p.evaluate(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const m = document.createElement('canvas'); m.width = 600; m.height = 840; const x = m.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 36, 36, i.width - 72, i.height - 72, 0, 0, 600, 840); return m.toDataURL('image/jpeg', .86).split(',')[1]; }, carta), 'base64')); // sin la sangre
  await p.click('#btnPrint'); const [h] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#modal [data-f="pdf"]')]); console.log(idioma, 'hoja:', h.suggestedFilename());
}
(async () => { const b = await chromium.launch(); await Promise.all(Object.keys(DATOS).map(i => guia(b, i))); await b.close(); })().catch(e => { console.error(e); process.exit(1); });
