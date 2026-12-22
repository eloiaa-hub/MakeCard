// Lo que comparten los demás archivos: identificadores, capas nuevas y los iconos de la fuente «Iconos».
// Las plantillas de carta están en plantillas/oficiales/*.json. Coordenadas en píxeles a 300 ppp.
let _nid = 1;
const uid = () => 'n' + Date.now().toString(36) + (_nid++).toString(36);

// Capa nueva con todos sus valores por defecto. Tipos: text, shape, image, icon
const N_DEF = {
  text: { text: '', font: 'Crimson Pro', weight: 400, italic: false, size: 28, color: '#1d1a17', align: 'left', valign: 'top',
    lineHeight: 1.15, letterSpacing: 0, uppercase: false, autofit: false, paraSpacing: 0.35, shadow: '' },
  shape: { kind: 'rect', d: '', fill: '#e8dcc2', stroke: 'none', strokeWidth: 0, radius: 0, texture: 0, evenodd: false },
  image: { src: '', fit: 'cover', posX: 50, posY: 50, scale: 1 },
  icon: { src: '', glyph: '', color: '#1d1a17', repeat: '1', gap: 4 },
};
const N = (type, name, x, y, w, h, props = {}) => ({ id: uid(), type, name, x, y, w, h, rot: 0, opacity: 1, visible: true, locked: false,
  ...clone(N_DEF[type]), ...(type === 'shape' ? { vbW: w, vbH: h } : {}), ...props });

// Iconos de fuentes/Iconos-Regular.ttf (la genera herramientas/iconos.py; el orden de esta lista es el de los caracteres U+E001…)
const GLYPHS = Object.fromEntries(['mente', 'saber', 'fuerza', 'destreza', 'comodin', 'porjugador', 'accion', 'reaccion', 'libre', 'unico', 'defecto', 'fallo', 'exito',
  'sol', 'ojo', 'llave', 'corona', 'guerrero', 'erudito', 'picaro', 'mago', 'explorador', 'neutral', 'salud', 'animo', 'dano', 'miedo'].map((k, i) => [k, String.fromCharCode(0xE001 + i)]));
const GLYPH_LBL = { comodin: 'comodín', porjugador: 'por jugador', accion: 'acción', reaccion: 'reacción', unico: 'único', exito: 'éxito', picaro: 'pícaro', animo: 'ánimo', dano: 'daño' };
