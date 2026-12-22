#!/usr/bin/env python3
"""
Modela y fotografía en 3D los retratos de ejemplo (piezas/Ejemplo/Retrato *.jpg). Todo es propio: la forma sale de fórmulas
de este archivo, sin modelos, fotos ni texturas de nadie. Son personajes inventados.

  pip install bpy scikit-image pillow        (Blender como módulo de Python; tiene que coincidir con tu versión de Python)
  python herramientas/retratos.py            hace todos
  python herramientas/retratos.py nora --rapido --salida /tmp    solo uno, en pequeño, para probar

Unidades: el radio de la cabeza es más o menos 1. x a la derecha, z arriba y la cámara mira desde -y.
Licencia: MIT, como el resto del programa.
"""
import argparse
import math
from pathlib import Path

import bpy
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from skimage.measure import marching_cubes

SALIDA = Path(__file__).resolve().parent.parent / 'piezas' / 'Ejemplo'
V = lambda *a: np.array(a, dtype=np.float32)


def color(h):
    """#rrggbb → lineal, que es como trabaja Blender."""
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


# ==================== formas: distancia a la superficie, negativa por dentro ====================
def suave(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def resta(a, b, k):
    return -suave(-a, b, k)


def elipse(p, c, r):
    q = (p - V(*c)) / V(*r)
    n = np.linalg.norm(q, axis=-1)
    return n * (n - 1) / np.maximum(np.linalg.norm(q / V(*r), axis=-1), 1e-6)


def capsula(p, a, b, ra, rb):
    a, b = V(*a), V(*b)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1) - (ra + (rb - ra) * t)


def ruido(p, f, s=0):
    """Ondas mezcladas: barato y bastante irregular para mechones y pliegues."""
    q = p * f + s
    return (np.sin(q[..., 0] * 1.7 + np.sin(q[..., 1] * 1.3 + s)) + np.sin(q[..., 1] * 2.1 + np.sin(q[..., 2] * 1.1)) + np.sin(q[..., 2] * 1.9 + np.sin(q[..., 0] * 1.5 + 2 * s))) / 3


OJO = (.335, -.66, .1)
OJO_R = .235


class Cabeza:
    def __init__(self, d):
        self.d = d
        self.base = lambda p: self._base(p)

    def _base(self, p):
        d = self.d
        jaw, largo = d.get('mandibula', 1), d.get('largo', 1)
        a = np.concatenate([np.abs(p[..., :1]), p[..., 1:]], -1)  # simétrica
        h = elipse(p, (0, .1, .28), (.86, .94, .92))
        h = suave(h, elipse(p, (0, -.16, -.36 * largo), (.6 * jaw, .64, .56 * largo)), .38)
        h = suave(h, elipse(a, (.4, -.52, -.2), (.3, .3, .28)), .22)  # pómulos
        h = suave(h, elipse(p, (0, -.6, -.72 * largo), (.24 * jaw, .2, .17)), .22)  # barbilla
        h = resta(h, elipse(a, (.36, -1.02, .12), (.25, .24, .19)), .16)  # cuencas
        ceja = d.get('arco', .06)
        h = suave(h, capsula(a, (.12, -.86, .34), (.52, -.72, .37), ceja, ceja * .8), .16)
        h = suave(h, capsula(p, (0, .16, -.5), (0, .3, -1.9), .36 * d.get('cuello', 1), .44 * d.get('cuello', 1)), .16)
        return h

    def cara_y(self, x, z):
        """Hasta dónde llega la cara en ese punto, para apoyar labios y cejas."""
        x, z = np.broadcast_arrays(np.asarray(x, np.float32), np.asarray(z, np.float32))
        lo, hi = np.full(x.shape, -1.5, np.float32), np.full(x.shape, .0, np.float32)
        for _ in range(22):
            m = (lo + hi) / 2
            f = self.base(np.stack([x, m, z], -1))
            lo, hi = np.where(f > 0, m, lo), np.where(f > 0, hi, m)
        return hi

    def abierto(self, a):
        """Hueco entre los párpados."""
        d = self.d
        x, z = a[..., 0] - OJO[0], a[..., 2] - OJO[2]
        z = z - x * d.get('rasgado', .1)
        alto, bajo = d.get('ojo', .145), d.get('ojo_bajo', .115)
        return np.maximum(np.hypot(x / .205, z / np.where(z > 0, alto, bajo)) - 1, 0) * .1 - np.maximum(1 - np.hypot(x / .205, z / np.where(z > 0, alto, bajo)), 0) * .1

    def __call__(self, p):
        d = self.d
        a = np.concatenate([np.abs(p[..., :1]), p[..., 1:]], -1)
        h = self.base(p)
        n, an = d.get('nariz', 1), d.get('nariz_ancha', 1)
        y = float(self.cara_y(0., -.1))
        h = suave(h, capsula(p, (0, y + .1, .22), (0, y - .1 * n, -.1), .06, .085 * an), .1)
        h = suave(h, elipse(p, (0, y - .12 * n, -.13), (.105 * an, .11, .095)), .06)
        h = suave(h, elipse(a, (.1 * an, y - .02, -.16), (.075 * an, .085, .065)), .05)
        h = resta(h, elipse(a, (.055 * an, y - .06, -.235), (.032, .045, .03)), .03)
        # párpados: una cáscara alrededor del ojo, con su abertura
        g = np.linalg.norm(a - V(*OJO), axis=-1)
        abre = self.abierto(a)
        parp = np.maximum(g - OJO_R - .032, -(abre + 0))
        h = suave(h, np.where(a[..., 1] < OJO[1] + .05, np.maximum(g - OJO_R - .034, -abre), 9), .05)
        h = np.maximum(h, -np.maximum(g - OJO_R - .004, -9))
        h = np.where((abre < 0) & (a[..., 1] < OJO[1]), np.maximum(h, -abre * 1.0), h)
        # orejas
        if d.get('orejas') == 'punta':
            o = capsula(a, (.8, .08, .02), (1.36 + d.get('oreja_l', 0), .3, .42 + d.get('oreja_l', 0) * .5), .15, .012)
            o = np.maximum(o, np.abs(a[..., 1] - .1 - (a[..., 0] - .8) * .36) - .05)
            o = resta(o, capsula(a, (.88, -.02, .06), (1.2, .12, .31), .085, .01), .04)
            h = suave(h, o, .07)
        else:
            o = elipse(a, (.9, .1, .04), (.1, .17, .25))
            o = resta(o, elipse(a, (.98, .02, .06), (.07, .1, .16)), .05)
            h = suave(h, o, .06)
        return h


def malla(f, caja, paso, nombre):
    """Convierte la distancia en una malla lisa."""
    ejes = [np.arange(a, b, paso, dtype=np.float32) for a, b in caja]
    P = np.stack(np.meshgrid(*ejes, indexing='ij'), -1)
    D = np.concatenate([f(P[i:i + 24]) for i in range(0, len(P), 24)])
    v, c, _, _ = marching_cubes(D, 0, spacing=(paso,) * 3)
    v += [a for a, _ in caja]
    return crea(nombre, v, c[:, ::-1])


def crea(nombre, v, c, liso=True):
    m = bpy.data.meshes.new(nombre)
    m.from_pydata(np.asarray(v).tolist(), [], np.asarray(c).tolist() if isinstance(c, np.ndarray) else c)
    if liso:
        m.shade_smooth()
    o = bpy.data.objects.new(nombre, m)
    bpy.context.collection.objects.link(o)
    return o


def pinta(o, rgb):
    a = o.data.color_attributes.new('pintura', 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.concatenate([rgb, np.ones((len(rgb), 1))], 1).astype(np.float32).ravel())


def vertices(o):
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get('co', v)
    return v.reshape(-1, 3)


def tubo(nombre, puntos, radios, lados=14, aplasta=1.):
    """Tubo de grosor variable por una línea de puntos."""
    p, r = np.asarray(puntos, float), np.broadcast_to(radios, len(puntos))
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    ref = np.array([0, 1., 0]) if abs(t[:, 1]).mean() < .8 else np.array([0, 0, 1.])
    n = np.cross(t, ref)
    n /= np.linalg.norm(n, axis=1)[:, None]
    b = np.cross(t, n)
    w = np.linspace(0, 2 * np.pi, lados, endpoint=False)
    v = (p[:, None] + r[:, None, None] * (np.cos(w)[None, :, None] * n[:, None] + aplasta * np.sin(w)[None, :, None] * b[:, None])).reshape(-1, 3)
    c = [(i * lados + j, i * lados + (j + 1) % lados, (i + 1) * lados + (j + 1) % lados, (i + 1) * lados + j) for i in range(len(p) - 1) for j in range(lados)]
    c += [tuple(range(lados))[::-1], tuple(range((len(p) - 1) * lados, len(p) * lados))]
    return crea(nombre, v, c)


# ==================== materiales ====================
def material(nombre, base='#808080', rugoso=.5, metal=0., sss=0., pintura=False, relieve=0., escala=40., tejido=False, barniz=0., pelusa=0., mancha=0., emite=0.):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    c = (*color(base), 1)
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rugoso
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = barniz
    b.inputs['Coat Roughness'].default_value = .06
    b.inputs['Sheen Weight'].default_value = pelusa
    if emite:
        b.inputs['Emission Color'].default_value = c
        b.inputs['Emission Strength'].default_value = emite
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (1, .35, .18)
        b.inputs['Subsurface Scale'].default_value = .12
    fuente = None
    if pintura:
        a = n.new('ShaderNodeVertexColor')
        a.layer_name = 'pintura'
        fuente = a.outputs['Color']
    coord = n.new('ShaderNodeTexCoord').outputs['Object']
    if mancha:
        t = n.new('ShaderNodeTexNoise')
        t.inputs['Scale'].default_value, t.inputs['Detail'].default_value = 3.5, 9
        l.new(coord, t.inputs['Vector'])
        x = n.new('ShaderNodeMix')
        x.data_type, x.blend_type = 'RGBA', 'OVERLAY'
        x.inputs['Factor'].default_value = mancha
        if fuente:
            l.new(fuente, x.inputs[6])
        else:
            x.inputs[6].default_value = c
        l.new(t.outputs['Fac'], x.inputs[7])
        fuente = x.outputs[2]
    if fuente:
        l.new(fuente, b.inputs['Base Color'])
    if relieve:
        if tejido:  # hilos cruzados
            t1, t2 = n.new('ShaderNodeTexWave'), n.new('ShaderNodeTexWave')
            t1.bands_direction, t2.bands_direction = 'X', 'Z'
            s = n.new('ShaderNodeMath')
            for i, t in enumerate((t1, t2)):
                t.inputs['Scale'].default_value, t.inputs['Distortion'].default_value = escala, .6
                l.new(coord, t.inputs['Vector'])
                l.new(t.outputs['Fac'], s.inputs[i])
            alto = s.outputs[0]
        else:
            t = n.new('ShaderNodeTexNoise')
            t.inputs['Scale'].default_value, t.inputs['Detail'].default_value = escala, 6
            l.new(coord, t.inputs['Vector'])
            alto = t.outputs['Fac']
        u = n.new('ShaderNodeBump')
        u.inputs['Strength'].default_value, u.inputs['Distance'].default_value = relieve, .02
        l.new(alto, u.inputs['Height'])
        l.new(u.outputs['Normal'], b.inputs['Normal'])
    return m


def material_pelo(nombre, base, rugoso=.32):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.remove(n['Principled BSDF'])
    h = n.new('ShaderNodeBsdfHairPrincipled')
    h.parametrization = 'COLOR'
    h.inputs['Color'].default_value = (*color(base), 1)
    h.inputs['Roughness'].default_value = rugoso
    h.inputs['Radial Roughness'].default_value = .4
    h.inputs['Random Color' if 'Random Color' in h.inputs else 'Random'].default_value = .25
    h.inputs['Random Roughness'].default_value = .2
    l.new(h.outputs[0], n['Material Output'].inputs['Surface'])
    return m


def viste(o, m):
    o.data.materials.append(m)
    return o


# ==================== pelo ====================
def hebras(nombre, P, radio, mat):
    """P: (hebras, puntos, 3)."""
    N, K = P.shape[:2]
    c = bpy.data.hair_curves.new(nombre)
    c.add_curves([K] * N)
    c.attributes['position'].data.foreach_set('vector', P.astype(np.float32).ravel())
    r = c.attributes.get('radius') or c.attributes.new('radius', 'FLOAT', 'POINT')
    r.data.foreach_set('value', np.tile(radio * np.linspace(1, .25, K) ** .7, N).astype(np.float32))
    o = bpy.data.objects.new(nombre, c)
    bpy.context.collection.objects.link(o)
    return viste(o, mat)


def en_superficie(f, n, caja, vale, rng):
    """Puntos al azar sobre la superficie que cumplan vale(p)."""
    out = []
    while sum(map(len, out)) < n:
        d = rng.normal(size=(n * 3, 3)).astype(np.float32)
        d /= np.linalg.norm(d, axis=1)[:, None]
        c = V(0, .1, 0)
        t = np.full(len(d), 2.2, np.float32)
        for _ in range(34):
            t -= f(c + d * t[:, None]) * .8
        p = c + d * t[:, None]
        out.append(p[vale(p) & (np.abs(f(p)) < .02)])
    return np.concatenate(out)[:n]


def normal(f, p, e=.02):
    g = np.stack([f(p + V(*(e if i == j else 0 for j in range(3)))) - f(p - V(*(e if i == j else 0 for j in range(3)))) for i in range(3)], -1)
    return g / np.maximum(np.linalg.norm(g, axis=-1), 1e-6)[..., None]


def peina(f, raices, largo, dir0, rng, puntos=26, peso=.22, sep=.05, mechon=.5, rizo=0., rizos=9., abre=0., cara=0.):
    """Deja caer cada hebra desde su raíz, apoyada en la cabeza y en el cuerpo, y la junta con las de su mechón."""
    N = len(raices)
    largo = np.broadcast_to(largo, N) * rng.uniform(.88, 1.06, N)
    paso = (largo / (puntos - 1))[:, None]
    d = dir0 / np.linalg.norm(dir0, axis=1)[:, None]
    p, P = raices.copy(), [raices.copy()]
    grosor = sep * rng.uniform(.25, 1.9, N)
    lados = np.where(d[:, 0] < 0, -1., 1.)
    for i in range(1, puntos):
        lado = np.stack([ruido(raices, 5, 1), ruido(raices, 5, 4), 0 * largo], -1) * .25
        d = d + peso * (V(0, 0, -1) + lado * (.4 + abre * i / puntos))
        d /= np.linalg.norm(d, axis=1)[:, None]
        p = p + d * paso
        s = f(p)
        dentro = np.minimum(i / 5, 1) * grosor
        falta = np.maximum(dentro - s, 0)[:, None]
        nn = normal(f, p)
        p = p + nn * falta
        d = np.where(falta > 0, d - nn * np.minimum((d * nn).sum(1), 0)[:, None], d)
        if cara:  # la melena se aparta de la cara, a cada lado de la raya
            xm = cara * np.clip((-p[:, 1] - .22) / .35, 0, 1) * np.clip((.66 - p[:, 2]) / .34, 0, 1)
            p[:, 0] = lados * np.maximum(lados * p[:, 0], np.minimum(xm, lados * p[:, 0] + .2))
        P.append(p.copy())
    P = np.stack(P, 1)
    por = np.concatenate([raices, lados[:, None] * 5], 1)  # cada mechón, de un solo lado de la raya
    guias = rng.choice(N, max(N // 90, 1), replace=False)
    cerca = np.concatenate([((por[i:i + 2000, None] - por[guias][None]) ** 2).sum(-1).argmin(1) for i in range(0, N, 2000)])
    t = np.linspace(0, 1, puntos)[None, :, None]
    P = P + (P[guias][cerca] - P) * mechon * t ** .8
    if rizo:
        fase = rng.uniform(0, 6.28, len(guias))[cerca][:, None] + rng.normal(0, .35, N)[:, None]
        w = rizos * t[..., 0] * largo[:, None] + fase
        P = P + rizo * np.minimum(t * 4, 1) * np.stack([np.cos(w), np.sin(w), .5 * np.sin(w + 1)], -1)
    return P + rng.normal(0, .004, P.shape) * t


# ==================== el personaje ====================
def torno(nombre, perfil, onda=None, lados=128):
    """Pieza de revolución: perfil = [(radio, z)]. onda(ángulo, radio) sube o baja el borde."""
    p = np.array(perfil)
    fino = np.linspace(0, len(p) - 1, 90)
    p = np.stack([np.interp(fino, range(len(p)), p[:, i]) for i in (0, 1)], 1)
    for _ in range(3):
        p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    w = np.linspace(0, 2 * np.pi, lados, endpoint=False)
    v = np.stack([p[:, :1] * np.cos(w), p[:, :1] * np.sin(w), np.repeat(p[:, 1:], lados, 1)], -1)
    if onda:
        v[..., 2] += onda(w[None], p[:, :1])
    c = [(i * lados + j, i * lados + (j + 1) % lados, (i + 1) * lados + (j + 1) % lados, (i + 1) * lados + j) for i in range(len(p) - 1) for j in range(lados)]
    return crea(nombre, v.reshape(-1, 3), c)


def personaje(d, rng):
    piel, cab = color(d['piel']), Cabeza(d)
    giro = d.get('giro', .2)
    R = np.array([[math.cos(giro), -math.sin(giro), 0], [math.sin(giro), math.cos(giro), 0], [0, 0, 1]], np.float32)
    partes = []  # lo que gira con la cabeza

    # --- piel
    o = malla(cab, ((-1.75, 1.75), (-1.35, 1.25), (-1.9, 1.35)), d['paso'], 'piel')
    v = vertices(o)
    a = np.abs(v[:, 0])
    rub = color(d.get('rubor', '#c8553d'))
    mancha = lambda c, r: np.exp(-(((np.stack([a, v[:, 1], v[:, 2]], 1) - V(*c)) / r) ** 2).sum(1))
    k = .5 * mancha((.47, -.75, -.2), .22) + .42 * mancha((0, -1.12, -.13), .13) + .45 * mancha((.95, .1, .05), .22) + .15 * mancha((0, -.85, -.72), .16)
    k = np.clip(k * d.get('color_rubor', 1), 0, 1)[:, None]
    rgb = piel * (1 - k * .75) + rub * k * .75
    som = (np.exp(-((np.linalg.norm(np.stack([a, v[:, 1], v[:, 2]], 1) - V(*OJO), axis=1) - OJO_R) / .06) ** 2) * (v[:, 1] < -.7))[:, None] * d.get('sombra_ojos', .3)
    rgb = rgb * (1 - som) + color(d.get('color_sombra', '#5b2a22')) * som
    if d.get('pecas'):
        for c in rng.normal(size=(70, 2)) * V(.36, .09) + V(0, -.12):
            y = float(cab.cara_y(c[0], c[1]))
            q = np.exp(-(((v - V(c[0], y, c[1])) / rng.uniform(.011, .02)) ** 2).sum(1))[:, None] * .45
            rgb = rgb * (1 - q) + color('#7a3b22') * q
    pinta(o, rgb)
    viste(o, material('piel', rugoso=.46, sss=.6, pintura=True, relieve=.12, escala=55, mancha=.12, barniz=.04))
    partes.append(o)

    # --- ojos
    mat_ojo = material('ojo', rugoso=.12, pintura=True, barniz=1)
    for s in (-1, 1):
        n1, n2 = 160, 160
        th, ph = np.linspace(0, np.pi, n1), np.linspace(0, 2 * np.pi, n2, endpoint=False)
        q = np.stack([np.sin(th)[:, None] * np.cos(ph), -np.repeat(np.cos(th)[:, None], n2, 1), np.sin(th)[:, None] * np.sin(ph)], -1).reshape(-1, 3)
        ang = np.repeat(th, n2)
        radio, pup = d.get('iris_r', .6), d.get('pupila', .27)
        iris, claro = color(d['iris']), color(d.get('iris2', d['iris']))
        ray = (.5 + .5 * np.sin(np.tile(ph, n1) * 34 + 3 * np.sin(np.tile(ph, n1) * 9)))[:, None]
        t = np.clip((ang - pup) / (radio - pup), 0, 1)[:, None]
        c = (iris * (1 - t) + claro * t) * (.65 + .5 * ray) * (1 - .75 * np.clip((t - .72) / .28, 0, 1))
        mez = lambda x, e, w: np.clip((x - e) / w + .5, 0, 1)[:, None]
        blanco = color(d.get('blanco', '#efe6dc'))
        rend = d.get('pupila_rasgada')
        pp = mez(np.hypot(q[:, 0] * (2.6 if rend else 1), q[:, 2]) + (q[:, 1] > 0) * 9, math.sin(pup), .03)
        c = c * pp + .003 * (1 - pp)
        f = mez(ang, radio, .05)
        c = c * (1 - f) + blanco * f
        mira = d.get('mira', (0, 0))
        Rz = lambda g: np.array([[math.cos(g), -math.sin(g), 0], [math.sin(g), math.cos(g), 0], [0, 0, 1]])
        Rx = lambda g: np.array([[1, 0, 0], [0, math.cos(g), -math.sin(g)], [0, math.sin(g), math.cos(g)]])
        q = q @ (Rz(mira[0] - giro * .9 + s * -.02) @ Rx(mira[1])).T
        e = crea('ojo', q * OJO_R + V(s * OJO[0], OJO[1], OJO[2]), [(i * n2 + j, i * n2 + (j + 1) % n2, (i + 1) * n2 + (j + 1) % n2, (i + 1) * n2 + j) for i in range(n1 - 1) for j in range(n2)])
        pinta(e, c)
        partes.append(viste(e, mat_ojo))
        # pestañas: el borde del párpado, más gruesas hacia fuera
        w = np.linspace(math.pi * .98, .02, 40)
        x = .205 * np.cos(w)
        z = d.get('ojo', .145) * np.sin(w) + x * d.get('rasgado', .1)
        y = -np.sqrt(np.maximum((OJO_R + .03) ** 2 - x ** 2 - z ** 2, 0))
        g = d.get('pestanas', .015) * (.35 + .9 * np.linspace(0, 1, 40)) * np.minimum(np.linspace(1, 0, 40) * 9, 1)
        partes.append(viste(tubo('pestañas', np.stack([s * (OJO[0] + x), OJO[1] + y, OJO[2] + z], 1), g + .002, 8), material('pestaña', d.get('color_pestana', '#120b09'), .6)))

    # --- boca: dos labios que se tocan
    ancho, son, zb = d.get('boca', .27), d.get('sonrisa', .5), d.get('boca_z', -.47)
    x = np.linspace(-1, 1, 60)
    lado = d.get('ladeada', 0) * x * .03
    z = zb + son * .1 * (np.abs(x) ** 2.2) + lado
    y = cab.cara_y(x * ancho, z)
    fin = (1 - np.abs(x) ** 2.6) ** .75
    arco = 1 - .28 * np.exp(-(x / .13) ** 2) + .12 * np.exp(-((np.abs(x) - .28) / .16) ** 2)
    gl = d.get('labios', 1)
    mlab = material('labios', d.get('color_labios', '#a8483f'), .36, sss=.35, relieve=.12, escala=30, barniz=.12)
    partes += [viste(tubo('labio', np.stack([x * ancho, y + .012, z + .04 * fin * gl], 1), .004 + .044 * fin * arco * gl, 16, 1), mlab), viste(tubo('labio', np.stack([x * ancho * .97, y + .008, z - .044 * fin * gl], 1), .004 + .053 * fin * gl, 16, 1), mlab),
               viste(tubo('comisura', np.stack([x * ancho * 1.06, y - .012 + .02 * np.abs(x) ** 4, z + .004], 1), .010 * np.ones(60) * (1.02 - np.abs(x) ** 8), 8), material('dentro', '#2a0d0b', .8))]
    if d.get('colmillos'):
        for s in (-1, 1):
            t = np.linspace(0, 1, 14)
            xs = s * (.17 + .035 * t)
            zs = zb - .03 + .2 * t
            partes.append(viste(tubo('colmillo', np.stack([xs, cab.cara_y(xs, zs) - .045 - .02 * np.sin(t * 3), zs], 1), .045 * (1 - t) ** .6 + .004), material('hueso', '#e8dcc0', .35, sss=.2)))

    # --- cejas
    mpelo = material_pelo('pelo', d['pelo'], d.get('brillo', .32))
    mceja = material_pelo('cejas', d.get('cejas_color', d['pelo']))
    n = 900
    for s in (-1, 1):
        t = rng.uniform(0, 1, n)
        cx = .1 + .47 * t
        cz = .395 + d.get('ceja_z', 0) + d.get('ceja_arco', .07) * np.sin(t * 2.6) - d.get('enfado', 0) * (1 - t) * .12 + rng.normal(0, 1, n) * .022 * (1.15 - t * .8) * d.get('ceja_gruesa', 1)
        r0 = np.stack([s * cx, cab.cara_y(cx, cz), cz], 1)
        nn = normal(cab.base, r0)
        dd = np.stack([s * np.ones(n), .25 * np.ones(n), .55 - 1. * t], 1) + nn * .35
        dd /= np.linalg.norm(dd, axis=1)[:, None]
        q = np.linspace(0, 1, 6)[None, :, None] * .105
        partes.append(hebras('cejas', r0[:, None] + dd[:, None] * q - nn[:, None] * q ** 2 * 2.2 + nn[:, None] * .004, .0042, mceja))

    # --- ropa
    cuerpo = ropa(d, rng)
    junto = lambda p: np.minimum(cab.base(p), cuerpo(p @ R.T))

    # --- pelo
    peinado = d.get('peinado')
    if peinado:
        limite = lambda p: (p[:, 2] > .62 - .1 * np.abs(p[:, 0]) - d.get('entradas', 0) + (p[:, 1] + .75) * -1.25) & (p[:, 2] > -.42)
        r0 = en_superficie(cab.base, d.get('hebras', 26000), None, limite, rng)
        nn = normal(cab.base, r0)
        raya = d.get('raya', .25)
        lado = np.sign(r0[:, 0] - raya + rng.normal(0, .03, len(r0)))
        if peinado == 'melena':
            dir0 = nn * .6 + np.stack([lado * 1.1, -.05 + 0 * lado, .15 + 0 * lado], 1)
            P = peina(junto, r0, d.get('largo_pelo', 1.7) * np.clip(1.05 - .25 * (.6 - r0[:, 2]) * .6, .6, 1.1), dir0, rng, 30, .16, d.get('volumen', .09), .62, d.get('rizo', .012), d.get('rizos', 5), cara=d.get('despeje', .74))
        elif peinado == 'corto':
            dir0 = nn * .7 + np.stack([lado * .5, -.5 + 0 * lado + 1.1 * (r0[:, 1] > 0), .35 + 0 * lado], 1)
            P = peina(junto, r0, np.where(r0[:, 2] > .55, d.get('largo_pelo', .5), .22), dir0, rng, 14, .1, .06, .6, .01, 8)
        elif peinado == 'afro':
            dir0 = nn + V(0, .1, .25)
            P = peina(cab.base, r0, d.get('largo_pelo', .62), dir0, rng, 34, 0, .02, .2, .055, 38)
        elif peinado == 'atras':
            dir0 = nn * .55 + V(0, 1.3, .35)
            P = peina(junto, r0, d.get('largo_pelo', 2.2), dir0, rng, 32, .1, .06, .55, .012, 5)
        elif peinado == 'cresta':
            si = np.abs(r0[:, 0]) < .2
            r0, nn = r0[si], nn[si]
            P = peina(cab.base, r0, .62, nn + V(0, .5, .5), rng, 18, .05, .02, .6, .01, 6)
        partes.append(hebras('pelo', P, d.get('hebra', .0052), mpelo))
    if d.get('barba'):
        L = d['barba']
        zona = lambda p: (p[:, 1] < .05) & (p[:, 2] < -.3 + .75 * np.maximum(np.abs(p[:, 0]) - .3, 0) * 1.4) & (p[:, 2] > -1.02) & ~((np.abs(p[:, 0]) < ancho * 1.02) & (p[:, 2] > zb - .13) & (p[:, 2] < zb + .11) & (p[:, 1] < -.4)) & (np.abs(p[:, 0]) > -1)
        r0 = en_superficie(cab.base, 17000, None, zona, rng)
        nn = normal(cab.base, r0)
        cerca = np.clip((-r0[:, 2] - .2) / .6, .3, 1)
        P = peina(junto, r0, L * cerca, nn * .8 + np.stack([r0[:, 0] * .5, 0 * cerca, -1 + 0 * cerca], 1), rng, 20, .2, .05, .6, d.get('barba_rizo', .018), 9)
        partes.append(hebras('barba', P, .0052, material_pelo('barba', d.get('barba_color', d['pelo']))))
        bx = rng.uniform(-1, 1, 2600)
        bz = zb + .125 + rng.uniform(-.03, .03, 2600) - .03 * np.abs(bx)
        r0 = np.stack([bx * ancho * .95, cab.cara_y(bx * ancho * .95, bz), bz], 1)
        nn = normal(cab.base, r0)
        P = peina(cab.base, r0, .24, nn * .5 + np.stack([np.sign(bx) * .9, 0 * bx, -.45 + 0 * bx], 1), rng, 12, .12, .05, .6, .004, 8)
        partes.append(hebras('bigote', P, .0052, material_pelo('bigote', d.get('barba_color', d['pelo']))))

    # --- complementos de la cabeza
    if d.get('sombrero'):
        s = d['sombrero']
        fieltro = material('fieltro', s['color'], .95, relieve=.5, escala=60, pelusa=.5, mancha=.3)
        w0 = s.get('ala', 1.62)
        onda = lambda w, r: np.where(r > 1.0, (r - 1.0) * (.16 * np.cos(2 * w) + .05 * np.sin(3 * w + 1)), 0) - .13 * np.exp(-((r) / .3) ** 2) * (np.abs(np.sin(w)) + .4)
        h = [torno('sombrero', [(.0, 1.05), (.3, 1.08), (.62, 1.03), (.82, .85), (.93, .5), (.99, .12), (1.04, .02), (1.2, -.02), (w0 * .9, .0), (w0, .05), (w0 + .01, .075), (w0 * .9, .035), (1.1, .02), (1.0, .0), (.94, .1)], onda)]
        viste(h[0], fieltro)
        h.append(viste(torno('cinta', [(.985, .06), (1.012, .07), (1.0, .2), (.975, .31), (.955, .32)]), material('cinta', s.get('cinta', '#3a2014'), .6, relieve=.3, escala=25)))
        for x in h:
            x.rotation_euler = (s.get('inclina', -.1), s.get('ladea', .07), 0)
            x.location = (0, .08, .66)
            x.scale = (1.02, 1.1, 1)
        partes += h
    if d.get('gafas'):
        oro = material('montura', '#b98a3c', .22, metal=1)
        cr = material('cristal', '#ffffff', .02)
        cr.node_tree.nodes['Principled BSDF'].inputs['Transmission Weight'].default_value = 1
        cr.node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value = 1.04
        w = np.linspace(0, 2 * np.pi, 80)
        for s in (-1, 1):
            c = V(s * .35, -1.06, .08)
            partes.append(viste(tubo('aro', np.stack([c[0] + .265 * np.cos(w), c[1] + .05 * np.abs(np.cos(w)) * (np.cos(w) * s > 0), c[2] + .25 * np.sin(w)], 1), .016), oro))
            partes.append(viste(tubo('patilla', [(s * .61, -1.01, .12), (s * .86, -.6, .13), (s * .95, .1, .12)], .013), oro))
        partes.append(viste(tubo('puente', [(-.09, -1.07, .1), (-.04, -1.12, .14), (.04, -1.12, .14), (.09, -1.07, .1)], .014), oro))
    if d.get('corona'):
        plata, hielo = material('plata', '#c4ccd6', .2, metal=1), material('punta', d['corona'], .08, barniz=1, emite=.35)
        w = np.linspace(0, 2 * np.pi, 120)
        aro = lambda a: np.stack([.93 * np.cos(a), .1 + 1.0 * np.sin(a), .74 + .1 * np.sin(a)], -1)
        partes.append(viste(tubo('corona', aro(w), .05), plata))
        for i in range(17):
            a = i * 2 * np.pi / 17 - math.pi / 2
            alto = (.75 if i % 2 == 0 else .42) * (1.25 - .45 * abs(math.sin((a + math.pi / 2) / 2)))
            p = aro(a)
            fuera = V(math.cos(a), math.sin(a), 0) * .16
            o = viste(tubo('punta', [p, p + V(0, 0, alto * .35) + fuera * .4, p + V(0, 0, alto) + fuera], [.075, .085, .004], 6), hielo)
            o.data.shade_flat()
            partes.append(o)
    if d.get('cuernos'):
        for s in (-1, 1):
            t = np.linspace(0, 1, 70)
            p = np.stack([s * (.42 + .5 * np.sin(t * 1.9)), -.42 + .8 * t ** 1.3, .93 + 1.1 * np.sin(t * 1.75) - .12 * t], 1)
            g = .19 * (1 - t) ** .75 * (1 + .07 * np.sin(t * 75)) + .006
            partes.append(viste(tubo('cuerno', p, g, 28), material('cuerno', d['cuernos'], .38, relieve=.3, escala=18, mancha=.5, barniz=.15)))
    if d.get('diadema'):
        w = np.linspace(-1.35, 1.35, 60)
        p = np.stack([.9 * np.sin(w), .1 - 1.0 * np.cos(w), .56 - .1 * np.cos(w)], 1)
        p[:, 1] = np.minimum(p[:, 1], cab.cara_y(p[:, 0] * .96, p[:, 2]) - .03)
        partes.append(viste(tubo('diadema', p, .024, 12), material('plata', '#cfd3d8', .2, metal=1)))
        partes.append(viste(malla(lambda q: elipse(q, (0, p[30, 1] - .02, p[30, 2]), (.055, .04, .085)), ((-.1, .1), (p[30, 1] - .1, p[30, 1] + .1), (p[30, 2] - .12, p[30, 2] + .12)), .008, 'gema'), material('gema', d['diadema'], .05, barniz=1, emite=.35)))
    if d.get('pendientes'):
        for s in (-1, 1):
            w = np.linspace(0, 2 * np.pi, 50)
            c = V(s * .97, .02, -.33)
            partes.append(viste(tubo('pendiente', np.stack([c[0] + 0 * w, c[1] + .1 * np.cos(w), c[2] + .1 * np.sin(w)], 1), .016), material('oro', '#d8a544', .2, metal=1)))
    if d.get('cicatriz'):
        z = np.linspace(.42, -.32, 24)
        x = .4 + .06 * np.sin(z * 5)
        si = (z > .28) | (z < -.08)
        for q in (z > .28, z < -.08):
            partes.append(viste(tubo('cicatriz', np.stack([x[q], cab.cara_y(x[q], z[q]) + .004, z[q]], 1), .013), material('cicatriz', d['cicatriz'], .4, sss=.3)))

    eje = bpy.data.objects.new('cuello', None)
    bpy.context.collection.objects.link(eje)
    for x in partes:
        x.parent = eje
    eje.rotation_euler = (d.get('cabeceo', 0), d.get('ladeo', 0), giro)


def ropa(d, rng):
    """Torso con la prenda elegida. Devuelve la distancia al cuerpo para que el pelo caiga por encima."""
    anc = d.get('hombros', 1)

    def torso(p, g=0.):
        a = np.concatenate([np.abs(p[..., :1]), p[..., 1:]], -1)
        t = capsula(a, (0, .32, -1.75), (1.28 * anc, .34, -2.2), .44 + g, .43 * anc + g)
        t = suave(t, elipse(p, (0, .2, -2.95), (1.35 * anc + g, .8 + g, 1.35 + g)), .4)
        return suave(t, capsula(a, (1.42 * anc, .34, -2.3), (1.62 * anc, .3, -3.9), .42 * anc + g, .4 * anc + g), .22)

    pliegue = lambda p: .028 * ruido(p * V(1, 1, .55), 3.4, 2) + .012 * ruido(p, 8, 5)
    caja, paso = ((-2.5 * anc, 2.5 * anc), (-1.1, 1.35), (-3.9, -.75)), .03
    r = d['ropa']
    tela = lambda n, c, **k: material(n, c, **{**dict(rugoso=.9, relieve=.35, escala=26, tejido=True, pelusa=.35, mancha=.25), **k})
    cuello = lambda p, rr, z0, z1, g: np.maximum(np.maximum(np.abs(np.hypot(p[..., 0], (p[..., 1] - .24) * .95) - rr - (z1 - p[..., 2]) * .28) - g, p[..., 2] - z1 - .06 * np.sin(np.arctan2(p[..., 1], p[..., 0]) * 1 + 1.57) ** 1), z0 - p[..., 2])

    # camisa
    viste(malla(lambda p: torso(p, .02) + pliegue(p) * .6, caja, paso, 'camisa'), tela('camisa', r['camisa'], escala=34))
    viste(malla(lambda p: np.maximum(cuello(p, .47, -1.55, -1.2, .035), .02 - np.abs(p[..., 0]) * .75 + (p[..., 1] > -.05) * 9 * -1 + (p[..., 2] + 1.5) * .35) if r.get('cuello_abierto', True) else cuello(p, .47, -1.6, -1.12, .04), ((-1, 1), (-.6, 1.1), (-1.7, -1)), .018, 'cuello camisa'), tela('cuello', r['camisa'], escala=34))

    tipo = r['tipo']
    if tipo in ('abrigo', 'tunica'):
        uve = r.get('uve', .5)
        hueco = lambda p: np.where(p[..., 1] < .35, np.abs(p[..., 0]) - np.maximum((p[..., 2] + 2.75) * uve, .0), 9)
        abrigo = lambda p: np.maximum(np.abs(torso(p, .12) + pliegue(p)) - .05, .05 - np.abs(0 * p[..., 0]) - .05 - hueco(p) * .9)
        viste(malla(lambda p: suave(abrigo(p), 9, .01), caja, paso * .85, 'abrigo'), tela('abrigo', r['color'], escala=20))
        # solapas: una banda gruesa que sigue el borde de la abertura
        for s in (-1, 1):
            z = np.linspace(-1.32, -2.72, 50)
            x = np.maximum((z + 2.75) * uve, 0) + .07
            lo, hi = np.full(50, -1.6, np.float32), np.full(50, .4, np.float32)
            for _ in range(20):
                m = (lo + hi) / 2
                fuera = torso(np.stack([s * x, m, z], -1).astype(np.float32), .19) > 0
                lo, hi = np.where(fuera, m, lo), np.where(fuera, hi, m)
            g = .2 * np.sin(np.linspace(.75, 3.05, 50)) ** .8 + .02
            viste(tubo('solapa', np.stack([s * (x + g * .55), hi, z], 1), g, 20, .3), tela('solapa', r.get('solapa', r['color']), escala=20))
        viste(malla(lambda p: np.maximum(cuello(p, .6, -1.75, -1.18, .055), np.where(p[..., 1] < .1, .32 - np.abs(p[..., 0]), -1)), ((-1.2, 1.2), (-.8, 1.3), (-1.85, -1)), .022, 'cuello abrigo'), tela('cuello2', r.get('solapa', r['color']), escala=20))
        for i in range(r.get('botones', 0)):
            z = -2.95 - i * .33
            y = -float(.85)
            viste(malla(lambda q: elipse(q, (0, 0, 0), (.075, .035, .075)), ((-.1, .1), (-.06, .06), (-.1, .1)), .008, 'boton'), material('laton', '#c79a45', .25, metal=1)).location = (.12, y, z)
    if tipo == 'armadura':
        ac = material('acero', r['color'], .3, metal=1, relieve=.18, escala=9, mancha=.35)
        oro = material('ribete', r.get('ribete', '#c79a45'), .28, metal=1)
        viste(malla(lambda p: np.maximum(np.abs(torso(p, .14)) - .035, p[..., 2] + 1.75 + .55 * np.exp(-(p[..., 0] / .55) ** 2) * (p[..., 1] < .4) - .1), caja, .03, 'peto'), ac)
        for s in (-1, 1):
            for i in range(3):
                viste(malla(lambda p: np.maximum(np.abs(elipse(p, (0, 0, 0), (.66 - i * .03, .68, .5))) - .028, -p[..., 2] - .02 + abs(i) * 0), ((-.8, .8), (-.85, .85), (-.1, .7)), .03, 'hombrera'), ac).matrix_world = _mat((s * (1.38 + i * .13) * anc, .3, -2.12 - i * .22), (0, s * (.42 + .22 * i), 0))
                w = np.linspace(0, 2 * np.pi, 90)
                viste(tubo('ribete', np.stack([(.68 - i * .03) * np.cos(w), .7 * np.sin(w), 0 * w - .01], 1), .03), oro).matrix_world = _mat((s * (1.38 + i * .13) * anc, .3, -2.12 - i * .22), (0, s * (.42 + .22 * i), 0))
        for i in range(5):
            w = i * .5 - 1.0
            viste(malla(lambda q: elipse(q, (0, 0, 0), (.045, .04, .045)), ((-.07, .07),) * 3, .008, 'remache'), oro).location = (w * .75, -.72 - .06 * math.cos(w), -2.62)
    if r.get('panuelo') or tipo == 'capa':
        # pañuelo: varias vueltas gruesas alrededor del cuello
        pn = tela('pañuelo', r.get('panuelo', r['color']), escala=22)
        for i, (rr, z, g) in enumerate(((.62, -1.32, .17), (.74, -1.5, .2), (.84, -1.7, .19))):
            w = np.linspace(0, 2 * np.pi, 140)
            q = np.stack([rr * np.cos(w), .22 + rr * .95 * np.sin(w), z + .1 * np.sin(w + 1.2 * i) + .05 * np.sin(3 * w + i)], 1)
            viste(tubo('vuelta', q, g * (1 + .16 * np.sin(w * 7 + i * 2) + .08 * np.sin(w * 13)), 30, .8), pn)
    if tipo == 'capa':
        viste(malla(lambda p: torso(p, .2) + .045 * np.sin(p[..., 0] * 7 + ruido(p, 2) * 2) * np.clip(-1.6 - p[..., 2], 0, 1) + pliegue(p), caja, paso, 'capa'), tela('capa', r['color'], escala=20))
    if tipo == 'pieles':
        viste(malla(lambda p: torso(p, .1) + pliegue(p), caja, paso, 'cuero'), material('cuero', r['color'], .55, relieve=.6, escala=14, mancha=.5))
        f = lambda p: torso(p, .12)
        n = 30000
        r0 = np.stack([rng.uniform(-1.9 * anc, 1.9 * anc, n * 3), rng.uniform(-.9, 1, n * 3), rng.uniform(-2.35, -1.3, n * 3)], 1).astype(np.float32)
        for _ in range(12):
            r0 -= normal(f, r0) * f(r0)[:, None]
        r0 = r0[(r0[:, 2] > -2.45 + .25 * np.abs(r0[:, 0])) & (np.hypot(r0[:, 0], r0[:, 1] - .25) > .5)][:n]
        nn = normal(f, r0)
        P = peina(f, r0, .42, nn * .9 + V(0, 0, -.5) + r0 * V(.4, 0, 0), rng, 14, .16, .07, .7, .012, 9)
        hebras('pieles', P, .0065, material_pelo('pieles', r.get('pieles', '#5b4632'), .45))
    if r.get('correa'):
        t = np.linspace(0, 1, 70)
        x, z = 1.0 * anc - 2.1 * anc * t, -1.55 - 2.2 * t
        lo, hi = np.full(70, -2, np.float32), np.full(70, .4, np.float32)
        for _ in range(20):
            m = (lo + hi) / 2
            fuera = torso(np.stack([x, m, z], -1).astype(np.float32), .27) > 0
            lo, hi = np.where(fuera, m, lo), np.where(fuera, hi, m)
        viste(tubo('correa', np.stack([x, hi, z], 1), .1, 16, .28), material('cuero2', r['correa'], .5, relieve=.4, escala=16, mancha=.4))
        i = 34
        w = np.linspace(0, 2 * np.pi, 5) + .78
        viste(tubo('hebilla', np.stack([x[i] + .17 * np.cos(w), hi[i] - .05 + 0 * w, z[i] + .17 * np.sin(w)], 1), .022, 10), material('laton2', '#c79a45', .25, metal=1))
    if r.get('colgante'):
        w = np.linspace(-1, 1, 70)
        x, z = .5 * w, -2.35 + .95 * np.abs(w) ** 1.7
        lo, hi = np.full(70, -2, np.float32), np.full(70, .4, np.float32)
        for _ in range(20):
            m = (lo + hi) / 2
            fuera = torso(np.stack([x, m, z], -1).astype(np.float32), .22) > 0
            lo, hi = np.where(fuera, m, lo), np.where(fuera, hi, m)
        viste(tubo('cadena', np.stack([x, hi, z], 1), .014 + .006 * np.sin(np.arange(70) * 2.2), 8), material('cadena', '#d8a544', .25, metal=1))
        viste(malla(lambda q: elipse(q, (0, 0, 0), (.1, .07, .14)), ((-.13, .13), (-.1, .1), (-.17, .17)), .01, 'amuleto'), material('amuleto', r['colgante'], .05, barniz=1, emite=.6)).location = (0, float(hi[35]) - .05, -2.46)
    return lambda p: torso(p, .22 if tipo in ('abrigo', 'tunica', 'capa', 'pieles') else .16)


def _mat(loc, rot):
    from mathutils import Euler, Matrix
    return Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4()


# ==================== fondos ====================
def plano_imagen(im, y, ancho, alto, z=-.6, emite=0.):
    i = bpy.data.images.new('fondo', *im.size, float_buffer=False)
    px = np.asarray(im.convert('RGBA'), np.float32)[::-1] / 255
    i.pixels.foreach_set(px.ravel())
    i.pack()
    o = crea('fondo', [(-ancho / 2, y, z - alto / 2), (ancho / 2, y, z - alto / 2), (ancho / 2, y, z + alto / 2), (-ancho / 2, y, z + alto / 2)], [(0, 1, 2, 3)], False)
    uv = o.data.uv_layers.new(name='uv')
    uv.data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
    m = material('fondo', rugoso=.95, emite=emite)
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = i
    b = m.node_tree.nodes['Principled BSDF']
    m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if emite:
        m.node_tree.links.new(t.outputs['Color'], b.inputs['Emission Color'])
    return viste(o, m)


def caja(x, y, z, a, b, c, m, giro=0.):
    v = [(i * a / 2, j * b / 2, k * c / 2) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    o = crea('caja', v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], False)
    o.location, o.rotation_euler = (x, y, z), (0, giro, 0)
    f = o.modifiers.new('canto', 'BEVEL')
    f.width, f.segments = min(a, b, c) * .12, 3
    return viste(o, m)


def fondo(tipo, rng):
    if tipo == 'mapa':
        im = Image.new('RGB', (1400, 1400), '#d9bf8c')
        g = ImageDraw.Draw(im)
        for k in range(0, 1400, 140):
            g.line([(k, 0), (k, 1400)], '#b99a62', 4)
            g.line([(0, k), (1400, k)], '#b99a62', 4)
        w = np.linspace(0, 2 * np.pi, 200, endpoint=False)
        for cx, cy, rr, s in ((280, 360, 250, 1), (1150, 480, 300, 4), (300, 1080, 230, 7), (1130, 1150, 200, 9)):
            q = rr * (1 + .16 * np.sin(3 * w + s) + .1 * np.sin(5 * w + 2 * s) + .05 * np.sin(11 * w + s))
            g.polygon([(cx + a, cy + b) for a, b in zip(q * np.cos(w), q * np.sin(w))], '#c3a266', '#7a5a34', 7)
        for t in np.linspace(0, 1, 46):
            x, y = 180 + 1050 * t, 330 + 330 * math.sin(t * 5) + 260 * t
            g.ellipse([x - 9, y - 9, x + 9, y + 9], '#7c2f22')
        plano_imagen(im, 3.2, 13, 13, .2)
        return
    if tipo == 'biblioteca':
        madera = material('madera', '#4a2c18', .6, relieve=.3, escala=8, mancha=.5)
        cols = [material(f'lomo{i}', c, .65, relieve=.2, escala=20, mancha=.3) for i, c in enumerate(('#4a1d1a', '#1f2f3c', '#26382a', '#5c4726', '#32283a', '#50331d', '#8c7d5e'))]
        for z in (-3.4, -1.75, -.1, 1.55, 3.2):
            caja(0, 3.4, z, 11, 1.2, .14, madera)
            x = -5.2
            while x < 5.2:
                a, c = rng.uniform(.16, .36), rng.uniform(.95, 1.4)
                caja(x + a / 2, 3.2, z + .07 + c / 2, a * .95, .9, c, cols[rng.integers(len(cols))], rng.choice([0, 0, 0, .07]))
                x += a
        caja(0, 4.1, 0, 12, .1, 10, madera)
        return
    if tipo == 'muralla':
        ms = [material(f'piedra{i}', c, .9, relieve=.8, escala=5, mancha=.7) for i, c in enumerate(('#4d4942', '#58534b', '#403d38'))]
        for i in range(12):
            for j in range(9):
                caja(-6 + j * 1.5 + (i % 2) * .75 + rng.normal(0, .02), 3.6 + rng.normal(0, .05), -4.6 + i * .8, 1.44, .6, .74, ms[rng.integers(3)])
        for x in (-2.7, 2.9):
            o = malla(lambda q: suave(elipse(q, (0, 0, -.14), (.14, .14, .18)), capsula(q, (0, 0, -.1), (.02, 0, .34), .11, .01), .08), ((-.3, .3), (-.3, .3), (-.4, .5)), .03, 'llama')
            viste(o, material('fuego', '#ff7a18', .5, emite=5)).location = (x, 2.7, .9)
            luz((x, 2.3, 1.1), 170, '#ff9040', .3)
        return
    if tipo == 'bosque':
        im = Image.new('RGB', (700, 700), '#2c4a2c')
        g = ImageDraw.Draw(im)
        for y in range(700):
            t = 1 - y / 700
            g.line([(0, y), (700, y)], tuple(int(a + (b - a) * t) for a, b in zip((30, 48, 30), (176, 205, 130))))
        for _ in range(240):
            x, y, q = rng.uniform(0, 700), rng.uniform(0, 520), rng.uniform(10, 44)
            c = [(58, 98, 48), (92, 136, 62), (200, 214, 130), (40, 74, 44)][rng.integers(4)]
            g.ellipse([x - q, y - q * .7, x + q, y + q * .7], c)
        plano_imagen(im.filter(ImageFilter.GaussianBlur(5)), 7, 15, 15, emite=.8)
        corteza = material('corteza', '#4a3a2a', .95, relieve=1, escala=6, mancha=.7)
        for x, y, q in ((-3.1, 3.4, .42), (-1.9, 5, .3), (2.5, 4.2, .4), (3.7, 5.4, .3), (1.3, 6, .22)):
            z = np.linspace(-6, 6, 30)
            viste(tubo('tronco', np.stack([x + .15 * np.sin(z * .6 + x), y + 0 * z, z], 1), q * (1 + .08 * np.sin(z * 3 + x)), 20), corteza)
        return
    if tipo == 'cueva':
        roca = material('roca', '#5a4636', .95, relieve=1, escala=4, mancha=.8)
        viste(malla(lambda p: p[..., 1] * -1 + 3.4 + .5 * ruido(p, 1.1, 3) + .25 * ruido(p, 2.7, 1) + .1 * ruido(p, 6, 2), ((-6, 6), (2, 5), (-6, 5)), .09, 'roca'), roca)
        cr = [material(f'cristal{i}', c, .15, emite=e) for i, (c, e) in enumerate((('#c8641e', .9), ('#d0882a', .7)))]
        for _ in range(16):
            x = rng.choice([-1, 1]) * rng.uniform(1.6, 3.8)
            z = rng.uniform(-3, 2.4)
            t = np.array([0, .7, 1.])
            u = rng.normal(0, .35, 2)
            q = rng.uniform(.4, .95)
            viste(tubo('cristal', np.stack([x + u[0] * t, 2.75 - .5 * t, z + q * t], 1), np.array([.13, .12, .005]) * rng.uniform(.6, 1.3), 6), cr[rng.integers(2)])
        luz((-2.8, 1.9, .3), 110, '#ff9a4a', .4)
        luz((3, 1.9, -.6), 80, '#ffb65a', .4)
        return
    if tipo.startswith('escena '):  # una de las escenas de escenas.py, desenfocada
        im = Image.open(SALIDA / f'Escena {tipo[7:]}.jpg').convert('RGB').filter(ImageFilter.GaussianBlur(7))
        plano_imagen(im, 7, 13, 13, .2, .7)
        return
    if tipo == 'hielo':
        im = Image.new('RGB', (600, 600))
        g = ImageDraw.Draw(im)
        for y in range(600):
            t = y / 600
            g.line([(0, y), (600, y)], tuple(int(a + (b - a) * t) for a, b in zip((22, 40, 84), (96, 140, 176))))
        plano_imagen(im, 7, 15, 15, emite=.8)
        hielo = material('hielo', '#7fb8d8', .12, barniz=.6, relieve=.3, escala=5, emite=.12)
        for i in range(26):
            x, z = rng.choice([-1, 1]) * rng.uniform(1.4, 4.4), rng.choice([-3.6, 3.4])
            q = rng.uniform(1.6, 4)
            viste(tubo('carámbano', [(x, 3 + rng.uniform(0, 2), z), (x + rng.normal(0, .15), 3.5, z + (q if z < 0 else -q))], [rng.uniform(.2, .42), .01], 7), hielo).data.shade_flat()
        return
    if tipo == 'noche':
        im = Image.new('RGB', (900, 900))
        g = ImageDraw.Draw(im)
        for y in range(900):
            t = y / 900
            g.line([(0, y), (900, y)], tuple(int(a + (b - a) * t) for a, b in zip((22, 20, 58), (128, 52, 92))))
        for _ in range(330):
            x, y, q = rng.uniform(0, 900), rng.uniform(0, 760), rng.uniform(.7, 2.6)
            g.ellipse([x - q, y - q, x + q, y + q], (255, 236, 214))
        plano_imagen(im, 7, 15, 15, emite=1)
        oro = material('astro', '#e2b04c', .3, metal=1, emite=.25)
        w = np.linspace(0, 2 * np.pi, 160)
        for rr, z in ((2.35, .02), (2.75, .02)):
            viste(tubo('círculo', np.stack([rr * np.cos(w), 2.6 + 0 * w, .25 + rr * np.sin(w)], 1), .025), oro)
        for i in range(24):
            q = i * math.pi / 12
            viste(tubo('marca', [((2.4) * math.cos(q), 2.6, .25 + 2.4 * math.sin(q)), (2.7 * math.cos(q), 2.6, .25 + 2.7 * math.sin(q))], .018 + .02 * (i % 3 == 0)), oro)


def luz(pos, fuerza, col, tam=2., mira=(0, 0, -.4), abre=3.14):
    from mathutils import Vector
    l = bpy.data.lights.new('luz', 'AREA')
    l.energy, l.color, l.size, l.spread = fuerza, color(col), tam, abre
    o = bpy.data.objects.new('luz', l)
    o.location = pos
    o.rotation_euler = (Vector(mira) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(o)


# ==================== los personajes ====================
PERSONAJES = {
    'nora': dict(nombre='Retrato cartografa', fondo='mapa', piel='#d3956c', iris='#4a2a14', iris2='#8a5426', pelo='#24130c', peinado='melena', largo_pelo=1.75, volumen=.1, raya=.2, sonrisa=.75, ladeada=.5, enfado=-.45, arco=.035, pecas=True, giro=.24, nariz=.95, labios=1., color_labios='#b0544a',
                 sombrero=dict(color='#4f5f38', cinta='#3a2014'), ropa=dict(tipo='abrigo', color='#7d2a20', solapa='#8c3325', camisa='#ece0c6', correa='#4a2c18', uve=.42)),
    'bruno': dict(nombre='Retrato erudito', fondo='biblioteca', piel='#dba883', iris='#2f4f63', iris2='#7fa3b4', pelo='#8d8881', barba_color='#a39d95', cejas_color='#77716a', peinado='corto', entradas=-.12, barba=.62, gafas=True, sonrisa=.35, giro=-.22, nariz=1.45, nariz_ancha=1.2, mandibula=1.08, ojo=.125, ojo_bajo=.1, pestanas=.006, ceja_gruesa=1.6, labios=.8, color_labios='#a65e50', cuello=1.1, hombros=1.05,
                  ropa=dict(tipo='abrigo', color='#33403a', solapa='#2b3631', camisa='#d9d0bb', uve=.34, botones=2, panuelo=None)),
    'amara': dict(nombre='Retrato guerrera', fondo='muralla', piel='#6b3f28', rubor='#7d2f22', iris='#3a1d0c', iris2='#7a4a1e', blanco='#eadfd2', pelo='#120c0a', peinado='afro', largo_pelo=.6, hebras=30000, sonrisa=.2, ladeada=-.6, giro=.3, nariz=.9, nariz_ancha=1.35, labios=1.35, color_labios='#6e3229', pendientes=True, cicatriz='#8d5a40', enfado=.25, cuello=1.02, hombros=1.05,
                  ropa=dict(tipo='armadura', color='#8c9096', camisa='#5a2320', panuelo='#8c2b22')),
    'silvan': dict(nombre='Retrato guardabosques', fondo='bosque', piel='#e2bd9c', iris='#2c5a2a', iris2='#9ac25a', pelo='#a5824a', cejas_color='#7d6234', peinado='atras', largo_pelo=2.5, volumen=.06, orejas='punta', oreja_l=.22, rasgado=.28, ojo=.13, sonrisa=.3, giro=-.28, nariz=1.15, nariz_ancha=.85, mandibula=.92, largo=1.06, labios=.85, color_labios='#b56c5c', diadema='#3aa864', hombros=.97,
                   ropa=dict(tipo='capa', color='#2f4a2c', panuelo='#3b5a34', camisa='#6a5636')),
    'grum': dict(nombre='Retrato orco', fondo='cueva', piel='#56654e', rubor='#6e4a3a', color_sombra='#232b1e', iris='#a85a12', iris2='#f0b040', blanco='#e6dcb8', pelo='#17110e', peinado='cresta', colmillos=True, orejas='punta', sonrisa=.15, giro=.26, nariz=.7, nariz_ancha=1.75, mandibula=1.35, largo=1.06, arco=.13, enfado=.55, ceja_gruesa=1.5, ojo=.115, ojo_bajo=.1, pestanas=.007, labios=1.05, boca=.34, color_labios='#4c4a3a', cuello=1.45, hombros=1.17, cicatriz='#8d9a7c', oreja_l=.1,
                 ropa=dict(tipo='pieles', color='#4a2f1e', pieles='#6a5038', camisa='#3a2a1c', correa='#2e1c12')),
    'brasa': dict(nombre='Retrato hechicera', fondo='noche', piel='#94484a', rubor='#6a1f34', color_sombra='#3a0f1c', sombra_ojos=.55, iris='#d88a18', iris2='#ffdc6a', blanco='#f1e4d0', pupila_rasgada=True, pelo='#1a1024', peinado='melena', largo_pelo=2.7, volumen=.11, rizo=.035, rizos=5, raya=-.05, cuernos='#3a2a26', orejas='punta', rasgado=.24, sonrisa=.55, ladeada=.7, giro=-.24, nariz=.9, nariz_ancha=.9, mandibula=.9, labios=1.15, color_labios='#5e1626', pestanas=.021, enfado=.12,
                  ropa=dict(tipo='tunica', color='#33254f', solapa='#c79a45', camisa='#1f1a30', uve=.36, colgante='#54c6e0')),
}


def escena(k, rapido, salida, semilla=7):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = {**PERSONAJES[k], 'paso': .026 if rapido else .014}
    rng = np.random.default_rng(semilla)
    personaje(d, rng)
    fondo(d['fondo'], rng)
    luz((-4.2, -5, 3.6), 620, '#fff0dc', 2.6)      # principal
    luz((5, -4, .6), 150, '#c9dcff', 4)            # relleno
    luz((3.4, 2.1, 3.2), 380, '#ffe2b8', 1.4, abre=1.3)      # contorno
    luz((-3.4, 2, 2.4), 170, '#cfe0ff', 1.4, abre=1.3)
    s = bpy.context.scene
    s.world = bpy.data.worlds.new('mundo')
    s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .55, .65, 1)
    s.world.node_tree.nodes['Background'].inputs[1].default_value = .22
    c = bpy.data.cameras.new('cámara')
    c.lens, c.sensor_width = 85, 36
    c.dof.use_dof, c.dof.focus_distance, c.dof.aperture_fstop = True, 13.6, .2
    o = bpy.data.objects.new('cámara', c)
    o.location, o.rotation_euler = (0, -14.6, .02), (math.pi / 2, 0, 0)
    c.shift_y = .02
    bpy.context.collection.objects.link(o)
    s.camera = o
    fotografia(d['nombre'], rapido, salida)


def fotografia(nombre, rapido, salida):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 32 if rapido else 90
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 8
    s.render.resolution_x = s.render.resolution_y = 520 if rapido else 1000
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    s.view_settings.exposure = .0
    tmp = Path(salida) / f'{nombre}.png'
    s.render.image_settings.file_format = 'PNG'
    s.render.filepath = str(tmp)
    bpy.ops.render.render(write_still=True)
    if not rapido:
        Image.open(tmp).convert('RGB').save(tmp.with_suffix('.jpg'), quality=88)
        tmp.unlink()


if __name__ == '__main__':
    a = argparse.ArgumentParser()
    a.add_argument('quien', nargs='*', default=list(PERSONAJES))
    a.add_argument('--rapido', action='store_true')
    a.add_argument('--salida', default=str(SALIDA))
    a = a.parse_args()
    for k in a.quien or PERSONAJES:
        escena(k, a.rapido, a.salida)
