#!/usr/bin/env python3
"""
Modela y fotografía en 3D las ilustraciones de ejemplo de cada tipo de carta (piezas/Ejemplo/<Tipo> *.jpg).
Usa las formas, los materiales y las luces de retratos.py. Todo sale de fórmulas propias; de fondo, las escenas de escenas.py.

  pip install bpy scikit-image pillow
  python herramientas/ilustraciones.py                       hace todas
  python herramientas/ilustraciones.py linterna --rapido --salida /tmp      solo una, en pequeño

La imagen es cuadrada, pero cada plantilla la recorta a lo ancho o a lo alto: lo importante va en los dos tercios del centro.
Licencia: MIT, como el resto del programa.
"""
import argparse
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

import retratos as R
from retratos import V, caja, capsula, crea, elipse, luz, malla, material, pinta, resta, ruido, suave, torno, tubo, vertices, viste

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = R.SALIDA
RND = lambda *a: np.array(a, float)


# ==================== ayudas ====================
def camara(pos, mira=(0, 0, 0), lente=85, diafragma=.35, foco=None):
    c = bpy.data.cameras.new('cámara')
    c.lens, c.sensor_width = lente, 36
    c.dof.use_dof, c.dof.aperture_fstop = True, diafragma
    c.dof.focus_distance = (Vector(foco or mira) - Vector(pos)).length
    o = bpy.data.objects.new('cámara', c)
    o.location = pos
    o.rotation_euler = (Vector(mira) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o)
    bpy.context.scene.camera = o


def punto(pos, fuerza, col, radio=.1):
    l = bpy.data.lights.new('punto', 'POINT')
    l.energy, l.color, l.shadow_soft_size = fuerza, R.color(col), radio
    o = bpy.data.objects.new('punto', l)
    o.location = pos
    bpy.context.collection.objects.link(o)


def grupo(objetos, pos=(0, 0, 0), giro=(0, 0, 0), escala=1.):
    e = bpy.data.objects.new('grupo', None)
    bpy.context.collection.objects.link(e)
    for o in objetos:
        o.parent = e
    e.location, e.rotation_euler, e.scale = pos, giro, (escala,) * 3
    return e


def con_imagen(o, uv, im, rugoso=.8, emite=0., barniz=0.):
    """Pone una imagen en un objeto; uv, un par por vértice."""
    i = bpy.data.images.new('lámina', *im.size)
    i.pixels.foreach_set((np.asarray(im.convert('RGBA'), np.float32)[::-1] / 255).ravel())
    i.pack()
    capa = o.data.uv_layers.new(name='uv')
    idx = np.empty(len(o.data.loops), np.int32)
    o.data.loops.foreach_get('vertex_index', idx)
    capa.data.foreach_set('uv', np.asarray(uv, np.float32)[idx].ravel())
    m = material('lámina', rugoso=rugoso, emite=emite, barniz=barniz)
    t, b = m.node_tree.nodes.new('ShaderNodeTexImage'), m.node_tree.nodes['Principled BSDF']
    t.image = i
    m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if emite:
        m.node_tree.links.new(t.outputs['Color'], b.inputs['Emission Color'])
    return viste(o, m)


def rejilla(nombre, x, y, z):
    """Superficie de altura z(x, y) y las uv de cada vértice."""
    X, Y = np.meshgrid(x, y, indexing='ij')
    n, k = X.shape
    c = [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(n - 1) for j in range(k - 1)]
    o = crea(nombre, np.stack([X, Y, z(X, Y)], -1).reshape(-1, 3), c)
    return o, np.stack([(X - x[0]) / (x[-1] - x[0]), (Y - y[0]) / (y[-1] - y[0])], -1).reshape(-1, 2)


def disco(r, n=120):
    w = np.linspace(0, 2 * np.pi, n, endpoint=False)
    p = np.stack([np.cos(w), np.sin(w)], 1)
    return crea('disco', np.concatenate([p * r, np.zeros((n, 1))], 1), [tuple(range(n))], False), p / 2 + .5


def cristal(nombre='cristal', col='#ffffff', rugoso=.02, ior=1.2):
    m = material(nombre, col, rugoso)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Transmission Weight'].default_value, b.inputs['IOR'].default_value = 1, ior
    return m


def llama(pos, alto=.5, ancho=.15, col='#ff7a18', fuerza=6., s=0.):
    def f(q):  # gota: ancha abajo, en punta arriba y algo torcida
        t = np.clip((q[..., 2] + ancho) / (alto + ancho), 0, 1)
        dx = q[..., 0] - ancho * .5 * np.sin(t * 5 + s) * t
        return (np.hypot(dx, q[..., 1]) - ancho * 1.75 * t ** .55 * (1 - t) ** .9) * .7
    o = malla(f, ((-ancho * 1.6, ancho * 1.6),) * 2 + ((-ancho * 1.8, alto * 1.1),), ancho / 9, 'llama')
    v = vertices(o)
    t = np.clip((v[:, 2] + ancho) / (alto + ancho), 0, 1)[:, None]
    pinta(o, R.color('#ffa028') * (1 - t) + R.color(col) * t)
    m = material('llama', col, .6, emite=fuerza, pintura=True)
    n = m.node_tree.nodes
    b = n['Principled BSDF']
    m.node_tree.links.new(next(x for x in n if x.type == 'VERTEX_COLOR').outputs[0], b.inputs['Emission Color'])
    m.node_tree.links.remove(b.inputs['Base Color'].links[0])  # solo da luz: no la refleja
    b.inputs['Base Color'].default_value, b.inputs['Specular IOR Level'].default_value = (0, 0, 0, 1), 0
    viste(o, m).location = pos
    return o


def tablas(z=-1., n=9, ancho=1.1, col=('#5a3820', '#4e2f1a', '#63401f'), largo=16, rng=None, y0=-4.4):
    """Mesa de tablones."""
    ms = [veta(f'tabla{i}', c) for i, c in enumerate(col)]
    for i in range(n):
        caja(0, y0 + i * ancho, z - .15, largo, ancho * .985, .3, ms[i % len(ms)])


def veta(nombre, c, claro=1.7, escala=1.2, eje='X', rugoso=.55):
    """Madera: vetas estiradas a lo largo del eje."""
    m = material(nombre, c, rugoso)
    n, l = m.node_tree.nodes, m.node_tree.links
    co, mp, t, rp, bm = (n.new(x) for x in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexNoise', 'ShaderNodeValToRGB', 'ShaderNodeBump'))
    mp.inputs['Scale'].default_value = [escala * (.35 if e == eje else 7) for e in 'XYZ']
    mp.inputs['Location'].default_value = [hash(nombre) % 7 * .9 + 1, 2, 3]
    t.inputs['Scale'].default_value, t.inputs['Detail'].default_value, t.inputs['Distortion'].default_value = 1.6, 10, .6
    base = R.color(c)
    rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = .3, .72
    rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = (*(base * .28), 1), (*np.minimum(base * claro, 1), 1)
    bm.inputs['Strength'].default_value, bm.inputs['Distance'].default_value = .5, .03
    l.new(co.outputs['Object'], mp.inputs['Vector'])
    l.new(mp.outputs['Vector'], t.inputs['Vector'])
    l.new(t.outputs['Fac'], rp.inputs['Fac'])
    l.new(rp.outputs['Color'], n['Principled BSDF'].inputs['Base Color'])
    l.new(t.outputs['Fac'], bm.inputs['Height'])
    l.new(bm.outputs['Normal'], n['Principled BSDF'].inputs['Normal'])
    return m


def degradado(arriba, abajo, n=600):
    a, b = (np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float) for c in (arriba, abajo))
    t = np.linspace(0, 1, n)[:, None, None]
    return Image.fromarray(np.broadcast_to(a * (1 - t) + b * t, (n, n, 3)).astype(np.uint8))


def telon(im, y=9, lado=16, z=0., emite=.8, borra=0, brillo=1.):
    """Fondo que se ve de frente."""
    if isinstance(im, str):
        im = Image.open(RAIZ / 'piezas' / 'Ejemplo' / f'{im}.jpg').convert('RGB')
    if borra:
        im = im.filter(ImageFilter.GaussianBlur(borra))
    if brillo != 1:
        im = ImageEnhance.Brightness(im).enhance(brillo)
    return R.plano_imagen(im, y, lado, lado, z, emite)


def mar(z=-1., col='#0d2a33', alto=.22, lado=22, y0=-9, f=1.):
    x, y = np.linspace(-lado / 2, lado / 2, 420), np.linspace(y0, y0 + lado, 420)

    def h(X, Y):
        p = np.stack([X, Y, 0 * X], -1)
        r = ruido(p, 1. * f, 2) + .5 * ruido(p @ np.array([[.8, .6, 0], [-.6, .8, 0], [0, 0, 1]]), 2.3 * f, 5)
        r = r + .2 * ruido(p @ np.array([[.5, -.86, 0], [.86, .5, 0], [0, 0, 1]]), 5.1 * f, 1)
        return z + alto * (1 - np.abs(r)) ** 1 * .9
    o, _ = rejilla('mar', x, y, h)
    m = material('mar', col, .09, relieve=.35, escala=5)
    m.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = .8
    return viste(o, m)


def fuente(nombre, tam):
    f = next((RAIZ / 'fuentes').rglob(nombre))
    return ImageFont.truetype(str(f), tam)


def pergamino(lado, rng, tono='#d9bf8c'):
    b = rng.normal(0, 1, (lado // 16, lado // 16))
    r = np.asarray(Image.fromarray(((b - b.min()) / np.ptp(b) * 255).astype(np.uint8)).resize((lado, lado), 3), float) / 255 - .5
    base = np.array([int(tono[i:i + 2], 16) for i in (1, 3, 5)], float)
    return Image.fromarray(np.clip(base * (1 + .22 * r[..., None]) + rng.normal(0, 3, (lado, lado, 1)), 0, 255).astype(np.uint8))


def mapa(rng, n=1400):
    im = pergamino(n, rng)
    g = ImageDraw.Draw(im)
    for k in range(0, n, 140):
        g.line([(k, 0), (k, n)], '#b99a62', 3)
        g.line([(0, k), (n, k)], '#b99a62', 3)
    w = np.linspace(0, 2 * np.pi, 200, endpoint=False)
    for cx, cy, rr, s in ((280, 300, 250, 1), (1150, 420, 280, 4), (260, 1090, 230, 7), (1100, 1150, 240, 9)):
        q = rr * (1 + .16 * np.sin(3 * w + s) + .1 * np.sin(5 * w + 2 * s) + .05 * np.sin(11 * w + s))
        g.polygon([(cx + a, cy + b) for a, b in zip(q * np.cos(w), q * np.sin(w))], '#c3a266', '#7a5a34', 6)
    for t in np.linspace(0, 1, 40):
        x, y = 160 + 1080 * t, 520 + 200 * math.sin(t * 6) + 260 * t
        g.ellipse([x - 8, y - 8, x + 8, y + 8], '#7c2f22')
    return im


def piedras(rng, y=3.6, cols=('#4d4942', '#58534b', '#403d38'), hueco=None, filas=12, z0=-4.6):
    ms = [material(f'piedra{i}', c, .9, relieve=.8, escala=5, mancha=.7) for i, c in enumerate(cols)]
    for i in range(filas):
        for j in range(9):
            x, z = -6 + j * 1.5 + (i % 2) * .75, z0 + i * .8
            if not hueco or not hueco(x, z):
                caja(x + rng.normal(0, .02), y + rng.normal(0, .05), z, 1.44, .6, .74, ms[rng.integers(3)])


def pino(x, y, z, alto, mat, tronco, rng):
    viste(tubo('tronco', [(x, y, z), (x, y, z + alto * .5)], .07 * alto / 2), tronco)
    n = 7
    for i in range(n):
        t = i / n
        r = alto * .27 * (1 - t) ** .9 + .04
        o = torno('rama', [(0, alto * .24), (r * .4, alto * .1), (r, -.02), (r * .93, -.05), (0, .03)], lambda w, q: -.12 * q * (1 + np.sin(9 * w + i) + .5 * np.sin(17 * w + 2 * i)), 72)
        viste(o, mat).location = (x, y, z + alto * (.2 + .68 * t))


# ==================== objetos ====================
def linterna(rng):
    tablas(-1.45)
    telon(degradado('#101c30', '#2a2018'), 7, 18, emite=.5)
    lat = material('latón', '#b5822f', .28, metal=1, relieve=.15, escala=6, mancha=.6)
    viste(torno('base', [(0, -1.45), (.78, -1.45), (.82, -1.38), (.78, -1.3), (.6, -1.25), (.66, -1.1), (.68, -.85), (.6, -.72), (.34, -.66), (.3, -.55), (.42, -.5), (.42, -.44), (0, -.44)]), lat)
    viste(torno('tapa', [(.44, .78), (.5, .8), (.5, .86), (.4, .92), (.3, 1.08), (.34, 1.12), (.33, 1.17), (.16, 1.28), (0, 1.3)]), lat)
    viste(torno('tubo', [(.36, -.46), (.42, -.3), (.53, .05), (.5, .4), (.4, .7), (.4, .82)]), cristal())
    w = np.linspace(0, 2 * np.pi, 60)
    for z, r in ((-.12, .56), (.42, .54)):
        viste(tubo('aro', np.stack([r * np.cos(w), r * np.sin(w), z + 0 * w], 1), .018), lat)
    for q in np.arange(4) * math.pi / 2 + .6:
        z = np.linspace(-.5, .85, 24)
        r = .44 + .15 * np.sin((z + .5) / 1.35 * math.pi)
        viste(tubo('varilla', np.stack([r * math.cos(q), r * math.sin(q), z], 1), .02), lat)
    t = np.linspace(0, math.pi, 50)
    viste(tubo('asa', np.stack([.72 * np.cos(t), .1 + .25 * np.sin(t), .3 + 1.35 * np.sin(t) ** .8], 1), .025), lat)
    for s in (-1, 1):
        viste(tubo('soporte', [(s * .66, .02, -.95), (s * .76, .06, -.5), (s * .75, .1, .32)], .035), lat)
    viste(tubo('rueda', [(.62, -.3, -.6), (.85, -.42, -.6)], .02), lat)
    llama((0, 0, -.28), .75, .15, '#ff6a10', 1.7)
    punto((0, 0, .0), 70, '#ffa040', .12)
    luz((-4, -5, 4), 620, '#ffe2bd', 2.5)
    luz((4, 3, 3), 420, '#8fb0ff', 2)
    camara((1.6, -11, 2.4), (0, 0, .08), 100, .3)


def brujula(rng):
    o, uv = rejilla('mapa', np.linspace(-4.5, 4.5, 90), np.linspace(-4.5, 4.5, 90), lambda x, y: -.02 + .06 * np.sin(x * .9 + y * .5) * np.minimum(np.hypot(x, y) / 3, 1))
    con_imagen(o, uv, mapa(rng), .9)
    lat = material('latón', '#c08c35', .25, metal=1, relieve=.12, escala=6, mancha=.6)
    viste(torno('caja', [(0, .02), (1.2, .02), (1.32, .08), (1.35, .25), (1.32, .4), (1.26, .46), (1.16, .46), (1.12, .4), (1.1, .3)]), lat)
    im = Image.new('RGB', (1000, 1000), '#efe3c4')
    g = ImageDraw.Draw(im)
    P = lambda a, r: (500 + r * math.sin(a), 500 - r * math.cos(a))
    for i in range(72):
        a = i * math.pi / 36
        g.line([P(a, 470), P(a, 440 if i % 2 else 420)], '#2d1d12', 5 if i % 6 == 0 else 2)
    g.ellipse([75, 75, 925, 925], outline='#6e4a24', width=5)
    for k, (r, c1, c2) in enumerate(((230, '#8c6a3a', '#d6bc84'), (330, '#7c2f22', '#c9a35a'))):
        for i in range(4):
            a = i * math.pi / 2 + (0 if k else math.pi / 4)
            for s, c in ((-1, c1), (1, c2)):
                g.polygon([P(a, r), P(a + s * math.pi / 4, 75), (500, 500)], c, '#2d1d12')
    f = fuente('Belgrano-Regular.ttf', 84)
    for i, l in enumerate('NESO'):
        g.text(P(i * math.pi / 2, 378), l, '#2d1d12', f, 'mm')
    d, uv = disco(1.12)
    con_imagen(d, uv, im, .7).location = (0, 0, .26)
    aguja = []
    for s, c in ((1, '#9c1f1a'), (-1, '#20242c')):
        aguja.append(viste(crea('aguja', [(-.09, 0, 0), (.09, 0, 0), (0, s * .88, 0), (0, 0, .05)], [(0, 1, 2), (0, 2, 3), (1, 3, 2)], False), material('aguja' + c, c, .3, metal=.6)))
    grupo(aguja, (0, 0, .35), (0, 0, -.5))
    viste(torno('eje', [(0, .46), (.05, .45), (.08, .4), (.08, .34)]), lat)
    viste(torno('vidrio', [(0, .47), (.6, .465), (1.13, .43)]), cristal(ior=1.1))
    # tapa abierta hacia atrás y anilla con cadena
    t = viste(torno('tapa', [(0, .14), (.9, .12), (1.25, .02), (1.35, 0), (1.35, -.06), (1.24, -.05), (.9, .04), (0, .06)]), lat)
    t.location, t.rotation_euler = (0, 1.8, 1.05), (1.15, 0, 0)
    for i in range(16):
        w = np.linspace(0, 2 * np.pi, 24)
        q = np.stack([.13 * np.cos(w), .08 * np.sin(w), 0 * w], 1)
        x, y = -1.35 - .19 * i, -.35 - .75 * math.sin(i * .28)
        e = viste(tubo('eslabón', q, .026, 8), lat)
        e.location, e.rotation_euler = (x, y, .1), (math.pi / 2 * (i % 2), 0, -.7 * math.cos(i * .28) + math.pi)
    luz((-4.5, -2, 6), 520, '#fff0d8', 1.6)
    luz((4.5, 3, 4), 260, '#ffc98a', 2)
    camara((.5, -9.6, 8.2), (0, .72, .5), 72, .5, (0, 0, .3))


def hoguera(rng):
    tierra, uv = rejilla('suelo', np.linspace(-9, 9, 260), np.linspace(-6, 12, 260), lambda x, y: -1.2 + .1 * ruido(np.stack([x, y, 0 * x], -1), 1.4, 1) + .04 * ruido(np.stack([x, y, 0 * x], -1), 5, 2))
    viste(tierra, material('tierra', '#3a2a1c', .98, relieve=1, escala=9, mancha=.8))
    corteza = material('corteza', '#3a2a1e', .95, relieve=1, escala=8, mancha=.8)
    brasa = material('brasa', '#ff4a10', .9, emite=3)
    for i in range(7):
        a = i * 2 * math.pi / 7 + .3
        q = np.linspace(0, 1, 12)[:, None]
        p = (1 - q) * RND(1.05 * math.cos(a), 1.05 * math.sin(a), -1.02) + q * RND(-.12 * math.cos(a), -.12 * math.sin(a), -.42)
        viste(tubo('leño', p, .15 + .012 * np.sin(np.arange(12) * 2 + i), 14), corteza)
        viste(tubo('punta', p[-3:], .1, 10), brasa)
    roca = material('roca', '#6a6058', .95, relieve=1, escala=6, mancha=.7)
    for i in range(13):
        a = i * 2 * math.pi / 13
        e = rng.uniform(.24, .34, 3)
        s = rng.uniform(0, 20)
        o = malla(lambda p: elipse(p, (0, 0, 0), e) + .05 * ruido(p, 6, s), ((-.45, .45),) * 3, .03, 'canto')
        viste(o, roca).location = (1.5 * math.cos(a), 1.5 * math.sin(a), -1.05)
    for i in range(22):
        a, r = rng.uniform(0, 6.28), rng.uniform(0, .75)
        h = (2.5 - 2.3 * r) * rng.uniform(.7, 1.05)
        llama((r * math.cos(a), r * math.sin(a) * .8, -.72), h, rng.uniform(.16, .27), '#ff3800', 1.5, s=i * 1.7)
    ch = material('chispa', '#ff8a28', .5, emite=5)
    for _ in range(70):
        z = rng.uniform(.3, 3.2)
        viste(malla(lambda q: elipse(q, (0, 0, 0), (.02, .02, .03)), ((-.04, .04),) * 3, .012, 'chispa'), ch).location = (rng.normal(0, .3 + .25 * z), rng.normal(0, .4), z - .2)
    for x, y, q in ((-3.3, 4.2, .4), (-1.7, 6.4, .3), (2.2, 5.2, .38), (3.7, 4, .42), (.6, 7.4, .28), (-4.6, 6, .4), (4.9, 7, .4)):
        z = np.linspace(-1.4, 8, 30)
        viste(tubo('tronco', np.stack([x + .15 * np.sin(z * .6 + x), y + 0 * z, z], 1), q * (1 + .08 * np.sin(z * 3 + x)), 20), corteza)
    telon(degradado('#0a1424', '#1c2a34'), 11, 24, 2, .7)
    punto((0, -1.3, .9), 300, '#ff8a30', .4)
    punto((0, 0, 1.9), 420, '#ff9a40', .5)
    luz((-5, 4, 7), 900, '#7fa0e0', 3)
    luz((4, -7, 5), 260, '#8fb0ff', 4)
    camara((0, -12.5, 2.2), (0, 0, .15), 78, .3)


def puerta(rng):
    piedras(rng, 0, hueco=lambda x, z: abs(x) < 2.1 and z < 2.6)
    noche = material('negro', '#0c0b0a', 1)
    for s in (-1, 1):
        caja(s * 4.9, .45, 0, 6.6, .2, 12, noche)
    caja(0, .45, 5.4, 6, .2, 6, noche)
    for x, z in ((-2.35, 2.6), (2.35, 2.6), (-2.2, 3.1), (2.2, 3.1)):
        caja(x, .02, z, 1.1, .6, .74, material('relleno', '#4d4942', .9, relieve=.8, escala=5, mancha=.7))
    for i in range(9):
        for s in (-1, 1):
            caja(s * 2.3, .02, -4.4 + i * .8, .9, .6, .74, material('relleno', '#4d4942', .9, relieve=.8, escala=5, mancha=.7))
    piedras(rng, .15, hueco=lambda x, z: abs(x) < 1.9 and z < 2.6)
    for i in range(9):  # arco
        a = math.pi * i / 8
        o = caja(1.62 * math.cos(a), -.2, 1.25 + 1.62 * math.sin(a) * .8, .62, .8, .5, material('dovela', '#6a645a', .9, relieve=.8, escala=5, mancha=.7))
        o.rotation_euler = (0, -a, 0)
    for s in (-1, 1):
        for i in range(8):
            caja(s * 1.66, -.12, -4 + i * .72, .56, .8, .68, material('jamba', '#625c52', .9, relieve=.8, escala=5, mancha=.7))
    mad = [veta(f'puerta{i}', c, eje='Z') for i, c in enumerate(('#5c3a20', '#4c2e18', '#69441f'))]
    hie = material('hierro', '#2b2a2c', .45, metal=.9, relieve=.4, escala=12)
    h = []
    for i in range(6):
        h.append(caja(.24 + i * .46, 0, -.55, .45, .16, 5.6, mad[i % 3]))
    for z in (-2.1, .2, 1.5):
        h.append(caja(1.2, -.11, z, 2.3, .06, .2, hie))
        for i in range(5):
            h.append(viste(malla(lambda q: elipse(q, (0, 0, 0), (.07, .06, .07)), ((-.1, .1),) * 3, .02, 'clavo'), hie))
            h[-1].location = (.3 + i * .48, -.15, z)
    w = np.linspace(0, 2 * np.pi, 50)
    h.append(viste(tubo('aldaba', np.stack([2.35 + .2 * np.cos(w), -.2 + 0 * w, -.65 + .2 * np.sin(w)], 1), .035), hie))
    grupo(h, (-1.38, .1, 0), (0, 0, .62))
    suelo = material('losa', '#4a453e', .6, relieve=.6, escala=4, mancha=.6)
    for i in range(9):
        for j in range(9):
            caja(-6 + i * 1.5, -6 + j * 1.2, -3.3, 1.46, 1.16, .2, suelo)
    telon(degradado('#ffdf9a', '#ffb24a'), 3.2, 7, 0, 2.6)
    luz((.8, 2.9, .6), 1500, '#ffc060', 1.6, (.6, -4, -2.6))
    luz((-5, -7, 4), 620, '#b9c8ea', 3)
    luz((4, -6, 3), 110, '#c9b8ff', 3)
    camara((.5, -15.5, .4), (.1, 0, -.35), 85, .5)


def libro(rng):
    tablas(-.62, col=('#3f2716', '#4a2e1a', '#352012'))
    telon(degradado('#1a1a30', '#3a2030'), 8, 18, 1, .6)
    tapa = material('cuero', '#5e1f1c', .5, relieve=.5, escala=14, mancha=.5)
    caja(0, 0, -.58, 4.3, 3.0, .07, tapa)
    im = pergamino(1000, rng, '#eadbb6')
    g = ImageDraw.Draw(im)
    for i in range(17):  # renglones que no dicen nada
        x = 110
        while x < 860:
            a = rng.integers(20, 90)
            y = 130 + i * 44
            if not (i > 8 and x < 420):
                g.line([(xx, y + 5 * math.sin(xx * .35 + i)) for xx in range(x, min(x + a, 890), 5)], '#4a3222', 6)
            x += a + 22
    for k in range(16):  # un sol
        a = k * math.pi / 8
        g.line([(260 + 82 * math.cos(a), 690 + 82 * math.sin(a)), (260 + (128 if k % 2 else 108) * math.cos(a), 690 + (128 if k % 2 else 108) * math.sin(a))], '#7c2f22', 8)
    g.ellipse([195, 625, 325, 755], '#c9a35a', '#7c2f22', 8)
    for s in (-1, 1):
        x = np.linspace(.015, 2.0, 70)
        alto = lambda t: .42 * np.sqrt(np.maximum(1 - ((t - .42) / 1.62) ** 2, 0)) * np.minimum(t / .2 + .25, 1)
        for k in range(7):  # hojas del taco
            e = 1 - k * .11
            o, uv = rejilla('hoja', x if s > 0 else -x[::-1], np.linspace(-1.38, 1.38, 12), lambda X, Y: -.52 + e * alto(np.abs(X)))
            con_imagen(o, uv, im, .85)
        o, uv = rejilla('levanta', x if s > 0 else -x[::-1], np.linspace(-1.37, 1.37, 12), lambda X, Y: -.5 + alto(np.abs(X)) + .35 * np.maximum(np.abs(X) - .9, 0) ** 2 * (1 if s > 0 else .3))
        con_imagen(o, uv, im, .85)
        canto = crea('canto', [(s * a, -1.37, -.54) for a in x] + [(s * a, -1.37, -.53 + float(alto(a))) for a in x], [(i, i + 1, 71 + i, 70 + i) for i in range(69)])
        viste(canto, material('canto', '#cbb88c', .9, relieve=.6, escala=60))
    ch = material('polvo', '#ffc860', .5, emite=16)
    for i in range(150):
        t = rng.uniform(0, 1)
        a = t * 9 + rng.uniform(0, 6.28)
        r = .12 + .75 * t + rng.normal(0, .12)
        q = rng.uniform(.006, .017)
        viste(malla(lambda p: elipse(p, (0, 0, 0), (q,) * 3), ((-q * 1.5, q * 1.5),) * 3, q * .6, 'polvo'), ch).location = (r * math.cos(a), r * math.sin(a) * .6, .05 + 2.3 * t)
    punto((0, -.1, .55), 45, '#ffc35a', .25)
    punto((0, 0, 1.6), 25, '#ffb040', .4)
    luz((-4, -5, 5), 330, '#ffe8c8', 2.4)
    luz((4, 4, 3), 300, '#8aa0ff', 2)
    camara((0, -10.6, 6.2), (0, 0, .42), 85, .45, (0, -.3, 0))


def ajedrez(rng):
    cl, os_ = veta('clara', '#c79a5e', 1.3, 1.5), veta('oscura', '#3c2213', 1.6, 1.5)
    for i in range(-5, 6):
        for j in range(-4, 7):
            caja(i * 1.0, j * 1.0, -1.1, .995, .995, .2, cl if (i + j) % 2 else os_)
    negro = material('ébano', '#1c1310', .22, barniz=.6, relieve=.1, escala=8)
    boj = veta('boj', '#c08a48', 1.35, 1.2, 'Z', .35)
    base = [(0, 0), (.42, 0), (.44, .08), (.4, .16), (.3, .22), (.32, .28), (.2, .4)]
    peon = base + [(.14, .7), (.13, .86), (.24, .92), (.12, .98), (.2, 1.08), (.235, 1.2), (.2, 1.34), (.1, 1.42), (0, 1.43)]
    rey = [(a * 1.15, b) for a, b in base] + [(.17, 1.0), (.17, 1.5), (.32, 1.58), (.2, 1.66), (.22, 1.72), (.34, 2.1), (.3, 2.16), (.1, 2.24), (0, 2.26)]
    viste(torno('peón', peon), boj).location = (-.05, -.6, -1.0)
    k = [viste(torno('rey', rey), negro), caja(0, 0, 2.43, .1, .1, .4, negro), caja(0, 0, 2.45, .3, .1, .1, negro)]
    grupo(k, (1.45, 1.05, -.52), (.0, -math.pi / 2 - .02, .32))
    for x, y, m, p in ((-2, 3, negro, peon), (0, 4, negro, peon), (3, 3, negro, peon), (-3, 1, negro, peon), (2, 5, negro, rey), (-2, 5, negro, rey)):
        viste(torno('pieza', p), m).location = (x, y, -1)
    telon(degradado('#241a2c', '#4a2c1c'), 10, 22, 1, .5)
    luz((-3.5, -3.5, 5), 520, '#ffe6bd', 1.2)
    luz((4, 5, 4), 480, '#ffb870', 1.6)
    luz((5, -5, 2), 70, '#a8c0ff', 3)
    camara((-.6, -10.5, 2.6), (.05, 0, -.25), 85, .3, (-.05, -.6, -.2))



# ==================== adversarios ====================
def gaviota(rng):
    telon('Escena costa', 9, 17, 0, .75, 5, .8)
    mar(-3.1, '#2a5560', .3)
    roca = material('roca', '#5c5650', .95, relieve=1, escala=5, mancha=.8)
    viste(malla(lambda p: elipse(p, (0, 0, -3.1), (2.1, 1.5, 1.5)) + .28 * ruido(p, 1.7, 3) + .12 * ruido(p, 4.3, 1) + .05 * ruido(p, 9, 2), ((-3, 3), (-2.4, 2.4), (-4.4, -1)), .05, 'roca'), roca)
    # cuerpo: pecho, cuello y cabeza agachada hacia delante, mirando de frente y un poco de lado
    def cuerpo(p):
        a = np.concatenate([np.abs(p[..., :1]), p[..., 1:]], -1)
        h = elipse(p, (0, .15, -.45), (.62, .95, .68))
        h = suave(h, capsula(p, (0, -.45, -.2), (0, -.85, .55), .4, .27), .25)
        h = suave(h, elipse(p, (0, -.98, .68), (.33, .42, .32)), .12)
        h = suave(h, capsula(a, (.05, -1.25, .87), (.27, -.95, .93), .05, .07), .06)  # ceño
        h = suave(h, capsula(p, (0, .8, -.4), (0, 1.75, -.3), .3, .1), .2)
        return h + .012 * ruido(p, 9, 2)
    P = []
    o = malla(cuerpo, ((-1, 1), (-1.6, 2), (-1.4, 1.2)), .026, 'cuerpo')
    v = vertices(o)
    t = np.clip((v[:, 1] - .2) * 1.6 + (v[:, 2] + .35) * 1.3, 0, 1)[:, None]
    pinta(o, R.color('#f0ece4') * (1 - t) + R.color('#76828e') * t)
    pluma = material('pluma', rugoso=.7, pintura=True, relieve=.35, escala=24, pelusa=.4)
    P.append(viste(o, pluma))
    pico = material('pico', '#e0a020', .3, barniz=.4)
    for ang, g in ((.12, 1), (-.52, .8)):  # pico abierto
        t = np.linspace(0, 1, 26)
        gancho = -.16 * np.maximum(t - .68, 0) ** 1.5 * 6 if ang > 0 else 0 * t
        P.append(viste(tubo('pico', np.stack([0 * t, -1.28 - .72 * t * math.cos(ang), .62 + .72 * t * math.sin(ang) + gancho], 1), (.15 * g) * (1 - t) ** .55 + .008, 18, .75), pico))
    P.append(viste(malla(lambda q: elipse(q, (0, -1.4, .56), (.09, .3, .05)), ((-.2, .2), (-1.8, -1), (.4, .7)), .02, 'lengua'), material('lengua', '#b0302a', .4, sss=.3)))
    P.append(viste(malla(lambda q: elipse(q, (0, -1.82, .36), (.05, .07, .035)), ((-.1, .1), (-1.95, -1.7), (.28, .44)), .01, 'mancha'), material('mancha', '#b8261a', .35)))
    for s in (-1, 1):
        for q, c, r in ((0, '#f0c020', .105), (1, '#0a0806', .06)):
            e = viste(malla(lambda p: elipse(p, (0, 0, 0), (r,) * 3), ((-.15, .15),) * 3, .012, 'ojo'), material(f'ojo{q}', c, .08, barniz=1))
            e.location = (s * (.265 + .045 * q), -1.13 - .045 * q, .75)
            P.append(e)
    # alas: brazo y tres filas de plumas
    gris, punta = material('gris', '#7d8994', .65, relieve=.3, escala=20, pelusa=.3), material('negras', '#23262b', .6, relieve=.3, escala=20)
    blanca = material('blanca', '#ece8e0', .7, relieve=.3, escala=20, pelusa=.3)
    for s in (-1, 1):
        hueso = np.array([(.45, .1, .0), (1.1, .15, .75), (1.75, .1, 1.35), (2.45, .15, 1.55), (2.9, .2, 1.5)])
        fino = np.linspace(0, 4, 60)
        H = np.stack([np.interp(fino, range(5), hueso[:, i]) for i in range(3)], 1)
        for _ in range(12):
            H[1:-1] = (H[:-2] + H[1:-1] + H[2:]) / 3
        P.append(viste(tubo('brazo', H * RND(s, 1, 1), np.linspace(.24, .07, 60), 18, .7), gris))
        for fila, (n, lar, m0) in enumerate(((22, 1.45, blanca), (20, .95, gris), (18, .55, gris))):
            for i in range(n):
                u = i / (n - 1)
                b = H[int(u * 59)]
                a = -1.75 + 1.75 * u ** 1.6
                L = lar * (1 + .35 * u ** 2)
                q = np.linspace(0, 1, 14)
                d = RND(math.cos(a), 0, math.sin(a))
                ln = b + q[:, None] * L * d + np.stack([0 * q, .06 - .05 * fila + .012 * (i % 2) + .15 * q ** 2, -.12 * q ** 2], 1)
                P.append(viste(tubo('pluma', ln * RND(s, 1, 1), .125 * np.sin(np.pi * np.clip(q * .86 + .12, 0, 1)) ** .5 + .003, 10, .16), punta if fila == 0 and u > .72 else m0))
    pata = material('pata', '#d8932a', .5, relieve=.3, escala=20)
    for s in (-1, 1):
        P.append(viste(tubo('pata', [(s * .27, .1, -.95), (s * .32, .02, -1.35), (s * .34, .05, -1.75)], .06), pata))
        for k in (-.5, 0, .5):
            P.append(viste(tubo('dedo', [(s * .34, .05, -1.72), (s * .34 + .3 * math.sin(k), -.38 * math.cos(k), -1.78)], .045), pata))
    grupo(P, (0, 0, .2), (.05, 0, .42), .92)
    luz((-4, -5.5, 4.5), 700, '#fff0da', 2.2)
    luz((4.5, 3, 3.5), 520, '#ffd0a0', 2)
    luz((4, -6, 0), 160, '#bcd4ff', 4)
    camara((0, -14, .2), (0, 0, .0), 80, .35, (0, -1, .5))


def arana(rng):
    R.fondo('cueva', rng)
    x, y = np.linspace(-8, 8, 260), np.linspace(-7, 5, 220)
    o, _ = rejilla('suelo', x, y, lambda X, Y: -1.75 + .16 * ruido(np.stack([X, Y, 0 * X], -1), 1.6, 1) + .07 * ruido(np.stack([X, Y, 0 * X], -1), 4.7, 2))
    viste(o, material('suelo', '#4a3a2e', .95, relieve=1, escala=6, mancha=.8))
    f = lambda p: suave(suave(elipse(p, (0, 1.05, .45), (1.0, 1.2, .95)), elipse(p, (0, -.55, -.1), (.62, .72, .45)), .15), elipse(p, (0, -1.05, .02), (.42, .32, .34)), .12) + .015 * ruido(p, 8, 1)
    o = malla(f, ((-1.3, 1.3), (-1.6, 2.5), (-.8, 1.6)), .035, 'araña')
    piel = material('quitina', '#2a1c18', .4, relieve=.5, escala=16, barniz=.25, mancha=.4)
    P = [viste(o, piel)]
    pelo = R.material_pelo('pelillo', '#3c2a20', .4)
    q = rng.normal(size=(16000, 3))
    q = (q / np.linalg.norm(q, axis=1)[:, None] * RND(1.25, 1.8, 1.2) + RND(0, .3, .3)).astype(np.float32)
    for _ in range(14):
        q -= R.normal(f, q) * f(q)[:, None] * .8
    n = R.normal(f, q)
    d = n + RND(0, .6, .1)
    P.append(R.hebras('pelos', q[:, None] + d[:, None] * np.linspace(0, 1, 6)[None, :, None] * rng.uniform(.1, .26, (len(q), 1, 1)), .006, pelo))
    for s in (-1, 1):
        for i, (ax, ay, alto) in enumerate(((1.35, -2.0, 1.0), (2.15, -1.0, 1.35), (2.4, .5, 1.55), (1.9, 1.9, 1.6))):
            b = RND(s * .45, -.85 + .28 * i, -.05)
            rod = RND(s * ax * .72, ay * .72, alto)
            tob = RND(s * ax * 1.05, ay * 1.05, -.35)
            pie = RND(s * ax * 1.2, ay * 1.22, -1.68)
            K = np.array([b, (b + rod) / 2 + RND(0, 0, .2), rod, (rod + tob) / 2 + RND(s * .1, 0, .1), tob, pie])
            u = np.linspace(0, 5, 60)
            L = np.stack([np.interp(u, range(6), K[:, k]) for k in range(3)], 1)
            for _ in range(8):
                L[1:-1] = (L[:-2] + L[1:-1] + L[2:]) / 3
            g = np.interp(u, [0, 1, 1.9, 2.1, 3, 4, 5], [.15, .17, .12, .13, .11, .075, .03])
            P.append(viste(tubo('pata', L, g, 14), piel))
            m = 1500
            k = rng.integers(1, 59, m)
            w = rng.uniform(0, 6.28, m)
            t = L[k] - L[k - 1]
            t /= np.linalg.norm(t, axis=1)[:, None]
            e = np.cross(t, RND(.3, .9, .2))
            e /= np.linalg.norm(e, axis=1)[:, None]
            h = np.cos(w)[:, None] * e + np.sin(w)[:, None] * np.cross(t, e)
            P.append(R.hebras('pelos', L[k][:, None] + h[:, None] * g[k][:, None, None] * .9 + (h + t * .7)[:, None] * np.linspace(0, 1, 5)[None, :, None] * rng.uniform(.06, .17, (m, 1, 1)), .005, pelo))
        t = np.linspace(0, 1, 20)
        P.append(viste(tubo('quelícero', np.stack([s * (.17 + .03 * np.sin(t * 3)), -1.28 - .12 * np.sin(t * 2), -.05 - .42 * t], 1), .13 - .04 * t, 14), piel))
        P.append(viste(tubo('colmillo', np.stack([s * (.18 - .1 * t), -1.38 + .02 * t, -.45 - .3 * t], 1), .055 * (1 - t) ** .6 + .004, 12), material('colmillo', '#0d0707', .1, barniz=1)))
    ojo = material('ojo', '#ff7a10', .06, barniz=1, emite=1.4)
    for x, z, r in ((.12, .16, .095), (.31, .2, .07), (.17, .33, .055), (.38, .06, .045)):
        for s in (-1, 1):
            e = viste(malla(lambda p: elipse(p, (0, 0, 0), (r,) * 3), ((-.13, .13),) * 3, .012, 'ojo'), ojo)
            e.location = (s * x, -1.33 + 1.1 * x * x + .9 * max(z - .16, 0), z)
            P.append(e)
    grupo(P, (0, 0, 0), (.1, 0, .22), 1.0)
    luz((-4, -6, 4.5), 620, '#ffe0bc', 2)
    luz((4, 2.6, 4), 500, '#ff9a50', 1.6)
    luz((4, -6, 1), 130, '#a8b8ff', 3)
    camara((0, -14, 1.7), (0, 0, .1), 80, .35, (0, -1.3, 0))


# ==================== defectos ====================
def altura(rng):
    """Una escalera de caracol vista desde arriba."""
    pie = [material(f'peldaño{i}', c, .85, relieve=.7, escala=6, mancha=.6) for i, c in enumerate(('#7a7064', '#6b6156', '#857a6c'))]
    muro = [material(f'muro{i}', c, .9, relieve=.8, escala=5, mancha=.7) for i, c in enumerate(('#544c44', '#4a433c', '#5e554c'))]
    n = 20
    hie = material('hierro', '#17171a', .4, metal=.8)
    baranda = []
    for i in range(130):
        a, z = -i * 2 * math.pi / n + .6, -i * .42
        c = []
        for r, w in ((1.15, .167), (3.2, .167)):
            c += [(r * math.cos(a + w), r * math.sin(a + w)), (r * math.cos(a - w), r * math.sin(a - w))]
        c = [c[0], c[1], c[3], c[2]]
        o = crea('peldaño', [(*p, z) for p in c] + [(*p, z - .3) for p in c], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], False)
        f = o.modifiers.new('canto', 'BEVEL')
        f.width, f.segments = .035, 2
        viste(o, pie[i % 3])
        baranda.append((1.2 * math.cos(a), 1.2 * math.sin(a), z + .75))
        viste(tubo('barrote', [(1.2 * math.cos(a), 1.2 * math.sin(a), z), (1.2 * math.cos(a), 1.2 * math.sin(a), z + .75)], .022, 8), hie)
    viste(tubo('baranda', baranda, .05, 12), hie)
    for k in range(68):  # el muro, por hiladas
        for j in range(22):
            a = (j + .5 * (k % 2)) * 2 * math.pi / 22
            o = caja(3.55 * math.cos(a), 3.55 * math.sin(a), 6.4 - k * .9, .7, .99, .87, muro[rng.integers(3)])
            o.rotation_euler = (0, 0, a)
    for i in (9, 24, 39, 55, 72, 92, 112):  # antorchas
        a, z = -i * 2 * math.pi / n + .6, -i * .42 + 1.5
        punto((2.75 * math.cos(a), 2.75 * math.sin(a), z), 260, '#ff9a40', .15)
        llama((3.0 * math.cos(a), 3.0 * math.sin(a), z - .2), .5, .13, '#ff6a10', 1.6, i)
    d, _ = disco(3.4)
    viste(d, material('fondo', '#ffb860', .8, emite=1.5)).location = (0, 0, -56)
    punto((0, 0, -50), 9000, '#ffb050', 1)
    luz((-1, -2, 6.3), 520, '#b8ccff', 3, (0, 0, -3))
    camara((.45, -.6, 6.2), (-.1, .15, -14), 30, 2, (0, 0, -3))


def espejo(rng):
    R_ = material('pared', '#4a1c1e', .85, relieve=.4, escala=10, mancha=.6)
    caja(0, .75, 0, 16, .4, 14, R_)
    for i in range(-9, 10):
        viste(tubo('listón', [(i * .85, .53, -7), (i * .85, .53, 7)], .025, 8), material('listón', '#5e2a22', .7))
    oro = material('oro', '#c08a34', .3, metal=1, relieve=.3, escala=9, mancha=.6)
    A, B = 1.45, 2.0
    w = np.linspace(0, 2 * np.pi, 160)
    E = lambda k: np.stack([A * k * np.cos(w), -.02 + 0 * w, B * k * np.sin(w)], 1)
    viste(tubo('marco', E(1.09), .16, 20, .8), oro)
    viste(tubo('filo', E(1.0) - RND(0, .06, 0), .045, 12), oro)
    viste(tubo('filo2', E(1.2) - RND(0, .02, 0), .05, 12), oro)
    for i in range(44):
        a = i * 2 * math.pi / 44
        viste(malla(lambda q: elipse(q, (0, 0, 0), (.075, .08, .075)), ((-.1, .1),) * 3, .018, 'perla'), oro).location = (A * 1.09 * math.cos(a), -.17, B * 1.075 * math.sin(a))
    for s in (-1, 1):  # volutas arriba y abajo
        for z0, k in ((B * 1.2, 1), (-B * 1.2, -1)):
            t = np.linspace(0, 1, 60)
            r = .42 * (1 - t) ** .8 + .04
            q = t * 8.5
            viste(tubo('voluta', np.stack([s * (.46 - r * np.cos(q)), -.08 + 0 * t, z0 + k * (.12 + r * np.sin(q) * .75 + .1)], 1), .085 * (1 - .6 * t), 14), oro)
    viste(malla(lambda q: elipse(q, (0, 0, 0), (.2, .12, .28)), ((-.3, .3),) * 3, .02, 'gema'), material('gema', '#7a1420', .05, barniz=1)).location = (0, -.12, B * 1.2 + .22)
    # cristal: rayos y anillos desde el golpe
    viste(disco(1)[0], material('hueco', '#0c0a0a', .9))
    h = bpy.data.objects['disco']
    h.scale, h.rotation_euler, h.location = (A, B, 1), (math.pi / 2, 0, 0), (0, .06, 0)
    m = material('espejo', '#c4ccd2', .03, metal=1)
    cx, cz = .28, .35
    n = 17
    rad = np.sort(np.linspace(0, 2 * np.pi, n, endpoint=False) + rng.normal(0, .09, n))
    an = [0, .16, .45, .95, 1.7, 3.6]
    borde = lambda a, r: RND(cx + r * math.cos(a), cz + r * math.sin(a))

    def dentro(p):
        k = math.hypot(p[0] / A, p[1] / B)
        return p if k <= 1 else p / k
    jit = rng.normal(0, .07, (len(an), n))
    for i in range(len(an) - 1):
        for j in range(n):
            a, b = rad[j], rad[(j + 1) % n] + (2 * math.pi if j == n - 1 else 0)
            r = lambda k, j: an[k] * (1 + (jit[k, j % n] if 0 < k < len(an) - 1 else 0))
            q = [borde(a, r(i, j)), borde(b, r(i, j + 1)), borde(b, r(i + 1, j + 1)), borde((a + b) / 2, (r(i + 1, j) + r(i + 1, j + 1)) / 2 * 1.02), borde(a, r(i + 1, j))]
            if i == len(an) - 2 and math.hypot(q[0][0] / A, q[0][1] / B) > 1 and math.hypot(q[1][0] / A, q[1][1] / B) > 1:
                continue
            q = [dentro(p) for p in q]
            if (i == 0 and j % 3 == 0) or (i == 3 and j in (11, 12)) or (i == 2 and j == 12):
                continue  # trozos caídos
            c = np.mean(q, 0)
            tx, tz = rng.normal(0, .045, 2)
            pts = []
            for p in q:
                p2 = c + (p - c) * .975
                pts.append((p2[0], tx * (p2[0] - c[0]) + tz * (p2[1] - c[1]) - .01, p2[1]))
            o = crea('trozo', pts, [(0, 1, 2, 3, 4)], False)
            g = o.modifiers.new('grueso', 'SOLIDIFY')
            g.thickness = .03
            viste(o, m)
    # lo que refleja: velas y una sala oscura
    for x, z in ((-3.2, -.6), (-2.6, .1), (3.4, -.4)):
        llama((x, -6, z), .55, .13, '#ff6a10', 2)
        viste(torno('vela', [(0, 0), (.16, 0), (.17, -1.4), (0, -1.4)]), material('cera', '#d8c8a0', .5, sss=.4)).location = (x, -6, z - .15)
        punto((x, -5.8, z + .3), 90, '#ff9a48', .2)
    telon(degradado('#7c90b8', '#b06a3c'), -26, 46, 0, 1.1)
    luz((-3.6, -4.5, 3.6), 330, '#ffe0b0', 1.4)
    luz((4, -3.5, 1), 90, '#90b0ff', 2)
    camara((.5, -14.6, .3), (0, 0, .08), 80, .5)


# ==================== peligros ====================
def escalon(rng):
    n = 9
    ms = [veta(f'huella{i}', c) for i, c in enumerate(('#6b4526', '#5c3a1e', '#74502c'))]
    contra = [veta(f'contra{i}', c) for i, c in enumerate(('#4a2f1a', '#402814'))]
    roto = 3
    dentro = material('astilla', '#c08a50', .85, relieve=1, escala=20)
    for i in range(n):
        y, z = i * .95, -1.9 + i * .72
        if i != roto:
            caja(0, y, z, 6.4, 1.12, .16, ms[i % 3])
        if i != roto and i != roto + 1:
            caja(0, y + .5, z - .4, 6.4, .08, .72, contra[i % 2])
    y, z = roto * .95, -1.9 + roto * .72
    corte = lambda p, s: s * (p[..., 0] - .1) - (.62 + .3 * np.sin(p[..., 1] * 17 + s) * np.sin(p[..., 1] * 7 + 2 * s) + .16 * np.sin(p[..., 1] * 41 + p[..., 2] * 20))
    for s, g in ((-1, .2), (1, -.13)):  # dos mitades partidas y vencidas
        f = lambda p: np.maximum(np.maximum(np.maximum(np.abs(p[..., 1]) - .56, np.abs(p[..., 2]) - .08), np.abs(p[..., 0]) - 3.2), -corte(p, s) * .3)
        o = malla(f, ((-3.3, 3.3), (-.62, .62), (-.12, .12)), .022, 'rota')
        viste(o, ms[1])
        o.location, o.rotation_euler = (0, y, z - .17), (0, g * -s * s, 0)
    for i in range(26):  # astillas
        s = rng.choice([-1, 1])
        p = RND(.1 + s * rng.uniform(.55, .95), y + rng.uniform(-.5, .5), z - .16 - .12 * (s < 0))
        q = p + RND(-s * rng.uniform(.2, .6), rng.normal(0, .08), rng.normal(-.08, .1))
        viste(tubo('astilla', [p, (p + q) / 2, q], [.035, .025, .003], 5), dentro)
    for i in range(9):
        p = RND(rng.uniform(-1.6, 1.8), (roto - 1) * .95 + rng.uniform(-.4, .3), -1.9 + (roto - 1) * .72 + .1)
        a = rng.uniform(0, 3.1)
        viste(tubo('astilla', [p, p + RND(math.cos(a), math.sin(a) * .3, 0) * rng.uniform(.1, .4)], [.03, .004], 5), dentro)
    caja(0, y + 1.4, z - 2.4, 6.4, .1, 3, material('oscuro', '#080605', 1))
    for s in (-1, 1):  # zancas y pared
        for i in range(n):
            viste(tubo('balaustre', [(s * 2.95, i * .95, -1.9 + i * .72), (s * 2.95, i * .95, -.4 + i * .72)], .065, 12), contra[0])
        viste(tubo('pasamanos', [(s * 2.95, -1, -1.15), (s * 2.95, 9, 6.43)], .11, 14), ms[1])
    telon(degradado('#1c2030', '#17120f'), 10, 30, 3, .5)
    luz((-3.5, -4, 5.5), 1900, '#ffd9a0', .8, (.3, y, z))
    luz((4, -2, 6), 900, '#90b0ff', 2, (0, y, z))
    punto((.2, y + .1, z - 1.3), 6, '#5a7aff', .3)
    camara((.7, -10.6, 5.2), (.1, y - .1, z + .05), 85, .4)


def tentaculos(rng):
    telon(degradado('#101a30', '#5a6a80'), 10, 19, .5, .7)
    mar(-1.9, '#0c2430', .42, f=.9)
    piel = material('tentáculo', rugoso=.24, pintura=True, relieve=.3, escala=14, barniz=.5, sss=.15, mancha=.4)
    vent = material('ventosa', '#c98a80', .3, sss=.3, barniz=.4)
    for x, y, h, g, cur, s in ((-.95, .4, 3.7, .46, 1.0, 1), (1.05, .2, 3.3, .42, 1.15, -1), (.1, 1.5, 4.4, .5, .9, 1), (-2.4, 1.6, 2.6, .34, 1.0, -1), (2.7, 1.8, 2.5, .33, 1.1, 1), (.35, -1.0, 1.7, .24, 1.2, -1)):
        N = 110
        t = np.linspace(0, 1, N)
        a = math.pi / 2 + s * (.35 * np.sin(t * 5) - 4.6 * cur * np.maximum(t - .5, 0) ** 1.6 * 2.2)
        d = np.stack([np.cos(a), .12 * np.sin(t * 6 + x), np.sin(a)], 1) * h / N * 1.35
        L = RND(x, y, -2.6) + np.cumsum(d, 0)
        r = g * (1 - t) ** .75 + .02
        o = tubo('tentáculo', L, r, 28)
        v = vertices(o)
        lado = np.stack([np.sin(a), 0 * a, -np.cos(a)], 1) * -s  # cara de las ventosas
        dv = v - np.repeat(L, 28, 0)
        k = np.clip((dv * (np.repeat(lado, 28, 0) * .8 + RND(0, -.45, 0))).sum(1) / np.repeat(r, 28) * 1.6 - .25, 0, 1)[:, None]
        pinta(o, R.color('#4a2440') * (1 - k) + R.color('#c08a86') * k)
        viste(o, piel)
        i = 8
        while i < N - 6:
            eje = lado[i] * .8 + RND(0, -.6, 0)
            eje /= np.linalg.norm(eje)
            for q in (-1, 1):
                tr = np.cross(d[i] / np.linalg.norm(d[i]), eje)
                n = eje + q * tr * .42
                n /= np.linalg.norm(n)
                rr = r[i] * .3
                w = np.linspace(0, 2 * np.pi, 20)
                e = viste(crea('v', *_rosca(rr, rr * .42)), vent)
                e.location = L[i] + n * r[i] * 1.0
                e.rotation_euler = Vector(n).to_track_quat('Z', 'Y').to_euler()
            i += max(2, int(r[i] * .72 / (h / N * 1.35)))
    esp = material('espuma', '#d8e6ea', .8)
    for _ in range(260):
        x, y = [(-.95, .4), (1.05, .2), (.1, 1.5), (.35, -1.0), (-2.4, 1.6), (2.7, 1.8)][rng.integers(6)]
        a, r = rng.uniform(0, 6.28), rng.uniform(.4, .75)
        q = rng.uniform(.012, .045)
        viste(malla(lambda p: elipse(p, (0, 0, 0), (q,) * 3), ((-q * 1.5, q * 1.5),) * 3, q * .6, 'gota'), esp).location = (x + r * math.cos(a), y + r * math.sin(a), -1.62 + abs(rng.normal(0, .22)))
    luz((-4.5, -5, 4.5), 780, '#c8dcff', 2)
    luz((4.5, 3.5, 4), 900, '#ffb070', 1.6)
    luz((0, -7, -.5), 90, '#80c0c0', 4)
    camara((0, -14, .9), (0, 0, .05), 80, .35)


def _rosca(R1, r, n=22, k=10):
    a, b = np.linspace(0, 2 * np.pi, n, endpoint=False), np.linspace(0, 2 * np.pi, k, endpoint=False)
    A, B = np.meshgrid(a, b, indexing='ij')
    v = np.stack([(R1 + r * np.cos(B)) * np.cos(A), (R1 + r * np.cos(B)) * np.sin(A), r * np.sin(B)], -1).reshape(-1, 3)
    return v, [(i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + (j + 1) % k, i * k + (j + 1) % k) for i in range(n) for j in range(k)]


# ==================== amenazas ====================
def barco(rng):
    im = degradado('#0b1630', '#5f7f8a')
    g = ImageDraw.Draw(im)
    for _ in range(160):
        x, y, q = rng.uniform(0, 600), rng.uniform(0, 330), rng.uniform(.5, 1.4)
        g.ellipse([x - q, y - q, x + q, y + q], (220, 226, 240))
    g.ellipse([340, 172, 420, 252], (240, 236, 214))
    halo = Image.new('RGB', im.size)
    ImageDraw.Draw(halo).ellipse([295, 127, 465, 297], (92, 96, 88))
    from PIL import ImageChops
    im = ImageChops.add(im, halo.filter(ImageFilter.GaussianBlur(34)))
    telon(im, 13, 22, 1.2, 1.1)
    mar(-1.75, '#10303a', .3, 26, f=1.1)
    mad = veta('casco', '#3a2a20', 1.5, 1.4)
    P = []

    def casco(p):
        x = p[..., 0]
        t = np.clip((x + 2.1) / 4.4, 0, 1)
        an = .62 * np.sin(np.pi * np.clip(t * .8 + .2, 0, 1)) ** .6
        cub = .12 + .55 * np.maximum(-x - 1.0, 0) + .35 * np.maximum(x - 1.2, 0) ** 1.3
        y = np.abs(p[..., 1]) / np.maximum(an * np.clip((p[..., 2] + 1.05) / .9, 0.02, 1) ** .5, .03)
        return np.maximum(np.maximum((y - 1) * .3, p[..., 2] - cub), np.maximum(-p[..., 2] - 1.0, np.maximum(-x - 2.1, x - 2.35 + .5 * np.maximum(-p[..., 2], 0)))) * .7
    P.append(viste(malla(casco, ((-2.4, 2.6), (-.8, .8), (-1.15, 1.2)), .03, 'casco'), mad))
    for z in (-.55, -.25, .02):
        x = np.linspace(-2.05, 2.1, 50)
        for s in (-1, 1):
            t = np.clip((x + 2.1) / 4.4, 0, 1)
            y = .62 * np.sin(np.pi * np.clip(t * .8 + .2, 0, 1)) ** .6 * np.clip((z + 1.05) / .9, 0, 1) ** .5
            P.append(viste(tubo('traca', np.stack([x, s * (y + .01), z + .03 * (x / 2) ** 2], 1), .03, 8), mad))
    luzv = material('farol', '#50ff9a', .4, emite=5)
    for i in range(6):
        P.append(caja(-1.5 + i * .52, -.6, -.12, .16, .1, .15, luzv if i % 2 else material('oscuro', '#050505', 1)))
    palo = material('palo', '#2c2018', .8, relieve=.5, escala=12)
    P.append(viste(tubo('bauprés', [(2.0, 0, .35), (3.3, 0, .95)], [.07, .03]), palo))
    vela = material('vela', '#8c9a92', .9, relieve=.4, escala=10, mancha=.7)
    cab = material('cabo', '#1a1512', .9)
    for x, h, an in ((-1.35, 2.7, .95), (0, 3.5, 1.2), (1.3, 2.9, 1.0)):
        P.append(viste(tubo('palo', [(x, 0, -.2), (x + .05, 0, h)], [.075, .03]), palo))
        for z0, z1, w in ((.45, h * .52, an), (h * .56, h * .9, an * .72)):
            P.append(viste(tubo('verga', [(x - w * .75, -.55 * .7, z1), (x + w * .75, .55 * .7, z1)], .035), palo))
            n, k = 34, 26
            U, Q = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, k), indexing='ij')
            ab = .38 * np.sin(np.pi * np.clip(Q, .02, 1)) * (1 - .4 * U ** 2)
            v = np.stack([x + U * w * .75 * (.88 + .12 * Q) + ab * .55, U * .38 - ab, z1 - (1 - Q) * (z1 - z0)], -1)
            hueco = ruido(np.stack([U * 2.2, Q * 3, 0 * U + x], -1), 2.1, x * 3 + z0) + .35 * (Q < .22) * (1 + np.sin(U * 13 + x))
            c = [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(n - 1) for j in range(k - 1) if hueco[i, j] < .52]
            P.append(viste(crea('vela', v.reshape(-1, 3), c), vela))
        for s in (-1, 1):
            P.append(viste(tubo('obenque', [(x - .5, s * .55, .1), (x + .04, 0, h * .85)], .012, 6), cab))
            P.append(viste(tubo('obenque', [(x + .5, s * .55, .1), (x + .04, 0, h * .85)], .012, 6), cab))
    P.append(viste(tubo('estay', [(3.25, 0, .93), (1.35, 0, 2.8), (.05, 0, 3.4), (-1.3, 0, 2.6), (-2.1, 0, .7)], .012, 6), cab))
    P.append(viste(malla(lambda q: elipse(q, (0, 0, 0), (.1, .1, .14)), ((-.2, .2),) * 3, .02, 'farol'), luzv))
    P[-1].location = (-2.15, 0, 1.0)
    grupo(P, (-.1, 1.6, -1.05), (.05, -.04, -.62), 1.12)
    punto((-1.7, -.6, .3), 60, '#40ff90', .2)
    punto((.2, -.9, -1.0), 45, '#40ff90', .3)
    # niebla
    c = caja(0, 2.5, -.9, 26, 14, 2.6, material('niebla', '#ffffff'))
    m = c.data.materials[0]
    m.node_tree.nodes.clear()
    vol, sal = m.node_tree.nodes.new('ShaderNodeVolumePrincipled'), m.node_tree.nodes.new('ShaderNodeOutputMaterial')
    vol.inputs['Density'].default_value, vol.inputs['Color'].default_value = .055, (.75, .9, .95, 1)
    m.node_tree.links.new(vol.outputs[0], sal.inputs['Volume'])
    luz((3, 8, 6), 1500, '#dfe8ff', 2)
    luz((-5, -6, 5), 420, '#9fc0ff', 3)
    camara((0, -15.5, .5), (0, 0, .45), 80, .5, (0, 1.4, .3))


def reloj(rng):
    piedras(rng, 1.4, ('#3c4048', '#444952', '#343840'), lambda x, z: math.hypot(x, z) < 2.0)
    esf = pergamino(1200, rng, '#e6d9b8')
    g = ImageDraw.Draw(esf)
    P = lambda a, r: (600 + r * math.sin(a), 600 - r * math.cos(a))
    for r in (585, 540, 372):
        g.ellipse([600 - r, 600 - r, 600 + r, 600 + r], outline='#2a1c12', width=6)
    for i in range(60):
        a = i * math.pi / 30
        g.line([P(a, 582), P(a, 543)], '#2a1c12', 14 if i % 5 == 0 else 5)
    f = fuente('CrimsonPro-Bold.ttf', 120)
    for i, l in enumerate(('XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI')):
        a = i * math.pi / 6
        t = Image.new('L', (320, 320))
        ImageDraw.Draw(t).text((160, 160), l, 255, f, 'mm')
        t = t.rotate(-math.degrees(a) + (180 if 3 < i < 9 else 0), Image.BICUBIC)
        x, y = P(a, 455)
        esf.paste('#1e130c', (int(x) - 160, int(y) - 160), t)
    for i in range(12):
        a = i * math.pi / 6
        g.polygon([P(a, 330), P(a + .1, 215), P(a, 150), P(a - .1, 215)], '#7c2f22' if i % 3 == 0 else '#8c6a3a')
    d, uv = disco(1.72)
    con_imagen(d, uv, esf, .7, .28)
    d.rotation_euler, d.location = (math.pi / 2, 0, 0), (0, .62, 0)
    lat = material('latón', '#a87830', .32, metal=1, relieve=.25, escala=7, mancha=.7)
    m = [viste(torno('aro', [(1.68, -.1), (1.7, .05), (1.78, .16), (1.95, .18), (2.0, .1), (2.08, .12), (2.12, .0), (2.12, -.3)]), lat)]
    for i in range(24):
        a = i * math.pi / 12
        m.append(viste(malla(lambda q: elipse(q, (0, 0, 0), (.055, .055, .05)), ((-.08, .08),) * 3, .015, 'clavo'), lat))
        m[-1].location = (1.87 * math.cos(a), 1.87 * math.sin(a), .18)
    grupo(m, (0, .6, 0), (math.pi / 2, 0, 0))
    hie = material('hierro', '#15120f', .35, metal=.7, relieve=.2)
    for a, L, an, y in ((-.42, .98, .1, .5), (-.075, 1.45, .075, .42)):  # casi medianoche
        u = np.array([(0, -.35), (an * .6, -.3), (an * .35, 0), (an * .5, L * .5), (an * 1.8, L * .66), (an * .5, L * .8), (0, L), (-an * .5, L * .8), (-an * 1.8, L * .66), (-an * .5, L * .5), (-an * .35, 0), (-an * .6, -.3)])
        c, s = math.cos(a), math.sin(a)
        o = crea('aguja', [(x * c + z * s, y, -x * s + z * c) for x, z in u], [tuple(range(12))], False)
        k = o.modifiers.new('grueso', 'SOLIDIFY')
        k.thickness = .05
        viste(o, hie)
    e = viste(torno('eje', [(0, .1), (.08, .09), (.13, .03), (.13, -.1)]), lat)
    e.location, e.rotation_euler = (0, .38, 0), (math.pi / 2, 0, 0)
    for x, z, r, n in ((-2.35, -1.95, .8, 18), (2.3, -2.15, .95, 22), (2.75, 1.9, .7, 16)):  # engranajes
        w = np.linspace(0, 2 * np.pi, n * 8, endpoint=False)
        rr = r * (1 + .09 * np.clip(np.sin(w * n) * 3, -1, 1))
        v = np.concatenate([np.stack([q * np.cos(w), 0 * w, q * np.sin(w)], 1) for q in (rr, .62 * r)])
        N = len(w)
        o = viste(crea('engranaje', v, [(i, (i + 1) % N, N + (i + 1) % N, N + i) for i in range(N)], False), lat)
        k = o.modifiers.new('grueso', 'SOLIDIFY')
        k.thickness = .16
        o.location = (x, .75, z)
        for i in range(3):
            a = i * math.pi / 3 + .2
            viste(tubo('radio', [(x - .65 * r * math.cos(a), .75, z - .65 * r * math.sin(a)), (x + .65 * r * math.cos(a), .75, z + .65 * r * math.sin(a))], .06 * r), lat)
    luz((-4.5, -4.5, 4.5), 620, '#a9c4ff', 1.4)
    luz((3.5, -5, -2.5), 260, '#ffb060', 1.6)
    luz((0, -2.2, 3.2), 50, '#ffd9a0', .6)
    camara((.9, -14.5, -1.0), (0, .4, 0), 85, .5)


# ==================== objetivos ====================
def llave(rng):
    tablas(-.3, col=('#4a2d18', '#553620', '#3e2513'))
    P = []
    im = pergamino(1000, rng, '#e4d3aa')
    g = ImageDraw.Draw(im)
    for i in range(13):
        x = 120
        while x < 840:
            a = rng.integers(20, 100)
            y = 150 + i * 54
            g.line([(q, y + 7 * math.sin(q * .3 + i) * math.cos(q * .11)) for q in range(x, min(x + a, 880), 4)], '#3a2416', 6)
            x += a + 24
    o, uv = rejilla('carta', np.linspace(-1.75, 1.75, 80), np.linspace(-1.75, 1.75, 80), lambda x, y: -.24 + .1 * np.abs(np.sin(y * 1.35 + .1)) + .02 * np.sin(x * 2 + y))
    P.append(con_imagen(o, uv, im, .9))
    grupo(P, (-.1, .15, 0), (0, 0, .18))
    f = lambda p: np.maximum(np.hypot(p[..., 0], p[..., 1]) - .4 - .035 * np.sin(np.arctan2(p[..., 1], p[..., 0]) * 5 + 1) - .03 * np.sin(np.arctan2(p[..., 1], p[..., 0]) * 9), np.abs(p[..., 2]) - .06) - .035
    lac = material('lacre', '#8c1418', .3, barniz=.4, sss=.15, relieve=.15, escala=8)
    s = [viste(malla(f, ((-.6, .6), (-.6, .6), (-.15, .15)), .015, 'lacre'), lac)]
    w = np.linspace(0, 2 * np.pi, 60)
    s.append(viste(tubo('sello', np.stack([.28 * np.cos(w), .28 * np.sin(w), .1 + 0 * w], 1), .022), lac))
    for i in range(8):
        a = i * math.pi / 4
        s.append(viste(tubo('rayo', [(.05 * math.cos(a), .05 * math.sin(a), .1), (.2 * math.cos(a), .2 * math.sin(a), .1)], [.03, .012], 8), lac))
    grupo(s, (.95, -1.0, -.08), (0, 0, 0), 1.05)
    hie = material('hierro', '#6e5a42', .36, metal=1, relieve=.45, escala=9, mancha=.8)
    K = []
    for x, y in ((0, 1.62), (-.33, 1.1), (.33, 1.1)):  # trébol
        K.append(viste(tubo('aro', np.stack([x + .3 * np.cos(w), y + .3 * np.sin(w), 0 * w], 1), .075, 16), hie))
    K.append(viste(torno('caña', [(0, .72), (.12, .72), (.17, .66), (.12, .58), (.16, .5), (.1, .42), (.085, .3), (.085, -1.3), (.12, -1.36), (.1, -1.44), (.13, -1.9), (.05, -1.97), (0, -1.97)]), hie))
    K[-1].rotation_euler = (-math.pi / 2, 0, 0)
    for y, l in ((-1.45, .62), (-1.62, .42), (-1.8, .62)):
        K.append(caja(l / 2 + .05, y, 0, l, .12, .1, hie))
    K.append(caja(.34, -1.62, 0, .12, .45, .1, hie))
    grupo(K, (-.1, .1, .06), (0, .02, -.72), 1.0)
    luz((-4, 1.5, 4.5), 420, '#ffe3b4', 1.0)
    luz((4, -3, 4), 110, '#9db4ff', 2.5)
    luz((2, 5, 3), 260, '#ffb870', 1.5)
    camara((.2, -6.8, 9.6), (0, -.05, 0), 85, .5)


def cofre(rng):
    tierra, _ = rejilla('suelo', np.linspace(-8, 8, 200), np.linspace(-6, 8, 200), lambda x, y: -1.4 + .07 * ruido(np.stack([x, y, 0 * x], -1), 1.7, 1) + .03 * ruido(np.stack([x, y, 0 * x], -1), 5, 2))
    viste(tierra, material('tierra', '#3c3026', .95, relieve=1, escala=8, mancha=.8))
    telon(degradado('#141a28', '#2c2320'), 9, 22, 1, .6)
    ms = [veta(f'cofre{i}', c) for i, c in enumerate(('#6a4122', '#5a3519', '#744a28'))]
    hie = material('hierro', '#3a3634', .4, metal=.9, relieve=.4, escala=10, mancha=.4)
    oro = material('oro', '#e0a832', .22, metal=1)
    P = []
    for i in range(4):
        z = -1.12 + i * .36
        for y in (-.85, .85):
            P.append(caja(0, y, z, 2.9, .13, .35, ms[i % 3]))
        for x in (-1.42, 1.42):
            P.append(caja(x, 0, z, .13, 1.7, .35, ms[(i + 1) % 3]))
    P.append(caja(0, 0, -1.25, 2.9, 1.7, .1, ms[0]))
    for x in (-1.05, 0, 1.05):
        P.append(caja(x, -.93, -.58, .24, .05, 1.5, hie))
        for z in (-1.15, -.6, -.05):
            P.append(viste(malla(lambda q: elipse(q, (0, 0, 0), (.055, .05, .055)), ((-.08, .08),) * 3, .015, 'clavo'), hie))
            P[-1].location = (x, -.97, z)
    for x in (-1.45, 1.45):
        for y in (-.85, .85):
            P.append(caja(x, y, -.58, .2, .24, 1.52, hie))
    P.append(caja(0, -.98, -.02, .46, .09, .5, oro))
    P.append(viste(tubo('ojo', [(0, -1.05, .03), (0, -1.0, .03)], .06), material('negro', '#050403', .9)))
    # tapa: medio barril, abierta hacia atrás
    T = []
    n = 9
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
        v = [(x, -r * math.cos(a), r * math.sin(a) * .85) for x in (-1.45, 1.45) for a in (a0 + .012, a1 - .012) for r in (.93, .8)]
        T.append(viste(crea('duela', v, [(0, 2, 6, 4), (1, 5, 7, 3), (0, 4, 5, 1), (2, 3, 7, 6), (0, 1, 3, 2), (4, 6, 7, 5)], False), ms[i % 3]))
    t = np.linspace(0, math.pi, 40)
    for x in (-1.4, -1.05, 0, 1.05, 1.4):  # flejes
        v = [(x + e, -r * math.cos(a), r * math.sin(a) * .85) for a in t for e, r in ((-.11, .9), (.11, .9), (.11, .97), (-.11, .97))]
        T.append(viste(crea('fleje', v, [(4 * i + j, 4 * i + (j + 1) % 4, 4 * i + 4 + (j + 1) % 4, 4 * i + 4 + j) for i in range(39) for j in range(4)] + [(0, 1, 2, 3), (156, 159, 158, 157)], False), hie))
    for s in (-1, 1):
        c = [(s * 1.38, 0, 0)] + [(s * 1.38, -.85 * math.cos(q), .72 * math.sin(q)) for q in t]
        T.append(viste(crea('testero', c, [(0, i, i + 1) for i in range(1, 40)], False), ms[1]))
    for o in T:
        o.location = RND(*o.location) + RND(0, -.9, 0)
    P.append(grupo(T, (0, .9, .16), (-1.75, 0, 0)))
    # monedas y joyas
    def monton(x, y):
        return -.28 + .42 * np.exp(-(x / .9) ** 2 - (y / .6) ** 2)
    for i in range(420):
        x, y = rng.uniform(-1.25, 1.25), rng.uniform(-.7, .7)
        o = viste(torno('moneda', [(0, .02), (.1, .02), (.125, .028), (.135, .015), (.135, -.015), (0, -.02)], lados=22), oro)
        o.location, o.rotation_euler = (x, y, monton(x, y) + rng.uniform(-.06, .05)), (rng.normal(0, .5), rng.normal(0, .5), 0)
        P.append(o)
    for i in range(11):
        x, y = rng.uniform(-1.7, 1.7), rng.uniform(-2.3, -1.25)
        viste(torno('moneda', [(0, .02), (.1, .02), (.125, .028), (.135, .015), (.135, -.015), (0, -.02)], lados=30), oro).location = (x, y, -1.3)
    for i, c in enumerate(('#b01828', '#1860a8', '#189050', '#b01828', '#8030a0')):
        x, y = -.8 + i * .4, -.45 + .2 * (i % 2)
        o = viste(torno('gema', [(0, .1), (.08, .1), (.15, .03), (0, -.14)], lados=8), cristal(f'gema{i}', c, ior=1.6))
        o.data.shade_flat()
        o.location, o.rotation_euler = (x, y, monton(x, y) + .13), (.4, .3 * i, 0)
        P.append(o)
    grupo(P, (0, .2, 0), (0, 0, .42), 1.0)
    punto((0, .0, .75), 170, '#ffc040', .3)
    luz((-4, -5, 4.5), 1000, '#ffe4c0', 1.8)
    luz((4.5, 3.5, 3.5), 420, '#8fb0ff', 2)
    camara((0, -12, 4.6), (0, .15, -.05), 85, .4)


# ==================== lugares ====================
def faro(rng):
    telon('Escena costa', 12, 24, 3.2, .75, 4, .8)
    mar(-2.35, '#24505a', .3, 26)
    roca = material('roca', '#5a5048', .95, relieve=1, escala=4, mancha=.8)
    viste(malla(lambda p: suave(elipse(p, (.2, .6, -2.5), (2.4, 1.8, 1.55)), elipse(p, (-1.9, .3, -2.7), (1.3, 1.1, .85)), .3) + .3 * ruido(p, 1.5, 3) + .14 * ruido(p, 3.7, 1) + .05 * ruido(p, 8, 2), ((-3.9, 3.4), (-2.2, 3), (-3.6, -.4)), .05, 'roca'), roca)
    hierba = material('hierba', '#5a6a34', 1, relieve=1, escala=20, mancha=.6)
    viste(malla(lambda p: elipse(p, (.2, .7, -1.28), (1.5, 1.05, .3)) + .08 * ruido(p, 3, 1), ((-1.8, 2.2), (-.8, 2.2), (-1.8, -.8)), .04, 'hierba'), hierba)
    P = []
    alt = np.linspace(0, 1, 6)
    for i in range(5):
        r = lambda t: .56 - .2 * t
        P.append(viste(torno('banda', [(r(alt[i]), 2.5 * alt[i]), (r(alt[i + 1]), 2.5 * alt[i + 1])], lados=64), material(f'cal{i % 2}', '#e6ded0' if i % 2 else '#a02a22', .7, relieve=.35, escala=14, mancha=.35)))
    gris = material('hierro', '#22282e', .4, metal=.7)
    P.append(viste(torno('balcón', [(.34, 2.45), (.52, 2.52), (.54, 2.58), (.52, 2.62), (0, 2.62)]), gris))
    w = np.linspace(0, 2 * np.pi, 50)
    P.append(viste(tubo('baranda', np.stack([.5 * np.cos(w), .5 * np.sin(w), 2.82 + 0 * w], 1), .014), gris))
    for i in range(16):
        a = i * math.pi / 8
        P.append(viste(tubo('barrote', [(.5 * math.cos(a), .5 * math.sin(a), 2.6), (.5 * math.cos(a), .5 * math.sin(a), 2.82)], .01, 6), gris))
        if i % 2:
            P.append(viste(tubo('montante', [(.29 * math.cos(a), .29 * math.sin(a), 2.6), (.29 * math.cos(a), .29 * math.sin(a), 3.08)], .014, 6), gris))
    P.append(viste(torno('luz', [(0, 2.66), (.15, 2.68), (.2, 2.85), (.15, 3.0), (0, 3.02)]), material('lámpara', '#ffc45a', .4, emite=6)))
    P.append(viste(torno('cúpula', [(.36, 3.06), (.36, 3.1), (.28, 3.24), (.12, 3.36), (.04, 3.42), (.03, 3.55), (0, 3.56)]), material('cúpula', '#a02a22', .45, barniz=.3)))
    osc = material('ventana', '#ffbe60', .4, emite=1.6)
    for z in (.95, 1.75):
        P.append(caja(.05, -(.56 - .08 * z) + .01, z, .13, .08, .22, osc))
    P.append(caja(.0, -.53, .24, .26, .1, .48, veta('puerta', '#4a2c18', eje='Z')))
    grupo(P, (.25, .7, -1.12), (0, 0, .1), 1.0)
    punto((.25, .1, 1.75), 60, '#ffc060', .15)
    # caseta
    caja(-.95, .9, -.83, .95, .75, .6, material('muro', '#d8cdb8', .85, relieve=.4, escala=12, mancha=.4))
    tej = material('teja', '#7a3a26', .8, relieve=.8, escala=14, mancha=.5)
    viste(crea('tejado', [(-1.5, .45, -.55), (-.4, .45, -.55), (-.4, 1.35, -.55), (-1.5, 1.35, -.55), (-1.5, .9, -.12), (-.4, .9, -.12)], [(0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)], False), tej)
    caja(-.95, .51, -.8, .2, .04, .22, osc)
    luz((-5, -5, 4.5), 900, '#ffd9b0', 2)
    luz((5, 3, 4), 700, '#ffb080', 2)
    luz((4, -7, 1), 200, '#a8c4ff', 4)
    camara((0, -16, 1.2), (0, 0, .1), 85, .6, (.2, .4, .5))


def cabana(rng):
    telon(degradado('#0e1a34', '#4a5a78'), 13, 26, 3, .8)
    nieve = material('nieve', '#dfe6f0', .75, relieve=.3, escala=14, sss=.2)
    s, _ = rejilla('nieve', np.linspace(-11, 11, 260), np.linspace(-7, 13, 260), lambda x, y: -1.45 + .16 * ruido(np.stack([x, y, 0 * x], -1), .8, 1) + .04 * ruido(np.stack([x, y, 0 * x], -1), 2.6, 2) + .03 * np.maximum(y, 0))
    viste(s, nieve)
    mad = [veta(f'tronco{i}', c, 1.6, 1.6) for i, c in enumerate(('#6a4526', '#5c3a1e'))]
    P = []
    for i in range(8):
        z = -1.3 + i * .2
        P.append(viste(tubo('tronco', [(-1.4, -.9, z), (1.4, -.9, z)], .11, 14), mad[i % 2]))
        for x in (-1.25, 1.25):
            P.append(viste(tubo('tronco', [(x, -1.05, z + .1), (x, 1.05, z + .1)], .11, 14), mad[(i + 1) % 2]))
    for s in (-1,):  # frontón
        for i in range(6):
            a = 1.25 * (1 - i / 6)
            P.append(viste(tubo('frontón', [(-a, -.9, .3 + i * .2), (a, -.9, .3 + i * .2)], .11, 14), mad[i % 2]))
    for s in (-1, 1):  # tejado a dos aguas, con nieve
        for g, m, dz in ((.1, veta('tabla', '#3e2614', eje='Y'), 0), (.17, nieve, .12)):
            o = caja(s * .82, 0, .92 + dz, 2.25 - dz, 2.6 - dz, g, m)
            o.rotation_euler = (0, s * .79, 0)
            P.append(o)
    piedra = material('piedra', '#6a625a', .9, relieve=1, escala=7, mancha=.7)
    P.append(caja(.75, .35, 1.45, .42, .42, 1.3, piedra))
    P.append(caja(.75, .35, 2.13, .5, .5, .12, nieve))
    osc = material('ventana', '#ffb040', .4, emite=2.2)
    marco = veta('marco', '#3a2210', eje='Z')
    for x in (-.78, .78):
        P.append(caja(x, -1.0, -.45, .5, .08, .5, osc))
        for a, b, c, d in ((x, -.45, .05, .56), (x, -.45, .56, .05), (x, -.18, .6, .07), (x, -.72, .6, .07), (x - .27, -.45, .07, .56), (x + .27, -.45, .07, .56)):
            P.append(caja(a, -1.05, b, c, .06, d, marco))
    P.append(caja(0, -1.0, -.8, .56, .1, 1.1, veta('puerta', '#7a4a24', eje='Z')))
    P.append(caja(0, -.98, .62, .3, .1, .3, osc))
    grupo(P, (0, .9, .02), (0, 0, .42), .92)
    punto((-.9, -1.3, -.6), 40, '#ffa040', .3)
    punto((.9, -.7, -.6), 25, '#ffa040', .3)
    pin = material('pino', '#1c3a2a', .9, relieve=1, escala=16, mancha=.5)
    tro = material('tronco', '#33241a', .9)
    for x, y, h in ((-2.3, 1.8, 4.2), (2.2, 2.4, 4.8), (-3.6, 3.2, 5.2), (3.7, 3.4, 5.0), (-1.0, 4.4, 5.4), (.9, 5, 5.8), (-2.6, -.6, 1.7), (2.5, -.4, 1.5), (-5.2, 5, 6), (5.4, 5, 6), (2.7, 6, 6.4), (-3.0, 6.4, 6.4)):
        pino(x, y, -1.5, h, pin, tro, rng)
    co = material('copo', '#ffffff', .8, emite=.5)
    for _ in range(150):
        q = rng.uniform(.012, .028)
        viste(malla(lambda p: elipse(p, (0, 0, 0), (q,) * 3), ((-q * 1.5, q * 1.5),) * 3, q * .7, 'copo'), co).location = (rng.uniform(-3, 3), rng.uniform(-4, 3), rng.uniform(-1.3, 3.2))
    luz((-5, -4, 6), 700, '#a8c0ff', 2.4)
    luz((5, 5, 5), 700, '#c0d0ff', 2.4)
    camara((0, -16, 2.4), (0, 0, .25), 85, .6, (0, 0, 0))


# ==================== adversarios únicos: con las caras de retratos.py ====================
R.PERSONAJES.update({
    'capitan': dict(nombre='Unico capitan', fondo='escena noche', piel='#b98262', rubor='#a04a38', iris='#3a4a50', iris2='#88a4a8', pelo='#17120f', barba_color='#1c1613', peinado='melena', largo_pelo=1.5, volumen=.1, rizo=.03, raya=0, barba=.72, sonrisa=-.15, ladeada=.8, enfado=.75, arco=.1, giro=-.24, nariz=1.3, nariz_ancha=1.25, mandibula=1.16, ojo=.115, ojo_bajo=.095, pestanas=.006, ceja_gruesa=1.6, labios=.8, color_labios='#8a4a40', cuello=1.2, hombros=1.1, cicatriz='#d8a088',
                    sombrero=dict(color='#1c2230', cinta='#a07a30', ala=1.7, inclina=-.06, ladea=-.08), ropa=dict(tipo='abrigo', color='#1c2a44', solapa='#24365a', camisa='#cfc4ac', uve=.36, botones=2, panuelo='#7a1e1c')),
    'reina': dict(nombre='Unico reina', fondo='hielo', piel='#b4c4d4', rubor='#7088b0', color_sombra='#2a3a68', sombra_ojos=.6, iris='#3a8ac8', iris2='#c0f0ff', blanco='#eef4f8', pelo='#c8d0d8', cejas_color='#8a98a8', peinado='melena', largo_pelo=2.6, volumen=.1, raya=.02, rasgado=.24, sonrisa=.05, enfado=.45, giro=.24, nariz=1.0, nariz_ancha=.82, mandibula=.88, largo=1.05, labios=1.0, color_labios='#4a5a88', pestanas=.02, ojo=.12, ojo_bajo=.1, corona='#a8d8f0',
                  ropa=dict(tipo='tunica', color='#1e3460', solapa='#b8c4d4', camisa='#16243f', uve=.34, colgante='#80e0ff')),
})


ILUSTRACIONES = {
    'linterna': ('Objeto linterna', linterna), 'brujula': ('Objeto brujula', brujula),
    'hoguera': ('Accion hoguera', hoguera), 'puerta': ('Accion puerta', puerta),
    'libro': ('Talento libro', libro), 'ajedrez': ('Talento ajedrez', ajedrez),
    'gaviota': ('Adversario gaviota', gaviota), 'arana': ('Adversario arana', arana),
    'altura': ('Defecto altura', altura), 'espejo': ('Defecto espejo', espejo),
    'escalon': ('Peligro escalon', escalon), 'tentaculos': ('Peligro tentaculos', tentaculos),
    'barco': ('Amenaza barco', barco), 'reloj': ('Amenaza reloj', reloj),
    'llave': ('Objetivo llave', llave), 'cofre': ('Objetivo cofre', cofre),
    'faro': ('Lugar faro', faro), 'cabana': ('Lugar cabana', cabana),
    'capitan': None, 'reina': None,  # retratos
}


def escena(k, rapido, salida, semilla=5):
    if k in R.PERSONAJES:
        return R.escena(k, rapido, salida)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    nombre, f = ILUSTRACIONES[k]
    s = bpy.context.scene
    s.world = bpy.data.worlds.new('mundo')
    s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .55, .65, 1)
    s.world.node_tree.nodes['Background'].inputs[1].default_value = .12
    f(np.random.default_rng(semilla))
    R.fotografia(nombre, rapido, salida)


if __name__ == '__main__':
    a = argparse.ArgumentParser()
    a.add_argument('cual', nargs='*')
    a.add_argument('--rapido', action='store_true')
    a.add_argument('--salida', default=str(SALIDA))
    a = a.parse_args()
    for k in a.cual or ILUSTRACIONES:
        escena(k, a.rapido, a.salida)
