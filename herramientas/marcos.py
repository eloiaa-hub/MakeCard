#!/usr/bin/env python3
"""
Dibuja los marcos y las traseras de MakeCard (piezas/Marcos) y las plantillas oficiales que falten (plantillas/oficiales).
Cada cara se describe una sola vez: el mismo código pone el dibujo del marco y las capas que van encima, y así coinciden siempre.

  python herramientas/marcos.py               redibuja los marcos; no toca las plantillas que ya existen
  python herramientas/marcos.py --plantillas  además vuelve a hacer TODAS las plantillas oficiales (se pierden los cambios que tengan)
  python herramientas/recursos.py             después: pone al día recursos.json, que es lo que lee la versión web

Medidas en píxeles a 300 ppp con 36 px de sangrado por lado: 822 × 1122 en vertical y 1122 × 822 en horizontal.
Licencia: MIT, como el resto del programa.
"""
import json
import sys
from pathlib import Path

from iconos import CLASE, ICONOS, camino, estrella, gira, regular

RAIZ = Path(__file__).resolve().parent.parent
MARCOS, PLANTILLAS = RAIZ / 'piezas' / 'Marcos', RAIZ / 'plantillas' / 'oficiales'
TINTA, CREMA, ORO = '#231f20', '#f7efdc', '#cda961'
TAM = {'v': (822, 1122), 'h': (1122, 822)}
COLOR = {'ficha_escenario': '#5f4d2e', 'amenaza': '#7c2a28', 'objetivo': '#2a557f', 'lugar': '#2f5f39', 'peligro': '#4f3466', 'adversario': '#6f3029', 'adversario_unico': '#7d4518',
         'defecto': '#3a3a42', 'historia': '#51456c', 'texto': '#2a585b', 'trasera_escenario': '#4a2b50', 'trasera_jugador': '#24455f'}


def mezcla(c, con, t):
    """Mezcla dos colores #rrggbb: t = 0 deja el primero, t = 1 el segundo."""
    a, b = ([int(x[i:i + 2], 16) for i in (1, 3, 5)] for x in (c, con))
    return '#' + ''.join(f'{round(p + (q - p) * t):02x}' for p, q in zip(a, b))


class Cara:
    """Una cara de carta: a la vez el dibujo del marco (SVG) y la lista de capas de la plantilla."""

    def __init__(self, o, color, nombre='Anverso', campo_marco='marco'):
        self.o, (self.W, self.H), self.color, self.nombre, self.campo = o, TAM[o], color, nombre, campo_marco
        self.huecos, self.dibujo, self.capas, self.fondo = [], [], [], []

    # ----- dibujo -----
    def pon(self, svg):
        self.dibujo.append(svg)

    def arte(self, x, y, w, h, campo='ilustracion'):
        """Ventana transparente del marco con la ilustración debajo."""
        self.huecos.append((x, y, w, h))
        self.pon(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="none" stroke="{ORO}" stroke-width="3"/>')
        self.fondo.append(capa_img('Ilustración', x - 6, y - 6, w + 12, h + 12, '{%s}' % campo, fit='cover', hideMissing=False, locked=False))

    def panel(self, x, y, w, h, corte=18, ventana=None):
        """Papel claro con las esquinas cortadas, doble línea y un rombo en cada esquina. ventana = hueco (x, y, w, h) para ver la ilustración a través."""
        def p(m):
            a, b, c, d, k = x + m, y + m, x + w - m, y + h - m, corte - m * .4
            return f'M{a + k:.1f} {b}H{c - k:.1f}L{c} {b + k:.1f}V{d - k:.1f}L{c - k:.1f} {d}H{a + k:.1f}L{a} {d - k:.1f}V{b + k:.1f}Z'
        hueco = 'M{} {}h{}v{}h-{}Z'.format(ventana[0], ventana[1], ventana[2], ventana[3], ventana[2]) if ventana else ''
        self.pon(f'<path d="{p(0)}{hueco}" fill="url(#papel)" fill-rule="evenodd" stroke="{ORO}" stroke-width="3"/><path d="{p(8)}" fill="none" stroke="{self.color}" stroke-opacity=".55" stroke-width="1.6"/>')
        for a, b in ((x + 15, y + 15), (x + w - 15, y + 15), (x + 15, y + h - 15), (x + w - 15, y + h - 15)):
            self.pon(f'<path d="M{a} {b - 5}L{a + 5} {b}L{a} {b + 5}L{a - 5} {b}Z" fill="{self.color}"/>')

    def banda(self, x, y, w, h, punta=22):
        """Cinta del título, con los extremos en punta."""
        def p(m):
            return f'M{x + punta + m * .6:.1f} {y + m}H{x + w - punta - m * .6:.1f}L{x + w - m * 1.5:.1f} {y + h / 2}L{x + w - punta - m * .6:.1f} {y + h - m}H{x + punta + m * .6:.1f}L{x + m * 1.5:.1f} {y + h / 2}Z'
        self.pon(f'<path d="{p(0)}" fill="url(#cinta)" stroke="{ORO}" stroke-width="3"/><path d="{p(6)}" fill="none" stroke="{self.color}" stroke-opacity=".5" stroke-width="1.5"/>')

    def pestana(self, x, y, w, h):
        self.pon(f'<path d="M{x + 10} {y}H{x + w - 10}L{x + w} {y + h / 2}L{x + w - 10} {y + h}H{x + 10}L{x} {y + h / 2}Z" fill="{CREMA}" stroke="{self.color}" stroke-width="3"/>')

    def medalla(self, cx, cy, r=42):
        self.pon(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{CREMA}" stroke="{ORO}" stroke-width="4"/><circle cx="{cx}" cy="{cy}" r="{r - 6}" fill="none" stroke="{self.color}" stroke-width="1.6"/>')

    def placa(self, cx, cy, icono, color, r=54):
        """Rombo redondeado para una cifra, con su icono pequeño debajo."""
        g = regular(4, r, cx, cy).buffer(9)
        self.pon(f'<path d="{camino(g)}" fill="{color}" stroke="{ORO}" stroke-width="3"/><path d="{camino(g.buffer(-7))}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1.5"/>')
        self.sello(cx, cy + r - 2, icono, color)

    def sello(self, cx, cy, icono, color, r=17):
        k = r * .0125
        self.pon(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{CREMA}" stroke="{ORO}" stroke-width="2"/><path fill="{color}" fill-rule="evenodd" d="{camino(ICONOS[icono], k, cx - 50 * k, cy - 50 * k)}"/>')

    def disco(self, cx, cy, r, color):
        self.pon(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{color}" stroke="{ORO}" stroke-width="4"/><circle cx="{cx}" cy="{cy}" r="{r - 7}" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.5"/>')

    # ----- capas -----
    def txt(self, nombre, texto, x, y, w, h, size, base=None, **p):
        """Texto. base = altura de la primera línea desde el borde de arriba de la caja; sin base se centra a lo alto."""
        n = {'type': 'text', 'name': nombre, 'x': x, 'y': y, 'w': w, 'h': h, 'text': texto, 'font': 'Crimson Pro', 'weight': 400, 'italic': False, 'size': size, 'color': TINTA, 'align': 'center',
             'valign': 'baseline' if base is not None else 'middle', 'lineHeight': 1.15, 'letterSpacing': 0, 'uppercase': False, 'autofit': False, 'paraSpacing': .35, 'shadow': ''}
        if base is not None:
            n['base'] = base
        self.capas.append({**n, **p})

    def img(self, nombre, x, y, w, h, src, **p):
        self.capas.append(capa_img(nombre, x, y, w, h, src, **{'locked': False, **p}))

    def ico(self, nombre, x, y, w, h, src, **p):
        self.capas.append({'type': 'icon', 'name': nombre, 'x': x, 'y': y, 'w': w, 'h': h, 'src': src, 'glyph': '', 'color': '#1d1a17', 'repeat': '1', 'gap': 4, **p})

    # ----- conjuntos que se repiten -----
    def titulo(self, x, y, w, h=72, texto='{titulo}', size=50, **p):
        self.banda(x, y, w, h)
        self.txt('Nombre', texto, x + 32, y, w - 64, h, size, round(h * .69, 1), font='Teutonic', autofit=True, escX=106, **p)

    def set(self, cx, cy, r=42):
        self.medalla(cx, cy, r)
        k = r * .62
        self.ico('Icono de colección', cx - k, cy - k, 2 * k, 2 * k, '{icono_set}')

    def tipo(self, x, y, w, h=38, texto='{tipo}', nombre='Tipo de carta', size=22):
        self.pestana(x, y, w, h)
        self.txt(nombre, texto, x + 10, y, w - 20, h, size, round(h * .69, 1), weight=700, uppercase=True, letterSpacing=.6, autofit=True)

    def subtipo(self, x, y, w, h=34):
        self.txt('Subtipo', '{subtipo}', x, y, w, h, 24, 25, weight=700, autofit=True)

    def rasgos(self, x, y, w, campo='rasgos'):
        self.txt('Rasgos', '{%s}' % campo, x, y, w, 42, 29.5, 31, weight=700, italic=True, autofit=True)

    def texto(self, x, y, w, h, texto='{texto}\n>{ambientacion}', nombre='Texto', size=33.4, **p):
        self.txt(nombre, texto, x, y, w, h, size, round(size, 1), **{**dict(align='left', lineHeight=1.02, paraSpacing=.27, autofit=True, minSize=20, flavorSize=.92), **p})

    def cifra(self, nombre, texto, cx, cy, size=52, w=140, **p):
        self.txt(nombre, texto, cx - w / 2, round(cy - size * .75, 1), w, round(size * 1.5, 1), size,
                 **{**dict(base=round(size * 1.103, 1), font='Belgrano', color='#fffaf0', stroke='#1b1718', strokeWidth=5, glyphScale=.62, glyphRaise=.42), **p})

    def pie(self, autor=True):
        """Créditos y número en la franja oscura de abajo."""
        y, W = self.H - 73, self.W
        base = dict(size=18, base=20, color='#ffffff', weight=600)
        if autor:
            self.txt('Autor', 'Ilus.: {ilustrador}', 66, y, 270, 30, align='left', autofit=True, **base)
            self.txt('Copyright', '{copyright}', W / 2 - 100 + 20, y, 210, 30, autofit=True, **base)
        else:
            self.txt('Copyright', '{copyright}', 66, y, 330, 30, align='left', autofit=True, **base)
        self.txt('Nº en la colección', '{posicion}', W - 242, y, 96, 30, **base)
        self.ico('Icono de escenario', W - 138, y + 1, 26, 26, '{icono_escenario}', tint='#ffffff')
        self.txt('Nº único', '{numero}{cara}', W - 106, y, 56, 30, align='left', **base)

    # ----- resultado -----
    def svg(self):
        W, H, c = self.W, self.H, self.color
        hueco = ''.join(f'M{x + 10} {y}h{w - 20}q10 0 10 10v{h - 20}q0 10 -10 10h{20 - w}q-10 0 -10 -10v{20 - h}q0 -10 10 -10Z' for x, y, w, h in self.huecos)
        borde = f'M0 0H{W}V{H}H0Z{hueco}'
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><defs>'
                f'<linearGradient id="fondo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{mezcla(c, "#ffffff", .1)}"/><stop offset=".5" stop-color="{mezcla(c, "#000000", .18)}"/><stop offset="1" stop-color="{mezcla(c, "#000000", .42)}"/></linearGradient>'
                f'<linearGradient id="papel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6eedb"/><stop offset="1" stop-color="#e9dbbb"/></linearGradient>'
                f'<linearGradient id="cinta" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf5e6"/><stop offset="1" stop-color="{mezcla("#e6d5af", c, .12)}"/></linearGradient>'
                f'<pattern id="trama" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M12 2L22 12L12 22L2 12Z" fill="none" stroke="#fff" stroke-opacity=".07" stroke-width="1.5"/></pattern></defs>'
                f'<path fill="url(#fondo)" fill-rule="evenodd" d="{borde}"/><path fill="url(#trama)" fill-rule="evenodd" d="{borde}"/>'
                f'<rect x="46" y="46" width="{W - 92}" height="{H - 92}" rx="16" fill="none" stroke="{ORO}" stroke-opacity=".55" stroke-width="1.8"/>' + ''.join(self.dibujo) + '</svg>\n')

    def cara(self):
        nodos = [*self.fondo, capa_img('Marco', 0, 0, self.W, self.H, '{%s}' % self.campo), *self.capas]
        return {'name': self.nombre, 'nodes': [{'id': f'{"a" if self.campo == "marco" else "b"}{i}', **{k: round(v, 1) if isinstance(v, float) and k in 'xywh' else v for k, v in {'rot': 0, 'opacity': 1, 'visible': True, 'locked': False, **n}.items()}} for i, n in enumerate(nodos, 1)]}


def capa_img(nombre, x, y, w, h, src, **p):
    return {'type': 'image', 'name': nombre, 'x': x, 'y': y, 'w': w, 'h': h, 'src': src, 'fit': 'stretch', 'posX': 50, 'posY': 50, 'scale': 1, 'hideMissing': True, 'locked': True, **p}


def reverso_trasera(o):
    W, H = TAM[o]
    return {'name': 'Reverso', 'nodes': [{'id': 'b1', 'rot': 0, 'opacity': 1, 'visible': True, **capa_img('Trasera', 0, 0, W, H, '{trasera}', hideMissing=False)}]}


# ==================== las caras, una función por tipo ====================
def peligro(o, color, sub=False):
    c = Cara(o, color)
    if o == 'v':
        c.arte(56, 56, 710, 540); c.panel(56, 572, 710, 468); c.set(411, 560); c.tipo(301, 606, 220); c.titulo(78, 652, 666)
        y = 728
        if sub: c.subtipo(161, y - 2, 500); y += 28
        c.rasgos(106, y, 610); c.texto(86, y + 38, 650, 1026 - y - 38)
    else:
        c.arte(56, 56, 460, 682); c.panel(500, 56, 566, 682); c.set(783, 98); c.tipo(673, 146, 220); c.titulo(522, 194, 522, size=46)
        y = 270
        if sub: c.subtipo(583, y - 2, 400); y += 28
        c.rasgos(530, y, 506); c.texto(530, y + 40, 506, 720 - y - 40)
    c.pie()
    return c


ESTADISTICAS = (('Combate', '{combate}', 'fuerza', '#9b2a26'), ('Vida', '{vida}', 'salud', '#6b1f3a'), ('Evitar', '{evitar}', 'destreza', '#2c6b38'))


def adversario(o, color, unico=False, sub=False):
    c = Cara(o, color)
    d = 24 if unico or sub else 0  # con subtítulo o subtipo, las placas bajan un poco
    nombre = dict(texto='[unico]{titulo}', size=44, glyphScale=.8) if unico else dict(size=50)
    fila = lambda xs, y: [(c.placa(x, y, ico, col), c.cifra(n, t, x, y, 50)) for x, (n, t, ico, col) in zip(xs, ESTADISTICAS)]
    if o == 'v':
        c.arte(56, 566, 710, 474); c.panel(56, 176 + d, 710, 412 - d); fila((271, 411, 551), 180 + d); c.titulo(78, 44, 666, 66 if d else 72, **nombre)
        c.rasgos(106, 250 + d, 610); c.texto(86, 290 + d, 650, 218 - d); c.txt('Victoria', '{victoria}', 106, 508, 610, 42, 30, 30, weight=700)
        c.set(411, 588); c.tipo(291, 634, 240); y = 592; cx = 411
    else:
        c.arte(600, 128, 466, 610); c.panel(56, 176 + d, 566, 562 - d); fila((199, 339, 479), 190 + d); c.titulo(78, 44, 966, 66 if d else 72, **nombre)
        c.rasgos(86, 260 + d, 506); c.texto(86, 300 + d, 506, 372 - d); c.txt('Victoria', '{victoria}', 86, 682, 506, 42, 30, 30, weight=700)
        c.set(833, 652); c.tipo(713, 694, 240); y = 650; cx = 833
    if unico: subtitulo(c, c.W / 2 - 200, 104, 400)
    if sub: subtitulo(c, c.W / 2 - 175, 104, 350, '{subtipo}', 'Subtipo')
    c.ico('Daño', cx - 99, y, 38, 38, 'dano', repeat='{herida}', stepX=-44, stepY=-8); c.ico('Miedo', cx + 61, y, 38, 38, 'miedo', repeat='{miedo}', stepX=44, stepY=-8)
    c.pie()
    return c


def subtitulo(c, x, y, w, texto='{subtitulo}', nombre='Subtítulo', campo='cinta_sub'):
    """Subtítulo sobre su cinta. La cinta es una pieza aparte porque solo sale cuando hay subtítulo."""
    if nombre == 'Subtipo':
        c.pestana(x, y, w, 34)
    else:
        c.img('Cinta del subtítulo', x, y, w, 38, '{%s}' % campo)
    c.txt(nombre, texto, x + 16, y, w - 32, 36, 24, 25.5, weight=600, autofit=True)


def cajas(c, y):
    for i in range(5):
        c.img(f'Caja de icono {i + 1}', 0, y + 80 * i, 136, 79, '{caja%d}' % (i + 1))
        c.txt(f'Icono de habilidad {i + 1}', '{hab%d}' % (i + 1), 48, y + 80 * i, 68, 79, 46, None, lineHeight=1)


def coste(c):
    c.img('Círculo de coste', 50, 42, 124, 124, '{coste_img}')
    c.cifra('Coste', '{coste}', 112, 105, 60, font='Teutonic', base=61)
    c.img('Nivel', 62, 164, 100, 20, '{nivel_img}')


def salud_animo(c, sal, ani):
    c.img('Salud (icono)', sal[0] - 47, sal[1] - 45, 94, 94, '{salud_img}'); c.cifra('Salud', '{salud}', sal[0], sal[1] - 2, 46)
    c.img('Ánimo (icono)', ani[0] - 47, ani[1] - 45, 94, 94, '{animo_img}'); c.cifra('Ánimo', '{animo}', ani[0], ani[1] - 6, 46)


def ranuras(c, cx, cy, x2):
    c.img('Ranura', cx - 46, cy - 46, 92, 92, '{ranura_img}'); c.img('Ranura 2', x2, cy - 46, 92, 92, '{ranura2_img}')


def objeto(o, color, sub=False):
    c = Cara(o, color)
    if o == 'v':
        c.arte(56, 92, 710, 540); c.panel(56, 610, 710, 430); c.titulo(180, 50, 574, texto='{estrella}{titulo}', size=46, glyphScale=.8); subtitulo(c, 267, 120, 400); cajas(c, 232)
        c.tipo(301, 592, 220); y = 634
        if sub: c.subtipo(161, y - 2, 500); y += 27
        c.rasgos(106, y, 610); c.texto(86, y + 39, 650, 942 - y - 39)
        sal, ani, ran = (440, 990), (544, 990), (690, 988)
    else:
        c.arte(56, 92, 460, 646); c.panel(500, 146, 566, 592); c.titulo(180, 50, 874, texto='{estrella}{titulo}', size=50, glyphScale=.8); subtitulo(c, 417, 120, 400); cajas(c, 232)
        c.tipo(673, 168, 220); y = 212
        if sub: c.subtipo(583, y - 2, 400); y += 27
        c.rasgos(530, y, 506); c.texto(530, y + 39, 506, 640 - y - 39)
        sal, ani, ran = (740, 688), (844, 688), (990, 686)
    salud_animo(c, sal, ani); ranuras(c, ran[0], ran[1], 86 if o == 'v' else 530)
    c.pie()
    return c


def apoyo_historia(o, color):
    """Como el Objeto, con el icono de la colección arriba a la derecha y la salud y el ánimo en el centro."""
    c = Cara(o, color)
    if o == 'v':
        c.arte(56, 92, 710, 540); c.panel(56, 610, 710, 430); c.titulo(180, 50, 472, texto='{estrella}{titulo}', size=44, glyphScale=.8); subtitulo(c, 216, 120, 400); c.set(709, 86); cajas(c, 232)
        c.tipo(301, 592, 220); c.rasgos(106, 634, 610); c.texto(86, 673, 650, 269)
        sal, ani, ran = (359, 990), (463, 990), (690, 988)
    else:
        c.arte(56, 92, 460, 646); c.panel(500, 146, 566, 592); c.titulo(180, 50, 772, texto='{estrella}{titulo}', size=50, glyphScale=.8); subtitulo(c, 366, 120, 400); c.set(1009, 86); cajas(c, 232)
        c.tipo(673, 168, 220); c.rasgos(530, 212, 506); c.texto(530, 251, 506, 389)
        sal, ani, ran = (731, 688), (835, 688), (990, 686)
    salud_animo(c, sal, ani); ranuras(c, ran[0], ran[1], 86 if o == 'v' else 530)
    c.pie(); n = len(c.capas); coste(c)
    c.capas = c.capas[n:] + c.capas[:n]
    return c


def accion(o, color, sub=False, talento=False):
    c = Cara(o, color)
    if o == 'v':
        c.arte(56, 56, 710, 560) if not talento else c.arte(56, 92, 710, 580)
        if talento:
            c.panel(56, 648, 710, 392); c.titulo(130, 50, 624, texto='{estrella}{titulo}', glyphScale=.8); subtitulo(c, 242, 120, 400); c.tipo(301, 630, 220); y = 674
        else:
            c.panel(56, 596, 710, 444); c.tipo(301, 578, 220); c.titulo(78, 624, 666, texto='{estrella}{titulo}', glyphScale=.8); y = 700
        if sub: c.subtipo(161, y - 2, 500); y += 27
        c.rasgos(106, y, 610); c.texto(86, y + 39, 650, 1026 - y - 39)
    else:
        c.arte(56, 56, 460, 682) if not talento else c.arte(56, 92, 460, 646)
        if talento:
            c.panel(500, 146, 566, 592); c.titulo(130, 50, 924, texto='{estrella}{titulo}', glyphScale=.8); subtitulo(c, 392, 120, 400); c.tipo(673, 168, 220); y = 212
        else:
            c.panel(500, 56, 566, 682); c.tipo(673, 78, 220); c.titulo(522, 126, 522, texto='{estrella}{titulo}', size=46, glyphScale=.8); y = 204
        if sub: c.subtipo(583, y - 2, 400); y += 27
        c.rasgos(530, y, 506); c.texto(530, y + 39, 506, 722 - y - 39)
    if talento:
        c.medalla(93, 86, 40)
        c.txt('Icono del tipo', '[comodin]', 53, 46, 80, 80, 46, None, lineHeight=1, color=mezcla(color, '#000000', .1)); c.img('Nivel', 62, 140, 100, 20, '{nivel_img}')
        cajas(c, 210)
    else:
        coste(c); cajas(c, 232)
    c.pie()
    return c


def objeto_completo(o, color, sub=False):
    c = objeto(o, color, sub); n = len(c.capas); coste(c)
    c.capas = c.capas[n:] + c.capas[:n]
    return c


ATRIBUTOS = (('mente', '#235a8c'), ('saber', '#6a3d86'), ('fuerza', '#9b2a26'), ('destreza', '#2f7a3a'))


def personaje(o, color):
    c = Cara(o, color)
    attr = lambda xs, y: [(c.placa(x, y, k, col), c.cifra(k.capitalize(), '{%s}' % k, x, y, 50)) for x, (k, col) in zip(xs, ATRIBUTOS)]
    if o == 'v':
        c.arte(56, 92, 710, 500); c.panel(56, 640, 710, 400); c.titulo(78, 50, 666, texto='[unico]{titulo}', glyphScale=.8); subtitulo(c, 211, 120, 400); attr((186, 336, 486, 636), 626)
        c.rasgos(106, 700, 610); c.texto(86, 740, 650, 196); sal, ani = (250, 984), (572, 984)
    else:
        c.arte(56, 92, 520, 646); c.panel(560, 196, 506, 542); c.titulo(78, 50, 480, texto='[unico]{titulo}', size=44, glyphScale=.8); subtitulo(c, 128, 120, 380); attr((646, 758, 870, 982), 140)
        c.rasgos(590, 222, 446); c.texto(590, 262, 446, 366); sal, ani = (706, 684), (920, 684)
    c.img('Salud (icono)', sal[0] - 50, sal[1] - 48, 100, 100, 'salud', locked=True); c.cifra('Salud', '{salud}', sal[0], sal[1] - 2, 50)
    c.img('Ánimo (icono)', ani[0] - 50, ani[1] - 48, 100, 100, 'animo', locked=True); c.cifra('Ánimo', '{animo}', ani[0], ani[1] - 6, 50)
    c.pie()
    return c


def personaje_reverso(o, color):
    c = Cara(o, color, 'Reverso', 'marco_b')
    largo = dict(size=30, minSize=19)
    if o == 'v':
        c.panel(56, 134, 710, 906, ventana=(80, 162, 250, 310)); c.arte(80, 162, 250, 310, 'ilustracion_b'); c.titulo(78, 50, 666, texto='[unico]{titulo}', glyphScale=.8); subtitulo(c, 211, 120, 400)
        c.texto(352, 172, 384, 420, '{texto_b}', 'Construcción del mazo', **largo); c.pon(f'<path d="M96 606H380M442 606H726" stroke="{color}" stroke-width="2"/><path d="M411 597L420 606L411 615L402 606Z" fill="{color}"/>')
        c.texto(86, 630, 650, 396, '*{historia}*', 'Historia', **largo)
    else:
        c.panel(56, 134, 1010, 604, ventana=(80, 162, 270, 340)); c.arte(80, 162, 270, 340, 'ilustracion_b'); c.titulo(78, 50, 966, texto='[unico]{titulo}', glyphScale=.8); subtitulo(c, 361, 120, 400)
        c.texto(374, 172, 660, 330, '{texto_b}', 'Construcción del mazo', **largo); c.pon(f'<path d="M96 524H530M592 524H1026" stroke="{color}" stroke-width="2"/><path d="M561 515L570 524L561 533L552 524Z" fill="{color}"/>')
        c.texto(86, 544, 950, 180, '*{historia}*', 'Historia', **largo)
    c.pie(autor=False)
    return c


def lugar(o, color, rev=False):
    s = '_b' if rev else ''
    c = Cara(o, mezcla(color, '#d9b45a', .25) if rev else color, 'Revelado' if rev else 'Sin revelar', 'marco' + s)
    if o == 'v':
        c.arte(56, 92, 710, 470); c.panel(56, 546, 710, 408); c.titulo(140, 50, 614); c.medalla(95, 86, 42); c.ico('Símbolo del lugar', 60, 51, 70, 70, '{simbolo}')
        c.set(411, 540); c.tipo(301, 586, 220); c.rasgos(106, 626, 610); c.texto(86, 666, 650, 232 if rev else 276, '{texto%s}\n>{ambientacion%s}' % (s, s)); con = [(166 + 81.5 * i, 965) for i in range(6)]
        esf, pis = (122, 560), (700, 560)
        if rev: c.txt('Victoria', '{victoria}', 436, 904, 300, 40, 30, 30, weight=700, align='right')
    else:
        c.arte(56, 92, 460, 646); c.panel(500, 146, 566, 510); c.titulo(140, 50, 914); c.medalla(95, 86, 42); c.ico('Símbolo del lugar', 60, 51, 70, 70, '{simbolo}')
        c.set(783, 172); c.tipo(673, 218, 220); c.rasgos(530, 262, 506); c.texto(530, 302, 506, 290 if rev else 334, '{texto%s}\n>{ambientacion%s}' % (s, s)); con = [(545 + 81.5 * i, 667) for i in range(6)]
        esf, pis = (580, 196), (986, 196)
        if rev: c.txt('Victoria', '{victoria}', 736, 602, 300, 40, 30, 30, weight=700, align='right')
    c.disco(*esf, 52, '#3b2f1e'); c.sello(esf[0], esf[1] + 50, 'ojo', '#3b2f1e'); c.cifra('Esfuerzo', '{esfuerzo}', *esf, 58)
    c.disco(*pis, 52, '#f1dfae'); c.sello(pis[0], pis[1] + 50, 'saber', '#7a5a14'); c.cifra('Pistas', '{pistas}', *pis, 54, color=TINTA, stroke='#fffaf0', glyphScale=.55)
    for x, y in con:
        c.pon(f'<circle cx="{x + 33.5}" cy="{y + 33.5}" r="31" fill="#000" fill-opacity=".28" stroke="{ORO}" stroke-opacity=".5" stroke-width="1.5"/>')
    for i, (x, y) in enumerate(con):
        c.ico(f'Conexión {i + 1}', x, y, 67, 67, '{con%d}' % (i + 1))
    c.pie()
    return c


def ficha(o, color, rev=False):
    s = '_b' if rev else ''
    c = Cara(o, color if not rev else mezcla(color, '#7c2a28', .55), 'Difícil / Experto' if rev else 'Fácil / Normal', 'marco' + s)
    W, H = c.W, c.H
    c.panel(56, 104, W - 112, H - 186); c.medalla(W / 2, 100, 50); c.ico('Icono de escenario (grande)', W / 2 - 33, 67, 66, 66, '{icono_escenario}'); c.titulo(96, 156, W - 192, 78, size=56)
    c.txt('Dificultad', '{dificultad%s}' % s, 156, 242, W - 312, 40, 24, 28, weight=700, uppercase=True, letterSpacing=1)
    sitios = [(92, 300 + 182 * i, 616) for i in range(4)] if o == 'v' else [(92 + 480 * (i % 2), 296 + 212 * (i // 2), 456) for i in range(4)]
    for i, (x, y, w) in enumerate(sitios, 1):
        h = 168 if o == 'v' else 196
        if o == 'v' and i < 4: c.pon(f'<path d="M{x + 116} {y + h + 7}H{x + w}" stroke="{c.color}" stroke-opacity=".35" stroke-width="1.6"/>')
        c.ico(f'Ficha {i}', x, y + h / 2 - 46, 92, 92, '{ficha%d}' % i)
        c.txt(f'Texto ficha {i}', '{efecto%d%s}' % (i, s), x + 112, y, w - 112, h, 33.4, None, align='left', lineHeight=1.02, autofit=True, minSize=20)
    c.pie(autor=False)
    return c


def avance(o, color, clave):
    """Amenaza y Objetivo. En horizontal van en espejo: la Amenaza con el texto a la derecha y el Objetivo a la izquierda."""
    c = Cara(o, color)
    dato, nombre, icono, tono = ('{limite}', 'Límite', 'miedo', '#7c2a28') if clave == 'amenaza' else ('{umbral}', 'Pistas para avanzar', 'saber', '#2a557f')
    txt = dict(texto='>{ambientacion}\n{texto}', flavorAlign='left', paraSpacing=.4)
    if o == 'h':
        x = 512 if clave == 'amenaza' else 56
        c.arte(56 if clave == 'amenaza' else 590, 56, 476, 682); c.panel(x, 56, 554, 682); c.tipo(x + 157, 70, 240, texto='{etiqueta} {orden}{cara}', nombre='Etiqueta y nº'); c.set(x + 277, 146, 36); c.titulo(x + 20, 188, 514, 74, size=46)
        cx, cy = (x + 26, 664) if clave == 'amenaza' else (x + 528, 664)
        c.texto(x + 32, 278, 490, 440, hueco=f'{cx},{cy},84', **txt)
    else:
        c.arte(56, 56, 710, 450); c.panel(56, 482, 710, 558); c.set(411, 480, 40); c.tipo(291, 526, 240, texto='{etiqueta} {orden}{cara}', nombre='Etiqueta y nº'); c.titulo(78, 572, 666)
        cx, cy = (100, 992) if clave == 'amenaza' else (722, 992)
        c.texto(88, 662, 646, 362, hueco=f'{cx},{cy},88', **txt)
    c.disco(cx, cy, 58, tono); c.sello(cx, cy - 58, icono, tono); c.cifra(nombre, dato, cx, cy, 54, glyphScale=.55)
    c.pie()
    return c


def avance_reverso(o, color, clave):
    c = Cara(o, color, 'Reverso', 'marco_b')
    t = dict(texto='>{ambientacion_b}\n{texto_b}', flavorAlign='left', flavorBar=True, paraSpacing=.4)
    if o == 'h':
        c.panel(214, 56, 852, 682); c.panel(56, 56, 146, 682)
        c.txt('Etiqueta', '{etiqueta}', 70, 74, 118, 30, 20, 22, weight=700, uppercase=True, autofit=True); c.txt('Nº de orden', '{orden}{cara}', 70, 98, 118, 34, 26, 27, weight=700); c.set(129, 178, 38)
        c.pon(f'<path d="M82 234H176" stroke="{color}" stroke-width="2"/>')
        c.txt('Título (vertical)', '{titulo_b}', -106, 446, 470, 70, 48, 49, font='Teutonic', autofit=True, escX=106, rot=-90)
        c.texto(248, 84, 784, 630, **t)
    else:
        c.panel(56, 104, 710, 936); c.set(411, 100, 44); c.tipo(291, 152, 240, texto='{etiqueta} {orden}{cara}', nombre='Etiqueta y nº'); c.titulo(78, 200, 666, texto='{titulo_b}')
        c.texto(88, 294, 646, 726, **t)
    c.pie(autor=False)
    return c


def libre(o, color, rev=False):
    """Historia y Texto libre: un panel grande con título."""
    s = '_b' if rev else ''
    c = Cara(o, mezcla(color, '#000000', .25) if rev else color, 'Reverso' if rev else 'Anverso', 'marco' + s)
    W, H = c.W, c.H
    c.panel(56, 56, W - 112, H - 138, 26)
    c.pon(f'<path d="{camino(estrella(4, 16, 5, W / 2, 86))}" fill="{color}"/><path d="M{W / 2 - 150} 86H{W / 2 - 26}M{W / 2 + 26} 86H{W / 2 + 150}" stroke="{color}" stroke-width="2"/>')
    c.txt('Título', '{titulo%s}' % s, 96, 104, W - 192, 92, 56, 62, font='Teutonic', autofit=True, escX=106, lineHeight=.8, subrayado=8)
    c.texto(98, 206, W - 196, H - 306, '[centro]**{encabezado%s}**\n[centro]*{nota%s}*\n{texto%s}\n>{ambientacion%s}' % (s, s, s, s), size=31, vineta='rombo', sube='titulo' + s, subePx=94, paraSpacing=.32)
    c.pie(autor=False)
    return c


def trasera(o, color, jugador):
    """Traseras: rombos entrelazados con una brújula (jugador) o una estrella (escenario)."""
    c = Cara(o, color); W, H = c.W, c.H; cx, cy = W / 2, H / 2
    claro = mezcla(color, '#ffffff', .22)
    rombos = ''.join(f'<path d="M{cx} {cy - k * H / 2:.1f}L{cx + k * W / 2:.1f} {cy}L{cx} {cy + k * H / 2:.1f}L{cx - k * W / 2:.1f} {cy}Z" fill="none" stroke="{ORO}" stroke-opacity="{.25 + .12 * i:.2f}" stroke-width="{2 + i * .6:.1f}"/>' for i, k in enumerate((1.5, 1.25, 1, .82)))
    c.pon(f'<g clip-path="url(#dentro)">{rombos}</g><clipPath id="dentro"><rect x="62" y="62" width="{W - 124}" height="{H - 124}" rx="12"/></clipPath><rect x="62" y="62" width="{W - 124}" height="{H - 124}" rx="12" fill="none" stroke="{ORO}" stroke-width="4"/>')
    c.disco(cx, cy, 190, mezcla(color, '#000000', .35)); c.pon(f'<circle cx="{cx}" cy="{cy}" r="166" fill="none" stroke="{ORO}" stroke-width="2" stroke-dasharray="3 11" stroke-linecap="round"/>')
    if jugador:
        for a, r, t in ((45, 100, claro), (0, 150, ORO)):
            c.pon(f'<path d="{camino(gira(estrella(4, r, r * .2, cx, cy), a, (cx, cy)))}" fill="{t}"/>')
        c.pon(f'<circle cx="{cx}" cy="{cy}" r="17" fill="{color}" stroke="{CREMA}" stroke-width="4"/>')
    else:
        c.pon(f'<path d="{camino(estrella(8, 150, 66, cx, cy))}" fill="{claro}"/><path d="{camino(estrella(8, 118, 50, cx, cy))}" fill="{ORO}"/><path d="{camino(ICONOS["ojo"], .9, cx - 45, cy - 45)}" fill="{mezcla(color, "#000000", .5)}" fill-rule="evenodd"/>')
    for x, y in ((96, 96), (W - 96, 96), (96, H - 96), (W - 96, H - 96)):
        c.pon(f'<path d="{camino(estrella(4, 24, 8, x, y))}" fill="{ORO}"/>')
    return c


# ==================== textos de ejemplo ====================
COMUN = {'copyright': '© 2026 Tu nombre', 'posicion': '', 'numero': '1', 'copias': '1', 'icono_escenario': 'Icono escenario', 'icono_set': 'Icono conjunto', 'ilustrador': 'Nombre', 'ilustracion': ''}
AMB = 'Aquí va una frase de ambientación, en cursiva y con un tamaño algo menor.'
JUG = {**COMUN, 'clase': 'Guerrero', 'nivel': '0', 'unico': '', 'subtitulo': '', 'rasgos': 'Rasgo. Otro rasgo.', 'trasera': 'trasera_jugador'}
DEF = {**COMUN, 'subtipo': 'Defecto', 'rasgos': 'Rasgo.', 'trasera': 'trasera_jugador'}
ESC = {**COMUN, 'trasera': 'trasera_escenario'}
ADV = {'combate': '3', 'vida': '3', 'evitar': '3', 'herida': '1', 'miedo': '1'}
LORE = 'Aquí va la historia de la carta. Cada línea es un párrafo y, si empieza por dos guiones, lleva viñeta:\n-- Primera opción.\n-- Segunda opción.\nEl texto encoge solo cuando no cabe.'
DATOS = {
    'referencia': ('Ficha de escenario', {**COMUN, 'titulo': 'Nombre del escenario', 'dificultad': 'Fácil / Normal', 'dificultad_b': 'Difícil / Experto', 'ficha1': 'Ficha sol', 'ficha2': 'Ficha ojo', 'ficha3': 'Ficha llave', 'ficha4': 'Ficha corona',
                   'efecto1': '–1. Efecto de la primera ficha.', 'efecto2': '–2. Si fallas, roba 1 carta.', 'efecto3': '–3. Si fallas, recibe 1 de miedo.', 'efecto4': '–4. Si fallas, recibe 1 de daño.',
                   'efecto1_b': '–2. Efecto de la primera ficha.', 'efecto2_b': '–3. Si fallas, roba 1 carta.', 'efecto3_b': '–4. Si fallas, recibe 1 de miedo y 1 de daño.', 'efecto4_b': '–6. Si fallas, recibe 2 de daño.'}),
    'amenaza': ('Amenaza', {**COMUN, 'etiqueta': 'Amenaza', 'titulo': 'Nombre de la amenaza', 'titulo_b': 'Lo que ocurre', 'limite': '6', 'ambientacion': AMB, 'texto': '**Obligado** – Al final de la ronda: escribe aquí el efecto que se repite.', 'ambientacion_b': 'La situación cambia. Cuenta aquí lo que ven los jugadores.', 'texto_b': 'Escribe aquí lo que pasa al avanzar.\n-- Si se cumple la condición, haz esto.\n-- Si no, haz esto otro.'}),
    'objetivo': ('Objetivo', {**COMUN, 'etiqueta': 'Objetivo', 'titulo': 'Nombre del objetivo', 'titulo_b': 'Lo conseguisteis', 'umbral': '2[porjugador]', 'ambientacion': AMB, 'texto': '**Objetivo** – Gastad el número de pistas indicado para avanzar.', 'ambientacion_b': 'El plan sale bien. Cuenta aquí lo que ven los jugadores.', 'texto_b': 'Escribe aquí lo que pasa al avanzar.\n-- Revela un lugar nuevo.\n-- Cada jugador roba 1 carta.'}),
    'lugar': ('Lugar', {**COMUN, 'tipo': 'Lugar', 'titulo': 'Nombre del lugar', 'rasgos': 'Rasgo.', 'texto': '', 'ambientacion': AMB, 'texto_b': '[accion]: Escribe aquí lo que se puede hacer en este lugar.', 'ambientacion_b': 'Lo que se descubre al llegar.', 'esfuerzo': '3', 'pistas': '1[porjugador]', 'victoria': '', 'simbolo': 'Círculo', **{f'con{i}': '' for i in range(1, 7)}}),
    'peligro': ('Peligro', {**ESC, 'tipo': 'Peligro', 'titulo': 'Nombre del peligro', 'rasgos': 'Rasgo.', 'texto': 'Haz una prueba de [destreza] (3). Si fallas, recibe 1 de daño por cada punto que te falte.', 'ambientacion': AMB}),
    'adversario': ('Adversario', {**ESC, **ADV, 'tipo': 'Adversario', 'titulo': 'Nombre del adversario', 'rasgos': 'Rasgo. Otro rasgo.', 'texto': 'Cazador.\n**Obligado** – Cuando este adversario ataque: escribe aquí su efecto.', 'ambientacion': AMB, 'victoria': ''}),
    'adversario_unico': ('Adversario único', {**ESC, **ADV, 'vida': '5[porjugador]', 'herida': '2', 'tipo': 'Adversario', 'titulo': 'Nombre propio', 'subtitulo': 'Su título o su oficio', 'rasgos': 'Rasgo. Élite.', 'texto': 'Cazador. Represalia.\n**Obligado** – Cuando este adversario sea derrotado: escribe aquí su efecto.', 'ambientacion': '', 'victoria': 'Victoria 1.'}),
    'apoyo_historia': ('Apoyo Historia', {**JUG, 'trasera': 'trasera_escenario', 'reverso': 'Trasera de escenario', 'clase': 'Neutral', 'nivel': '', 'unico': 'unico', 'tipo': 'Apoyo', 'titulo': 'Nombre del apoyo', 'subtitulo': 'Quién es o de dónde sale', 'rasgos': 'Aliado.',
                       'coste': '–', 'iconos': '', 'ranura': '', 'ranura2': '', 'salud': '2', 'animo': '2', 'texto': 'Si no acompaña a nadie, haz una prueba de [mente] (3) en su lugar: si la superas, te acompaña.\n[reaccion] Escribe aquí cómo ayuda a los personajes.', 'ambientacion': ''}),
    'defecto': ('Defecto', {**DEF, 'tipo': 'Peligro', 'titulo': 'Nombre del defecto', 'texto': '**Revelación** – Pon este defecto en tu zona de juego.\n[accion][accion]: Descarta este defecto.', 'ambientacion': AMB}),
    'objeto': ('Objeto', {**JUG, 'tipo': 'Objeto', 'titulo': 'Nombre del objeto', 'coste': '3', 'iconos': 'fuerza', 'ranura': 'Mano', 'ranura2': '', 'salud': '', 'animo': '', 'texto': 'Usos (3 cargas).\n[accion] Gasta 1 carga: tienes +2 [fuerza] en esta prueba.', 'ambientacion': AMB}),
    'accion': ('Acción', {**JUG, 'tipo': 'Acción', 'clase': 'Mago', 'titulo': 'Nombre de la acción', 'coste': '1', 'iconos': 'mente saber', 'texto': 'Rápida.\nRoba 2 cartas. Después, elige a un jugador de tu lugar: cura 1 de daño.', 'ambientacion': AMB}),
    'talento': ('Talento', {**JUG, 'tipo': 'Talento', 'clase': 'Explorador', 'titulo': 'Nombre del talento', 'iconos': 'destreza comodín', 'texto': 'Máximo 1 por prueba.\nSi superas la prueba, roba 1 carta.', 'ambientacion': AMB}),
    'personaje': ('Personaje', {**JUG, 'clase': 'Erudito', 'nivel': '', 'titulo': 'Nombre del personaje', 'subtitulo': 'Su oficio', 'mente': '3', 'saber': '4', 'fuerza': '2', 'destreza': '3', 'salud': '7', 'animo': '7', 'ilustracion_b': '',
                  'texto': '[reaccion] Después de superar una prueba: escribe aquí lo que sabe hacer.\nEfecto de [exito]: +1. Roba 1 carta.', 'ambientacion': '', 'texto_b': '**Tamaño del mazo:** 30.\n**Opciones:** cartas de Erudito de nivel 0–5 y cartas neutrales de nivel 0–5.\n**Obligatorias:** su objeto propio y 1 defecto al azar.',
                  'historia': 'Aquí va la historia del personaje: de dónde viene, qué busca y por qué se mete en esto.'}),
    'defecto_objeto': ('Defecto (objeto)', {**DEF, 'tipo': 'Objeto', 'titulo': 'Nombre del defecto', 'subtitulo': '', 'coste': '2', 'iconos': '', 'ranura': '', 'ranura2': '', 'salud': '', 'animo': '', 'texto': '**Obligado** – Al final de la partida: si no llevas este objeto, escribe aquí lo que pasa.', 'ambientacion': AMB}),
    'defecto_accion': ('Defecto (acción)', {**DEF, 'tipo': 'Acción', 'titulo': 'Nombre del defecto', 'coste': '3', 'iconos': '', 'texto': 'Mientras esta carta esté en tu mano, no puedes robar cartas.', 'ambientacion': AMB}),
    'defecto_talento': ('Defecto (talento)', {**DEF, 'tipo': 'Talento', 'titulo': 'Nombre del defecto', 'subtitulo': '', 'iconos': 'comodín', 'texto': 'Al robar esta carta, asígnala a tu próxima prueba. Tienes –1 en esa prueba.', 'ambientacion': AMB}),
    'defecto_adversario': ('Defecto (adversario)', {**DEF, **ADV, 'tipo': 'Adversario', 'titulo': 'Nombre del defecto', 'texto': 'Presa: solo tú. Cazador.\n**Obligado** – Al final de tu turno: escribe aquí su efecto.', 'ambientacion': AMB, 'victoria': ''}),
    'relato': ('Historia', {**COMUN, 'titulo': 'Título de la historia', 'encabezado': '', 'nota': '', 'texto': LORE, 'ambientacion': '', 'titulo_b': 'Cómo sigue', 'encabezado_b': '', 'nota_b': '', 'texto_b': 'Aquí sigue la historia.\n[centro]**(→ Final 1)**', 'ambientacion_b': ''}),
    'especial': ('Carta especial', {**COMUN, 'cara_a': 'Texto libre', 'cara_b': 'Texto libre', 'trasera': 'trasera_escenario', 'titulo': 'Título', 'encabezado': 'Encabezado en negrita', 'nota': 'Nota en cursiva', 'texto': '-- Primera regla o recordatorio.\n-- Segunda regla.\n-- Los iconos se escriben entre corchetes: [mente] [saber] [fuerza] [destreza] [accion].', 'ambientacion': '',
                 'titulo_b': 'Título del reverso', 'encabezado_b': '', 'nota_b': '', 'texto_b': 'Texto del reverso.', 'ambientacion_b': ''}),
}
# tipo → (función del anverso, función del reverso o None = trasera, marco del anverso, marco del reverso). {} = clase
CARAS = {
    'referencia': (lambda o, c: ficha(o, c), lambda o, c: ficha(o, c, True), 'ficha_escenario', 'ficha_escenario_b'),
    'amenaza': (lambda o, c: avance(o, c, 'amenaza'), lambda o, c: avance_reverso(o, c, 'amenaza'), 'amenaza_a', 'amenaza_b'),
    'objetivo': (lambda o, c: avance(o, c, 'objetivo'), lambda o, c: avance_reverso(o, c, 'objetivo'), 'objetivo_a', 'objetivo_b'),
    'lugar': (lambda o, c: lugar(o, c), lambda o, c: lugar(o, c, True), 'lugar_a', 'lugar_b'),
    'peligro': (peligro, None, 'peligro', None),
    'adversario': (adversario, None, 'adversario', None),
    'adversario_unico': (lambda o, c: adversario(o, c, unico=True), None, 'adversario_unico', None),
    'apoyo_historia': (apoyo_historia, None, 'apoyo_historia_{}', None),
    'defecto': (lambda o, c: peligro(o, c, True), None, 'defecto_peligro', None),
    'objeto': (objeto_completo, None, 'objeto_{}', None),
    'accion': (accion, None, 'accion_{}', None),
    'talento': (lambda o, c: accion(o, c, talento=True), None, 'talento_{}', None),
    'personaje': (personaje, personaje_reverso, 'personaje_{}', 'personaje_reverso_{}'),
    'defecto_objeto': (lambda o, c: objeto_completo(o, c, True), None, 'defecto_objeto', None),
    'defecto_accion': (lambda o, c: accion(o, c, True), None, 'defecto_accion', None),
    'defecto_talento': (lambda o, c: accion(o, c, True, True), None, 'defecto_talento', None),
    'defecto_adversario': (lambda o, c: adversario(o, c, sub=True), None, 'defecto_adversario', None),
    'relato': (libre, lambda o, c: libre(o, c, True), 'historia', 'historia_b'),
    'especial': (libre, lambda o, c: libre(o, c, True), 'texto', 'texto_b'),
}
APAISADAS = {'amenaza', 'objetivo'}  # estos son horizontales por defecto (igual que en app/model.js)


def color_de(marco):
    return next((v for k, v in COLOR.items() if marco.startswith(k)), COLOR['texto'])


def main(rehacer):
    MARCOS.mkdir(parents=True, exist_ok=True); PLANTILLAS.mkdir(parents=True, exist_ok=True)
    clases = [k for k in CLASE if k != 'defecto']
    guarda = lambda nombre, cara: (MARCOS / f'{nombre}_{cara.o}.svg').write_text(cara.svg(), encoding='utf-8')
    hechas = 0
    for o in 'vh':
        for clave, jug in (('trasera_escenario', False), ('trasera_jugador', True)):
            guarda(clave, trasera(o, COLOR[clave], jug))
        for tipo, (fa, fb, ma, mb) in CARAS.items():
            for f, m in ((fa, ma), (fb, mb)):
                if not f: continue
                if '{}' in m:
                    for cl in clases: guarda(m.format(cl), f(o, CLASE[cl]))
                else:
                    guarda(m, f(o, color_de(m)))
            ident = tipo if (o == 'h') == (tipo in APAISADAS) else f'{tipo}_{o}'
            ruta = PLANTILLAS / f'{ident}.json'
            if ruta.exists() and not rehacer: continue
            nombre, datos = DATOS[tipo]; datos = dict(datos); W, H = TAM[o]
            col = CLASE['neutral'] if '{}' in ma else color_de(ma)
            if '{}' not in ma: datos['marco'] = f'{ma}_{o}'
            if mb and '{}' not in mb: datos['marco_b'] = f'{mb}_{o}'
            if 'trasera' in datos: datos['trasera'] += f'_{o}'
            caras = [fa(o, col).cara(), fb(o, col).cara() if fb else reverso_trasera(o)]
            d = {'app': 'makecard', 'formato': 1, 'id': ident, 'tipo': tipo, 'oficial': True, 'modificada': '2026-12-22T00:00:00.000',
                 'plantilla': {'name': nombre + ('' if ident == tipo else ' (horizontal)' if o == 'h' else ' (vertical)'), 'size': {'w': W, 'h': H, 'bleed': 36}, 'faces': caras, 'defaults': datos}}
            ruta.write_text(json.dumps(d, ensure_ascii=False, indent=1) + '\n', encoding='utf-8'); hechas += 1
    print(f'{len(list(MARCOS.glob("*.svg")))} marcos y traseras; {hechas} plantillas escritas de {len(list(PLANTILLAS.glob("*.json")))}')


if __name__ == '__main__':
    main('--plantillas' in sys.argv)
