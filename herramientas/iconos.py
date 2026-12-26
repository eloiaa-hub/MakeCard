#!/usr/bin/env python3
"""
Dibuja los iconos de MakeCard. Todo es dibujo propio, hecho con formas geométricas:
  - fuentes/Iconos-Regular.ttf : los iconos que se escriben en los textos ([accion], [mente]…). El orden es el de GLYPHS en app/base.js
  - piezas/Lugares, Fichas, Escenario y Simbolos : los mismos dibujos y otros más como piezas SVG

  pip install shapely fonttools
  python herramientas/iconos.py
Licencia: MIT, como el resto del programa. Coordenadas en una caja de 100 × 100, con la «y» hacia abajo.
"""
import math
from pathlib import Path

from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union

RAIZ = Path(__file__).resolve().parent.parent
PIEZAS = RAIZ / 'piezas'

# ---------- formas ----------
def circ(x, y, r): return Point(x, y).buffer(r, 24)
def pol(*p): return Polygon(p)
def une(*g): return unary_union(g)
def anillo(x, y, r, g): return circ(x, y, r).difference(circ(x, y, r - g))
def linea(g, *p, punta=1): return LineString(p).buffer(g / 2, 12, cap_style=punta, join_style=1)
def redondo(x, y, w, h, r): return box(x + r, y + r, x + w - r, y + h - r).buffer(r, 12)
def gira(g, a, c=(50, 50)): return affinity.rotate(g, a, origin=c)
def mueve(g, x=0, y=0): return affinity.translate(g, x, y)
def escala(g, k, ky=None, c=(50, 50)): return affinity.scale(g, k, ky or k, origin=c)
def suave(g, r=2): return g.buffer(-r, 12).buffer(2 * r, 12).buffer(-r, 12)
def espejo(g): return affinity.scale(g, -1, 1, origin=(50, 50))
def elipse(x, y, rx, ry): return affinity.scale(Point(x, y).buffer(1, 24), rx, ry, origin=(x, y))
def estrella(n, R, r, x=50, y=50, a0=-90):
    return Polygon([(x + (R if i % 2 == 0 else r) * math.cos(math.radians(a0 + 180 * i / n)), y + (R if i % 2 == 0 else r) * math.sin(math.radians(a0 + 180 * i / n))) for i in range(2 * n)])
def regular(n, R, x=50, y=50, a0=-90):
    return Polygon([(x + R * math.cos(math.radians(a0 + 360 * i / n)), y + R * math.sin(math.radians(a0 + 360 * i / n))) for i in range(n)])
def curva(f, a, b, n=60): return [f(a + (b - a) * i / n) for i in range(n + 1)]
def arco(x, y, r, a, b, g): return linea(g, *curva(lambda t: (x + r * math.cos(math.radians(t)), y + r * math.sin(math.radians(t))), a, b), punta=2)
def corazon(x=50, y=50, k=1.0):
    return Polygon(curva(lambda t: (x + k * 2.6 * 16 * math.sin(t) ** 3 / 1.0, y - k * 2.6 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) - 4 * k), 0, 2 * math.pi, 120)).buffer(0)
def gota(x=50, y=58, r=30, alto=50): return une(circ(x, y, r), pol((x - r * .93, y - r * .36), (x, y - alto), (x + r * .93, y - r * .36)))
def persona(x=50, k=1.0):
    cuerpo = une(circ(50, 26, 19), redondo(16, 52, 68, 62, 30).intersection(box(0, 0, 100, 94)))
    return affinity.translate(affinity.scale(cuerpo, k, k, origin=(50, 94)), x - 50, 0)
def luna(x=50, y=50, R=42): return circ(x, y, R).difference(circ(x + R * .48, y - R * .22, R * .82))
def flecha_curva(g=13):
    a = arco(50, 53, 32, -40, 215, g)
    return une(a, pol((58, 8), (94, 30), (56, 47)))
def mano():
    dedos = [redondo(27 + i * 14.5, y, 11.5, 50, 5.7) for i, y in enumerate((16, 7, 11, 23))]
    return une(redondo(27, 44, 55, 48, 16), *dedos, linea(13, (30, 74), (12, 50)))
def espada():
    return gira(une(pol((50, 0), (58, 12), (58, 64), (42, 64), (42, 12)), redondo(24, 64, 52, 9, 4), box(45, 73, 55, 90), circ(50, 93, 7)), 45)

# ---------- iconos de la fuente (mismo orden que GLYPHS en app/base.js) ----------
def ojo():
    f = circ(50, 86, 62).intersection(circ(50, 14, 62))
    return une(f.difference(circ(50, 50, 21)), circ(50, 50, 12))
def llama():
    fuera = Polygon([(52, 2), (60, 20), (78, 38), (84, 62), (74, 84), (50, 96), (26, 84), (16, 62), (24, 40), (36, 30), (40, 40), (50, 26)])
    dentro = Polygon([(50, 50), (62, 66), (62, 80), (50, 87), (38, 80), (38, 68)])
    return suave(fuera, 4).difference(suave(dentro, 3))
def libro():
    izq = pol((8, 20), (30, 16), (47, 25), (47, 86), (30, 77), (8, 80))
    return une(izq, espejo(izq)).difference(une(linea(4, (17, 36), (38, 38)), linea(4, (17, 52), (38, 54)), linea(4, (62, 38), (83, 36)), linea(4, (62, 54), (83, 52))))
def flechas(): return une(*[pol((x, 12), (x + 22, 12), (x + 46, 50), (x + 22, 88), (x, 88), (x + 24, 50)) for x in (8, 46)])
def rayo(): return pol((58, 2), (18, 56), (44, 56), (36, 98), (82, 38), (54, 38))
def aspa(g=20): return une(linea(g, (18, 18), (82, 82), punta=2), linea(g, (82, 18), (18, 82), punta=2))
def sol(): return une(circ(50, 50, 21), *[gira(pol((43, 22), (50, 2), (57, 22)), i * 45) for i in range(8)])
def llave():
    return gira(une(anillo(50, 24, 22, 10), box(45, 44, 55, 98), box(55, 74, 72, 83), box(55, 89, 67, 98)), 40)
def corona(): return une(pol((10, 74), (6, 24), (30, 48), (50, 12), (70, 48), (94, 24), (90, 74)), box(10, 80, 90, 92), circ(6, 22, 6), circ(50, 10, 7), circ(94, 22, 6))
def escudo(): 
    e = suave(pol((12, 10), (50, 2), (88, 10), (86, 54), (72, 78), (50, 98), (28, 78), (14, 54)), 3)
    return e.difference(pol((26, 38), (50, 58), (74, 38), (74, 54), (50, 74), (26, 54)))
def lupa(): return une(anillo(41, 41, 36, 11), linea(16, (68, 68), (91, 91)))
def dado():
    return redondo(8, 8, 84, 84, 16).difference(une(circ(30, 30, 9), circ(70, 30, 9), circ(50, 50, 9), circ(30, 70, 9), circ(70, 70, 9)))
def varita(): return une(linea(12, (10, 90), (54, 46)), estrella(4, 34, 9, 68, 32), estrella(4, 14, 4, 26, 26), estrella(4, 12, 4, 82, 78))
def brujula(): return une(anillo(50, 50, 48, 8), gira(pol((50, 14), (60, 50), (50, 86), (40, 50)), 35).difference(circ(50, 50, 5)))
def neutral(): return regular(4, 48).difference(regular(4, 30)).union(regular(4, 15))
def facetas():
    g = pol((26, 12), (74, 12), (96, 40), (50, 96), (4, 40))
    return g.difference(une(linea(4, (4, 40), (96, 40)), linea(4, (26, 12), (36, 40), (50, 96)), linea(4, (74, 12), (64, 40), (50, 96)), linea(4, (36, 40), (50, 12), (64, 40))))
def espanto(): return estrella(9, 50, 27).difference(une(circ(38, 44, 7), circ(62, 44, 7), elipse(50, 64, 8, 10)))
def exito(): return circ(50, 50, 48).difference(linea(12, (26, 52), (44, 70), (76, 32)))
def persona_nota(): return persona()
ICONOS = {
    'mente': llama(), 'saber': libro(), 'fuerza': espada(), 'destreza': flechas(), 'comodin': estrella(8, 50, 22).difference(circ(50, 50, 10)),
    'porjugador': persona(), 'accion': une(pol((38, 6), (94, 50), (38, 94)), box(4, 34, 42, 66)), 'reaccion': flecha_curva(), 'libre': rayo(), 'unico': estrella(5, 50, 21, 50, 54),
    'defecto': anillo(50, 50, 48, 11).union(linea(11, (20, 20), (80, 80))), 'fallo': aspa(), 'exito': exito(),
    'sol': sol(), 'ojo': ojo(), 'llave': llave(), 'corona': corona(),
    'guerrero': escudo(), 'erudito': lupa(), 'picaro': dado(), 'mago': varita(), 'explorador': brujula(), 'neutral': neutral(),
    'salud': corazon(), 'animo': facetas(), 'dano': gota(), 'miedo': espanto(),
}

# ---------- lugares, escenario y ranuras (solo como pieza) ----------
def trebol(): return une(circ(50, 28, 22), circ(27, 58, 22), circ(73, 58, 22), pol((46, 50), (54, 50), (62, 96), (38, 96)))
def reloj(): return une(pol((18, 8), (82, 8), (54, 50), (82, 92), (18, 92), (46, 50)), redondo(12, 2, 76, 10, 4), redondo(12, 88, 76, 10, 4))
def onda(): return une(*[linea(13, *curva(lambda t: (6 + 88 * t, y + 10 * math.sin(t * 4 * math.pi)), 0, 1)) for y in (30, 52, 74)])
LUGARES = {
    'Círculo': ('#b5452f', circ(50, 50, 44)), 'Cuadrado': ('#2f6f9b', box(12, 12, 88, 88)), 'Triángulo': ('#3f7d3f', pol((50, 8), (94, 86), (6, 86))), 'Rombo': ('#8a5a1f', regular(4, 48)),
    'Cruz': ('#7a3d86', une(box(36, 6, 64, 94), box(6, 36, 94, 64))), 'Luna': ('#31447f', luna(46, 50, 44)), 'Estrella': ('#a37a12', estrella(5, 50, 20, 50, 53)), 'Corazón': ('#a62c4a', corazon()),
    'Hexágono': ('#2c7f78', regular(6, 48)), 'Gota': ('#2b7ea8', gota(50, 62, 32, 58)), 'Flecha': ('#6a6f1f', une(pol((50, 4), (92, 50), (8, 50)), box(34, 46, 66, 96))), 'Reloj': ('#6b4a33', reloj()),
    'Onda': ('#1f6f63', onda()), 'Anillo': ('#8f3f6b', anillo(50, 50, 45, 17)), 'Trébol': ('#4b6b2a', trebol()),
}
def faro():
    t = une(pol((36, 40), (64, 40), (72, 96), (28, 96)), box(38, 20, 62, 36), pol((34, 20), (50, 4), (66, 20)), box(32, 35, 68, 41))
    return une(t.difference(une(pol((34, 56), (66, 56), (68, 68), (32, 68)))), pol((70, 24), (98, 14), (98, 40), (70, 32)), pol((30, 24), (2, 14), (2, 40), (30, 32)))
def ola():
    return suave(une(*[mueve(anillo(30, 40, 28, 12).intersection(box(0, 0, 60, 46)), x, 8) for x in (0, 36)], onda_baja()), 1)
def onda_baja(): return une(*[linea(10, *curva(lambda t: (6 + 88 * t, y + 6 * math.sin(t * 5 * math.pi)), 0, 1)) for y in (68, 86)])
def arbol(): return une(pol((50, 2), (76, 34), (24, 34)), pol((50, 20), (84, 60), (16, 60)), pol((50, 42), (92, 84), (8, 84)), box(43, 80, 57, 98))
def torre(): return une(box(22, 30, 78, 96), box(14, 12, 28, 34), box(43, 12, 57, 34), box(72, 12, 86, 34), box(14, 26, 86, 38)).difference(une(redondo(41, 66, 18, 40, 9), box(46, 46, 54, 58)))
def montana(): return pol((2, 90), (36, 24), (52, 54), (66, 36), (98, 90)).difference(pol((36, 24), (46, 43), (38, 50), (32, 44), (25, 46)))
def ancla(): return une(anillo(50, 16, 14, 7), box(45, 28, 55, 92), box(28, 36, 72, 45), arco(50, 52, 38, 10, 170, 10), pol((2, 62), (20, 46), (24, 70)), pol((98, 62), (80, 46), (76, 70)))
ESCENARIO = {'Icono escenario': regular(6, 48).difference(regular(6, 34)).union(estrella(6, 24, 12)), 'Icono conjunto': estrella(4, 50, 20).difference(circ(50, 50, 9)), 'Escenario faro': faro(),
             'Conjunto ola': ola(), 'Conjunto árbol': arbol(), 'Conjunto torre': torre(), 'Conjunto montaña': montana(), 'Conjunto ancla': ancla()}
def camiseta(): return pol((30, 14), (42, 14), (50, 22), (58, 14), (70, 14), (94, 34), (82, 50), (74, 44), (74, 90), (26, 90), (26, 44), (18, 50), (6, 34))
def bota(): return suave(pol((28, 6), (60, 6), (60, 54), (90, 68), (92, 90), (28, 90)), 3).difference(box(26, 78, 94, 82))
def sombrero(): return une(elipse(50, 74, 48, 13), suave(pol((26, 74), (32, 24), (50, 30), (68, 24), (74, 74)), 3)).difference(box(20, 58, 80, 66))
def mascara(): return suave(pol((10, 18), (50, 24), (90, 18), (86, 58), (50, 96), (14, 58)), 4).difference(une(elipse(32, 46, 11, 7), elipse(68, 46, 11, 7), linea(5, (38, 72), (50, 76), (62, 72))))
def sortija(): return une(anillo(50, 64, 32, 10), pol((36, 6), (64, 6), (72, 18), (50, 38), (28, 18)))
def amuleto(): return une(arco(50, 14, 34, 20, 160, 6), regular(4, 34, 50, 64).difference(circ(50, 64, 12)))
par = lambda g: une(mueve(escala(g, .62), -22, 6), mueve(escala(espejo(g), .62), 22, 6))
RANURAS = {'mano': mano(), 'manos': par(mano()), 'magia': estrella(6, 48, 24).difference(circ(50, 50, 12)), 'magias': par(estrella(6, 48, 24).difference(circ(50, 50, 12))), 'aliado': persona(),
           'cuerpo': camiseta(), 'accesorio': sortija(), 'amuleto': amuleto(), 'cabeza': sombrero(), 'pie': bota(), 'mascara': mascara(), 'vacia': None}
CLASE = {'guerrero': '#2f5f9e', 'erudito': '#a8741a', 'picaro': '#2f7a45', 'mago': '#6a3d86', 'explorador': '#a33a2a', 'neutral': '#6f6a62', 'multiclase': '#b08a2e', 'especialista': '#2c6f72', 'defecto': '#3a3a42'}

# ---------- salida ----------
def anillos(g):
    g = g.simplify(0.06)
    for p in (g.geoms if isinstance(g, MultiPolygon) else [g]):
        yield list(p.exterior.coords)[:-1], False
        for h in p.interiors:
            yield list(h.coords)[:-1], True
def camino(g, k=1.0, dx=0, dy=0):
    n = lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')
    return ''.join('M' + 'L'.join(f'{n(x * k + dx)} {n(y * k + dy)}' for x, y in r) + 'Z' for r, _ in anillos(g))
def svg(ruta, cuerpo, w=100, h=100, px=300):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{round(px * w / max(w, h))}" height="{round(px * h / max(w, h))}" viewBox="0 0 {w} {h}">{cuerpo}</svg>\n', encoding='utf-8')
def mancha(g, color, k=1.0, dx=0, dy=0, extra=''): return f'<path fill="{color}" fill-rule="evenodd" {extra}d="{camino(g, k, dx, dy)}"/>'
def disco(color, oro='#d9c08a'):
    return f'<circle cx="50" cy="50" r="48" fill="{color}"/><circle cx="50" cy="50" r="46.5" fill="none" stroke="{oro}" stroke-width="3"/><circle cx="50" cy="50" r="41.5" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1.5"/>'

def piezas():
    for n, (c, g) in LUGARES.items():
        svg(PIEZAS / 'Lugares' / f'{n}.svg', f'<circle cx="50" cy="50" r="48" fill="{c}"/><circle cx="50" cy="50" r="46" fill="none" stroke="#f3e8cf" stroke-width="3.5"/>' + mancha(g, '#f7efdc', .56, 22, 22))
    for n, c in (('sol', '#a8741a'), ('ojo', '#31447f'), ('llave', '#3f6b3f'), ('corona', '#7a3d86'), ('fallo', '#9b2a26'), ('exito', '#2c6f72')):
        svg(PIEZAS / 'Fichas' / f'Ficha {n}.svg', disco(c) + mancha(ICONOS[n], '#f7efdc', .56, 22, 22))
    for n, g in ESCENARIO.items():
        svg(PIEZAS / 'Escenario' / f'{n}.svg', mancha(g, '#1d1a17'))
    S = PIEZAS / 'Simbolos'
    svg(S / 'dano.svg', mancha(ICONOS['dano'], '#a3221c', 1, 0, 0, 'stroke="#f3e2c8" stroke-width="5" paint-order="stroke" '), 100, 100)
    svg(S / 'miedo.svg', mancha(ICONOS['miedo'], '#2c4f93', .92, 4, 4, 'stroke="#f3e2c8" stroke-width="5" paint-order="stroke" '))
    svg(S / 'salud.svg', mancha(ICONOS['salud'], '#a3221c', .98, 1, 1, 'stroke="#f3e2c8" stroke-width="5" paint-order="stroke" '))
    svg(S / 'animo.svg', mancha(pol((26, 12), (74, 12), (96, 40), (50, 96), (4, 40)), '#2c4f93', .94, 3, 3, 'stroke="#f3e2c8" stroke-width="5" paint-order="stroke" '))
    for n, g in RANURAS.items():
        svg(S / f'ranura_{n}.svg', f'<rect x="4" y="4" width="92" height="92" rx="20" fill="#efe3c8"/><rect x="6" y="6" width="88" height="88" rx="18" fill="none" stroke="#5c4a30" stroke-width="4"/>' + (mancha(g, '#3b2f1e', .62, 19, 19) if g is not None else ''))
    for n, c in CLASE.items():
        ico = {'multiclase': 'unico', 'especialista': 'comodin'}.get(n, n)
        svg(S / f'clase_{n}.svg', disco(c) + mancha(ICONOS[ico], '#f7efdc', .54, 23, 23))
        svg(S / f'coste_{n}.svg', disco(c) + mancha(ICONOS[ico], '#ffffff', .7, 15, 15, 'fill-opacity=".13" '))
        svg(S / f'caja_{n}.svg', f'<path d="M0 3H104Q133 3 133 39.500Q133 76 104 76H0Z" fill="{c}"/><path d="M0 8H102Q126 8 126 39.500Q126 71 102 71H0Z" fill="#efe3c8"/>', 136, 79)
    for n in range(6):
        svg(S / f'nivel_{n}.svg', ''.join(f'<circle cx="{10 + 20 * i}" cy="10" r="7" fill="{"#f4d27a" if i < n else "#00000055"}" stroke="#1d1a17" stroke-width="2"/>' for i in range(5)), 100, 20)
    svg(S / 'cinta_subtitulo.svg', '<path d="M12 1H388L399 20 388 39H12L1 20Z" fill="#efe3c8" stroke="#5c4a30" stroke-width="2"/>', 400, 40, 800)

def logos():
    """Icono de cada programa: dos cartas, con el rombo de las plantillas los nodos del escenario o la hoja con nueve cartas."""
    for n, c, dentro in (('makecard', '#a8324f', regular(4, 21, 57, 55).difference(regular(4, 10, 57, 55))),
                         ('esccard', '#1f6fb2', une(circ(45, 40, 7), circ(69, 55, 7), circ(45, 70, 7), linea(4, (45, 40), (69, 55)), linea(4, (45, 70), (69, 55)))),
                         ('printcard', '#a85f12', une(*(redondo(x, y, 8, 11, 1) for x in (41, 53, 65) for y in (34, 49.5, 65))))):
        detras = gira(redondo(20, 14, 50, 70, 8), -14, (45, 49))
        svg(RAIZ / 'app' / f'icono-{n}.svg', mancha(detras, '#d9c08a') + mancha(redondo(31, 16, 52, 78, 8), c) + mancha(redondo(35, 20, 44, 70, 5), '#f7efdc') + mancha(dentro, c), px=256)

def fuente():
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    ALTO, UPM = 760, 1000  # los iconos ocupan 760 unidades de alto, desde un poco por debajo de la línea base
    nombres, glifos, medidas, cmap = ['.notdef', 'space'], {}, {'.notdef': (500, 0), 'space': (300, 0)}, {32: 'space'}
    for n in nombres:
        glifos[n] = TTGlyphPen(None).glyph()
    for i, (n, g) in enumerate(ICONOS.items()):
        x0, _, x1, _ = g.bounds; k, pen = ALTO / 100, TTGlyphPen(None)
        for r, hueco in anillos(g):
            area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1]))
            if (area > 0) == hueco:  # exterior en el sentido del reloj, huecos al revés
                r = r[::-1]
            p = [(round((x - x0) * k + 40), round(ALTO - y * k - 60)) for x, y in r]
            pen.moveTo(p[0]); [pen.lineTo(q) for q in p[1:]]; pen.closePath()
        nombres.append(n); glifos[n] = pen.glyph(); medidas[n] = (round((x1 - x0) * k + 80), 40); cmap[0xE001 + i] = n
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(nombres); fb.setupCharacterMap(cmap); fb.setupGlyf(glifos)
    fb.setupHorizontalMetrics(medidas); fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({'familyName': 'Iconos', 'styleName': 'Regular', 'copyright': 'Dibujos propios de MakeCard. Licencia MIT.', 'licenseDescription': 'MIT', 'psName': 'Iconos-Regular', 'fullName': 'Iconos Regular', 'version': 'Version 1.0', 'uniqueFontIdentifier': 'MakeCard Iconos 1.0'})
    fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200); fb.setupPost()
    fb.font['head'].created = fb.font['head'].modified = 3849984000  # fecha fija: el archivo solo cambia si cambian los dibujos
    fb.font.recalcTimestamp = False
    fb.save(RAIZ / 'fuentes' / 'Iconos-Regular.ttf')

if __name__ == '__main__':
    piezas(); logos(); fuente()
    print(f'{len(ICONOS)} iconos en la fuente y {sum(1 for _ in PIEZAS.rglob("*.svg"))} piezas SVG en total')
