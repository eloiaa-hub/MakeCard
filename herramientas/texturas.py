#!/usr/bin/env python3
"""
Hace las texturas de los temas (texturas/*.jpg): madera, pergamino, cuero, metal y piedra.
Son dibujos propios, calculados con ruido; no salen de ninguna foto. Se repiten sin que se note la junta.
El color lo pone después el tema (app/temas.js): aquí solo hay claros y oscuros, con el gris medio (128) como «sin cambio».

  python herramientas/texturas.py       (necesita numpy y pillow)

Licencia: MIT, como el resto del programa.
"""
from pathlib import Path

import numpy as np
from PIL import Image

SALIDA = Path(__file__).resolve().parent.parent / 'texturas'
N = 768
FY, FX = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')
Y, X = np.mgrid[0:N, 0:N].astype(float)


def norma(a):
    a = a - a.mean()
    return a / (a.std() + 1e-9)


def ruido(semilla, caida=2.0, ax=1.0, ay=1.0, desde=1, hasta=N):
    """Ruido que se repite cada N píxeles. caida = suavidad; ax y ay estiran las manchas; desde y hasta = ondas por mosaico."""
    blanco = np.fft.fft2(np.random.default_rng(semilla).standard_normal((N, N)))
    f = np.hypot(FX * ax, FY * ay)
    filtro = np.where((f >= desde) & (f <= hasta), 1 / np.maximum(f, 1) ** (caida / 2 + .5), 0)
    return norma(np.fft.ifft2(blanco * filtro).real)


def mueve(a, dx, dy):
    """Deforma a con desplazamientos en píxeles, dando la vuelta por los bordes."""
    x, y = X + dx, Y + dy
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - x0, y - y0
    p = lambda i, j: a[(y0 + j) % N, (x0 + i) % N]
    return (p(0, 0) * (1 - u) + p(1, 0) * u) * (1 - v) + (p(0, 1) * (1 - u) + p(1, 1) * u) * v


def celdas(semilla, n):
    """Distancias al primer y al segundo punto más cercanos: los poros del cuero y las grietas de la piedra."""
    g = np.random.default_rng(semilla)
    t = N / n
    px, py = (np.arange(n)[None, :] + .5 + g.uniform(-.42, .42, (n, n))) * t, (np.arange(n)[:, None] + .5 + g.uniform(-.42, .42, (n, n))) * t
    ci, cj = (X // t).astype(int), (Y // t).astype(int)
    d1, d2 = np.full((N, N), 1e9), np.full((N, N), 1e9)
    for j in range(-1, 2):
        for i in range(-1, 2):
            a, b = (ci + i) % n, (cj + j) % n
            dx, dy = np.abs(X - px[b, a]), np.abs(Y - py[b, a])
            d = np.hypot(np.minimum(dx, N - dx), np.minimum(dy, N - dy))
            d2 = np.where(d < d1, d1, np.minimum(d2, d))
            d1 = np.minimum(d1, d)
    return d1 / t, d2 / t


def madera():
    ondas = ruido(1, 3.2, 1, 3, 1, 24) * 40 + ruido(2, 2.6, 1, 4, 2, 60) * 9
    veta = np.sin((X + ondas) * 2 * np.pi * 18 / N) * .5 + np.sin((X + ondas * 1.6) * 2 * np.pi * 41 / N) * .28
    fibra = mueve(ruido(3, .5, 1, 26, 6), ondas, 0)
    poros = np.minimum(ruido(4, .1, 1, 13, 30) + 1.35, 0) * 1.4
    tabla = ruido(5, 3, 1, 9, 1, 10) * .45
    return norma(veta * .55 + fibra * .42 + poros + tabla), 25


def pergamino():
    manchas = ruido(11, 2.6, desde=1, hasta=40)
    fibras = mueve(ruido(12, .5, 1, 6, 20), ruido(13, 3) * 14, ruido(14, 3) * 14) + mueve(ruido(15, .5, 6, 1, 20), ruido(16, 3) * 14, ruido(17, 3) * 14)
    motas = np.minimum(ruido(18, .9, desde=30) + 2.3, 0) * 2.2
    return norma(manchas * .85 + fibras * .3 + ruido(19, .2, desde=60) * .28 + motas), 13


def cuero():
    a, b = celdas(21, 46)
    c, d = celdas(22, 100)
    s1, s2 = ruido(23, 2.6) * 5, ruido(24, 2.6) * 5
    grano = mueve(np.minimum(b - a, .42) * 2.2, s1, s2) + mueve(np.minimum(d - c, .4), s1, s2) * .8
    return norma(norma(grano) + ruido(25, 2.8, hasta=30) * .75 + ruido(26, .6, desde=40) * .25), 24


def metal():
    pulido = ruido(31, 2.8, hasta=30) * .7
    rayas = sum(ruido(32 + i, .3, ax, ay, 20) for i, (ax, ay) in enumerate(((1, 14), (12, 1.4), (1.5, 9)))) * .33
    golpes = np.minimum(ruido(36, 1.3, desde=14, hasta=160) + 1.6, 0) * 1.5
    return norma(pulido + rayas + golpes + ruido(37, .5, desde=60) * .22), 24


def piedra():
    s1, s2 = ruido(41, 2.4) * 16, ruido(42, 2.4) * 16
    a, b = celdas(43, 5)
    grieta = mueve(-np.exp(-((b - a) / .018) ** 2), s1, s2) * 2.6
    return norma(ruido(44, 1.7) * .9 + ruido(45, .4, desde=40) * .4 + grieta + np.minimum(ruido(46, .8, desde=20) + 1.9, 0) * 1.4), 25


def main():
    SALIDA.mkdir(exist_ok=True)
    for f in (madera, pergamino, cuero, metal, piedra):
        a, fuerza = f()
        p = SALIDA / f'{f.__name__}.jpg'
        Image.fromarray(np.clip(128 + a * fuerza, 0, 255).astype('uint8'), 'L').save(p, quality=84)
        print(p.name, p.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
