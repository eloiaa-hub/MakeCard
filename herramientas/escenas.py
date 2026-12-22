#!/usr/bin/env python3
"""
Pinta las escenas realistas del escenario de ejemplo (piezas/Ejemplo/Escena *.jpg): nubes, mar, piedra y luz calculados con ruido.
Son imágenes propias; no salen de ninguna foto ni de un generador de imágenes.

  python herramientas/escenas.py       (necesita numpy y pillow; después, python herramientas/recursos.py)

Licencia: MIT, como el resto del programa.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

DESTINO = Path(__file__).resolve().parent.parent / 'piezas' / 'Ejemplo'
N, G = 1000, 1024
Y, X = np.mgrid[0:N, 0:N].astype(float)
FY, FX = np.meshgrid(np.fft.fftfreq(G) * G, np.fft.fftfreq(G) * G, indexing='ij')


def ruido(semilla, caida=2.0, ax=1.0, ay=1.0, desde=1, hasta=G):
    b = np.fft.fft2(np.random.default_rng(semilla).standard_normal((G, G)))
    f = np.hypot(FX * ax, FY * ay)
    a = np.fft.ifft2(b * np.where((f >= desde) & (f <= hasta), 1 / np.maximum(f, 1) ** (caida / 2 + .5), 0)).real
    return (a / a.std())[:N, :N]


def paso(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def col(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2


def degradado(t, *paradas):
    """Color según t (0..1). Se trabaja en luz lineal y se pasa a sRGB al guardar."""
    ps = [p for p, _ in paradas]
    cs = np.array([col(c) for _, c in paradas])
    return np.stack([np.interp(t, ps, cs[:, i]) for i in range(3)], -1)


def mezcla(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def forma(*poligonos, suave=.8):
    """Máscara 0..1 de uno o varios polígonos, con el borde suave."""
    im = Image.new('L', (N * 2, N * 2))
    d = ImageDraw.Draw(im)
    for p in poligonos:
        d.polygon([(x * 2, y * 2) for x, y in p], fill=255)
    return np.asarray(im.resize((N, N), Image.LANCZOS).filter(ImageFilter.GaussianBlur(suave)), float) / 255


def desenfoca(a, r):
    """Desenfoque gaussiano; el borde de la imagen se alarga para que no dé la vuelta."""
    m = 140
    b = np.pad(a, m, 'edge')
    f = np.fft.fftfreq(b.shape[0])
    g = np.exp(-2 * (np.pi * r * .6 * f) ** 2)
    return np.fft.ifft2(np.fft.fft2(b) * g[:, None] * g[None, :]).real[m:-m, m:-m]


def curva(puntos, vueltas=3):
    """Redondea un polígono (Chaikin)."""
    p = np.array(puntos, float)
    for _ in range(vueltas):
        q = np.roll(p, -1, 0)
        p = np.stack([p * .75 + q * .25, p * .25 + q * .75], 1).reshape(-1, 2)
    return [tuple(v) for v in p]


def luz(alto, lx, ly, lz):
    gy, gx = np.gradient(alto)
    n = 1 / np.sqrt(1 + gx * gx + gy * gy)
    return np.clip((-gx * lx - gy * ly + lz) * n / np.sqrt(lx * lx + ly * ly + lz * lz), 0, 1)


def guarda(nombre, c, grano=.012, vineta=.45):
    r = np.hypot(X / N - .5, Y / N - .5) * 1.41
    c = c * (1 - vineta * r[..., None] ** 2.5)
    c = c * (1 + .18 * c) / (1 + c * .55)  # las luces fuertes no se queman de golpe
    c = np.clip(c, 0, 1) ** (1 / 2.2) + np.random.default_rng(1).normal(0, grano, (N, N, 1))
    p = DESTINO / f'{nombre}.jpg'
    Image.fromarray((np.clip(c, 0, 1) * 255).astype('uint8')).save(p, quality=86)
    print(p.name, p.stat().st_size // 1024, 'KB')


def mar(horizonte, fx, semilla, ancho, aspereza=1.0):
    """Olas en perspectiva. Devuelve la profundidad (0 = horizonte), el brillo del reflejo del astro que está en x = fx y la forma de las olas."""
    t = np.clip((Y - horizonte) / (N - horizonte), 0, 1)
    d = 1 / (t + .018)  # distancia
    wx, wz = (X - N / 2) / N * d * 9, d * 11
    g = np.random.default_rng(semilla)
    sx = np.zeros((N, N)); sz = np.zeros((N, N)); alt = np.zeros((N, N))
    for i in range(46):
        k = 1.1 * 1.13 ** i
        a = g.normal(0, .75)
        fase = wx * k * np.sin(a) + wz * k * np.cos(a) + g.uniform(0, 6.28)
        fase += .8 * np.sin(wx * k * .21 + i)
        amp = 1 / k ** 1.05 * np.exp(-(k * d * d * .0045) ** 2)  # lejos, las olas pequeñas se funden
        sx += amp * k * np.sin(a) * np.cos(fase); sz += amp * k * np.cos(a) * np.cos(fase); alt += amp * np.sin(fase)
    sx *= .16 * aspereza; sz *= .16 * aspereza
    lado = (X - fx) / N
    brillo = np.exp(-((lado * (1.1 + .4 * (1 - t)) - sx * .5) / ancho) ** 2) * np.clip(.42 + sz * 1.6, 0, 1.6) ** 2.2
    return t, brillo, sz


def montes(semilla):
    """Perfil de una sierra, de lado a lado."""
    g = np.random.default_rng(semilla)
    a = sum(g.normal() / k ** 1.25 * np.sin(np.arange(N) / N * 2 * np.pi * k * .8 + g.uniform(0, 6.28)) for k in range(1, 130))
    return (a - a.mean()) / a.std()


def cielo_nubes(semilla, estira=3.0, cubre=0.0):
    n = ruido(semilla, 2.6, estira, 1) + ruido(semilla + 1, 1.8, estira * .8, 1, 8) * .3
    persp = np.clip(1.25 - Y / N, .2, 1.2)
    return paso(-.2 + cubre, 1.7 + cubre, n * persp + .15), n


def noche():
    H = 610
    lunax, lunay = 250, 205
    d = np.hypot(X - lunax, Y - lunay)
    c = degradado(Y / H, (0, '#0a1330'), (.55, '#1c3160'), (1, '#54699a'))
    est = np.random.default_rng(5).random((N, N)); est = desenfoca((est > .9997) * 1.0, 1.2) * 7
    nub, n = cielo_nubes(11, 3.2, .1)
    sombra = np.roll(n, (6, 10), (0, 1))
    borde = np.clip((n - sombra) * .9 + .25, 0, 1.2)
    halo = np.exp(-d / 210)
    c += (est * (1 - nub))[..., None] * .8
    luna = paso(62, 58, d)
    cr = 1 + .13 * ruido(20, 2.2, desde=8)
    c = mezcla(c, col('#f6ead0') * .95 * cr[..., None], luna)
    c += halo[..., None] * col('#a9bcf0') * .42 + np.exp(-d / 60)[..., None] * col('#ffe9c0') * .35
    c = mezcla(c, col('#26355f') * (.55 + borde * (.5 + 5.5 * halo))[..., None] + col('#fff0d0') * (borde * halo ** 2 * 1.1)[..., None], nub * .86)
    t, br, sz = mar(H, lunax, 3, .085)
    m = degradado(t, (0, '#4d6293'), (.12, '#1d2f58'), (1, '#070f22')) * (1 + np.clip(sz, -.6, 1.4) * .9)[..., None] + (br * (.35 + .65 * t))[..., None] * col('#ffeec8') * 1.7
    c = np.where((Y > H)[..., None], m, c)
    c += (np.exp(-((Y - H) / 34) ** 2) * .22)[..., None] * col('#8fa4d6')  # bruma del horizonte
    # barco lejano
    b = forma([(286, 646), (362, 646), (348, 664), (300, 664)], [(322, 560), (324, 560), (324, 646), (322, 646)], [(328, 566), (356, 638), (328, 638)], [(318, 574), (298, 638), (318, 638)])
    c = mezcla(c, np.broadcast_to(col('#0b1228'), c.shape) * 1.2, b * .95)
    # isla de roca
    g = np.random.default_rng(8)
    xs = np.linspace(500, N + 20, 60)
    cima = 640 - 58 * paso(540, 760, xs) + 26 * paso(840, 1000, xs) + g.normal(0, 6, 60) + 210 * paso(600, 500, xs)
    roca = forma([(xs[0], N + 5), *zip(xs, cima), (N + 20, N + 5)], suave=.7)
    alto = ruido(31, 2.5) * 42 - np.abs(ruido(32, 2.4, 1, .6, 3)) * 26 + ruido(33, 1.7, desde=20) * 1.6
    l = luz(alto, -.8, -.5, .35)
    c = mezcla(c, col('#101a34') * (.5 + .4 * l)[..., None] + col('#a9bbe6') * (l ** 3 * .42 * paso(980, 620, Y))[..., None], roca)
    esp = np.clip(ruido(34, 1.3, 1, 2.2, 6) * .5 + .3, 0, 1) * np.exp(-((X - (512 + (N - Y) * .16)) / 26) ** 2) * paso(740, 860, Y)
    c += esp[..., None] * col('#b9c8ee') * .5
    # faro
    fx, fy = 772, 592
    w = lambda y: 27 + (y - 300) / (fy - 300) * 15
    cuerpo = forma([(fx - w(300), 300), (fx + w(300), 300), (fx + w(fy), fy + 14), (fx - w(fy), fy + 14)])
    u = np.clip((X - fx) / np.maximum(w(Y), 1), -1, 1)
    cil = np.clip(.09 + .95 * np.clip(-u * .85 + .28 * np.sqrt(1 - u * u), 0, 1), 0, 1) * (1 + .07 * ruido(40, 1.1, 1, .4, 8))
    franja = paso(.46, .5, (Y - 300) / 98 % 1) * paso(1, .96, (Y - 300) / 98 % 1)
    c = mezcla(c, mezcla(np.broadcast_to(col('#dcd9d2'), c.shape), np.broadcast_to(col('#a5281f'), c.shape), franja) * cil[..., None] * .8, cuerpo)
    c = mezcla(c, np.broadcast_to(col('#0e1428'), c.shape), forma([(fx - 40, 292), (fx + 40, 292), (fx + 36, 306), (fx - 36, 306)], [(fx - 27, 238), (fx, 206), (fx + 27, 238)], [(fx - 2, 190), (fx + 2, 190), (fx + 2, 210), (fx - 2, 210)]))
    c = mezcla(c, np.broadcast_to(col('#ffdf9a') * 2.4, c.shape), forma([(fx - 20, 239), (fx + 20, 239), (fx + 20, 291), (fx - 20, 291)]))
    c = mezcla(c, np.broadcast_to(col('#0e1428'), c.shape), forma(*[[(fx + q - 1.4, 238), (fx + q + 1.4, 238), (fx + q + 1.4, 292), (fx + q - 1.4, 292)] for q in (-20, -7, 7, 20)]))
    for lado in (-1, 1):  # haces de luz
        q = (X - fx) * lado
        ab = np.exp(-((Y - 264 + q * .10) / (9 + np.maximum(q, 0) * .10)) ** 2) * (q > 14) * np.exp(-np.maximum(q, 0) / 420)
        c += (ab * (.8 + .22 * ruido(50, 2.2, 1, 2)))[..., None] * col('#ffe2a4') * .55
    dl = np.hypot(X - fx, Y - 265)
    c += (np.exp(-dl / 26) * .9 + np.exp(-dl / 110) * .16)[..., None] * col('#ffd88c')
    guarda('Escena noche', np.maximum(c, 0) * 1.25)


def costa():
    H = 545
    sx, sy = 690, 400
    d = np.hypot((X - sx), (Y - sy) * 1.15)
    c = degradado(Y / H, (0, '#3f6d9c'), (.42, '#a9b7bd'), (.72, '#f4cf94'), (1, '#ffb566'))
    nub, n = cielo_nubes(63, 3.6, .15)
    borde = np.clip((n - np.roll(n, (-9, -4), (0, 1))) * .8 + .35, 0, 1.3)
    c += (np.exp(-d / 150) * .9)[..., None] * col('#ffd48a') + (np.exp(-d / 420) * .25)[..., None] * col('#ff9c4a')
    c = mezcla(c, col('#7d7a92') * .9 + (borde * (.35 + 1.3 * np.exp(-d / 330)))[..., None] * col('#ffc27c'), nub * .8)
    c = mezcla(c, np.broadcast_to(col('#fff6d8') * 3, c.shape), paso(50, 44, np.hypot(X - sx, Y - sy)))
    for i, (base, alt, tono, bruma) in enumerate(((515, 120, '#93939f', .78), (535, 80, '#5f6d78', .5), (548, 42, '#2f4149', .2))):
        perfil = base - alt * (.55 + .30 * montes(70 + i)) * (1 if i < 2 else paso(620, 250, X[0]))
        mk = paso(-1, 1, Y - perfil) * (Y < H + 2)
        l = luz(ruido(80 + i, 2.6, 1.3, .8) * 16, .7, -.4, .6)
        c = mezcla(c, (col(tono) * (.55 + .8 * l)[..., None]) * (1 - bruma) + col('#f2b983') * bruma * .8, mk)
    t, br, sz = mar(H, sx, 9, .10, 1.0)
    m = degradado(t, (0, '#e9ae78'), (.10, '#8a93a0'), (.4, '#2f6a7c'), (1, '#0e3444')) * (1 + np.clip(sz, -.6, 1.4) * .85)[..., None] + (br * (.4 + .6 * t))[..., None] * col('#ffc77e') * 1.9
    c = np.where((Y > H)[..., None], m, c)
    c += (np.exp(-((Y - H) / 26) ** 2) * .3)[..., None] * col('#ffcf98')
    # velero a contraluz, con la vela algo traslúcida
    vela = forma([(565, 396), (586, 450), (612, 520), (634, 566), (648, 600), (565, 606)], [(556, 412), (555, 604), (494, 602), (512, 566), (534, 500)])
    c = mezcla(c, degradado(np.clip((X - 500) / 140, 0, 1), (0, '#b98a63'), (1, '#ffe3b0')) * (.75 + .08 * ruido(90, 1.6, .5, 1))[..., None], vela * .97)
    casco = forma([(486, 614), (662, 612), (636, 646), (512, 647)], [(558, 388), (562, 388), (563, 614), (557, 614)])
    c = mezcla(c, degradado(np.clip((Y - 610) / 36, 0, 1), (0, '#6b4028'), (1, '#1b0f0b')), casco)
    ref = np.zeros((N, N)); ref[646:800] = np.clip(casco + vela * .8, 0, 1)[646:492:-1]
    ref = desenfoca(ref, 5) * np.clip(.7 + sz * .8, 0, 1)
    c *= (1 - ref * .45)[..., None]
    # embarcadero de tablas, en perspectiva
    fuga = (430, 560); x0, x1 = -60, 520
    v = np.clip((Y - 700) / 300, 1e-3, 1)
    iz, de = 236 + (x0 - 236) * v, 330 + (x1 - 330) * v
    muelle = ((X > iz) & (X < de) & (Y > 700)).astype(float)
    prof = 1 / (v + .13)
    tabla = prof * 5.2
    veta = ruido(95, .9, .5, 9, 3) * .5 + ruido(96, 2) * .4
    junta = np.exp(-((tabla % 1 - .5) / .5) ** 40)
    tono = np.random.default_rng(4).uniform(.72, 1.12, 64)[np.clip(tabla.astype(int), 0, 63)]
    mad = col('#8d6a49') * (tono * (1 + .22 * veta) * (.25 + .75 * junta) * (.62 + .5 * paso(iz, de, X)))[..., None]
    c = mezcla(c, mad + (paso(.3, 0, np.abs(X - de) / 60) * .18)[..., None] * col('#ffc27c'), desenfoca(muelle, 1))
    for px, py, k in ((262, 742, .45), (336, 742, .45), (150, 842, .85), (404, 842, .85)):
        w, h = 34 * k, 150 * k
        p = forma([(px - w / 2, py - h), (px + w / 2, py - h), (px + w / 2, py + h * .45), (px - w / 2, py + h * .45)])
        u = np.clip((X - px) / (w / 2), -1, 1)
        c = mezcla(c, col('#5a412c') * ((.25 + .75 * np.clip(u * .7 + .5 * np.sqrt(1 - u * u), 0, 1)) * (1 + .2 * veta))[..., None] + (paso(.55, 1, u) * .35)[..., None] * col('#ffbf78'), p)
    guarda('Escena costa', np.maximum(c, 0) * 1.05)


def escalera():
    # muro de sillares: junta hundida, cada piedra con su tono y su grano
    fila = Y // 74; xx = X + (fila % 2) * 74 + ruido(101, 2.4) * 3; yy = Y + ruido(102, 2.4) * 3
    fila = (yy // 74).astype(int); colu = (xx // 148).astype(int)
    a = np.minimum(xx % 148, 148 - xx % 148); b = np.minimum(yy % 74, 74 - yy % 74)
    bl = paso(1, 9, np.minimum(a, b))
    g = np.random.default_rng(12); tono = g.uniform(.7, 1.15, (40, 40))[fila % 40, colu % 40]; sal = g.uniform(-1, 1, (40, 40))[fila % 40, colu % 40]
    alto = bl * 7 + sal * 1.5 + ruido(103, 2.1) * 3.2 + ruido(104, 1.2, desde=40) * .32
    vx, vy = 720, 215  # la ventana
    dx, dy = vx - X, vy - Y; dist = np.hypot(dx, dy) + 1
    gy, gx = np.gradient(alto); nn = 1 / np.sqrt(1 + gx * gx + gy * gy)
    l = np.clip((-gx * dx / dist * 1.1 - gy * dy / dist * 1.1 + .42) * nn, 0, 2)
    cae = 1 / (1 + (dist / 330) ** 2)
    base = mezcla(np.broadcast_to(col('#4a4550'), (N, N, 3)), np.broadcast_to(col('#7a6e66'), (N, N, 3)), tono - .5) * (.45 + .55 * bl)[..., None]
    c = base * (l * cae * 2.6)[..., None] * col('#ffd9a0') / col('#ffd9a0').mean() + base * (l * .22)[..., None] * col('#8fa6d8') * 2
    # ventana con arco, cristales y su luz
    def arco(m):
        return [(vx - 78 + m, 335 - m), (vx - 78 + m, 190), *[(vx + (78 - m) * np.cos(q), 190 - (100 - m) * np.sin(q)) for q in np.linspace(np.pi, 0, 24)], (vx + 78 - m, 335 - m)]
    c = mezcla(c, base * .9 + col('#ffb964') * .12, forma(arco(-20)) * .8)
    vid = 1 + .10 * ruido(110, 2.2)
    c = mezcla(c, degradado(np.clip((Y - 90) / 250, 0, 1), (0, '#ffe9b8'), (1, '#ffb75e')) * (vid * 1.9)[..., None], forma(arco(6)))
    c = mezcla(c, np.broadcast_to(col('#1a1318'), c.shape), forma([(vx - 4, 88), (vx + 4, 88), (vx + 4, 332), (vx - 4, 332)], *[[(vx - 74, y), (vx + 74, y), (vx + 74, y + 7), (vx - 74, y + 7)] for y in (182, 256)]))
    # peldaños: tabla con canto iluminado, cara de abajo oscura y sombra en el muro
    veta = ruido(120, 1, 6, .5, 4) * .5 + ruido(121, 2) * .4
    pel = [(70 + i * 104, 905 - i * 88) for i in range(9) if i != 4]
    sombras = sum(forma([(x - 40, y + 45), (x + 118, y + 45), (x + 100, y + 130), (x - 70, y + 130)], suave=6) for x, y in pel)
    c *= (1 - np.clip(desenfoca(sombras, 9), 0, 1) * .62)[..., None]
    for x, y in pel:
        lu = float(1 / (1 + (np.hypot(vx - x - 80, vy - y) / 420) ** 2)) * 2.4 + .1
        w = 176
        arriba = forma([(x, y), (x + w, y), (x + w - 22, y - 17), (x + 20, y - 17)])
        canto = forma([(x, y), (x + w, y), (x + w, y + 27), (x, y + 27)])
        abajo = forma([(x + 3, y + 27), (x + w - 3, y + 27), (x + w - 24, y + 42), (x + 24, y + 42)])
        c = mezcla(c, col('#1d120c') * np.ones((N, N, 1)), abajo)
        c = mezcla(c, col('#7a5030') * ((1 + .3 * veta) * lu * .55)[..., None], canto)
        c = mezcla(c, col('#c08a55') * ((1 + .25 * veta) * lu)[..., None] * col('#ffe0b0'), arriba)
    r = [(500, 540, 26), (556, 575, 16), (470, 600, 12)]  # astillas del peldaño roto
    for i, (x, y, k) in enumerate(r):
        c = mezcla(c, col('#a06f42') * ((1 + .3 * veta) * .8)[..., None], forma([(x - k * 1.6, y), (x + k, y - k * .7), (x + k * 1.7, y - k * .1), (x - k * .2, y + k * .5)]))
    # barandilla
    ux, uy = 960, -760; q = np.hypot(ux, uy); s = ((X - 60) * -uy + (Y - 790) * ux) / q
    bar = paso(9.5, 7.5, np.abs(s)); redonda = np.clip(-s / 9 * .7 + .55, 0, 1)
    c *= (1 - paso(26, 10, np.abs(s - 30)) * .35)[..., None]
    c = mezcla(c, col('#a8743f') * (redonda * (cae * 2.8 + .12) * (1 + .2 * veta))[..., None], bar)
    # rayos de luz con polvo
    ang = np.arctan2(X - vx, Y - 150); lejos = np.hypot(X - vx, Y - 150)
    ray = np.exp(-((ang + .55) / .30) ** 2) * (.65 + .35 * np.sin(ang * 46) * paso(120, 400, lejos)) * np.exp(-lejos / 620) * paso(60, 200, lejos)
    c += (ray * (.8 + .2 * ruido(130, 2.2)))[..., None] * col('#ffcf86') * .34
    polvo = desenfoca((np.random.default_rng(6).random((N, N)) > .9993) * 1.0, 1.2) * 7
    c += (polvo * ray)[..., None] * col('#fff0cc') * 1.4 + np.exp(-dist / 120)[..., None] * col('#ffc878') * .5
    guarda('Escena escalera', np.maximum(c, 0) * 1.35, vineta=.55)


def retrato():
    """La cartógrafa, de espaldas y a contraluz: la silueta se infla para darle volumen y se ilumina por el borde."""
    sx, sy = 640, 470
    d = np.hypot(X - sx, (Y - sy) * 1.1)
    c = degradado(Y / 760, (0, '#46658c'), (.4, '#b9a99a'), (.75, '#f7bd77'), (1, '#e58a4c'))
    nub, n = cielo_nubes(143, 3.2, .2)
    borde = np.clip((n - np.roll(n, (-9, 5), (0, 1))) * .8 + .35, 0, 1.3)
    c += (np.exp(-d / 170) * 1.0)[..., None] * col('#ffdc9a') + (np.exp(-d / 460) * .3)[..., None] * col('#ff9c4a')
    c = mezcla(c, col('#8a7a86') * .85 + (borde * (.3 + 1.3 * np.exp(-d / 340)))[..., None] * col('#ffc27c'), nub * .75)
    for i, (base, alt, tono, bruma) in enumerate(((690, 150, '#9a8b8c', .72), (770, 110, '#6a6468', .45), (860, 80, '#38393d', .18))):
        perfil = base - alt * (.5 + .32 * montes(150 + i))
        l = luz(ruido(160 + i, 2.6, 1.3, .8) * 16, .5, -.5, .6)
        c = mezcla(c, (col(tono) * (.5 + .8 * l)[..., None]) * (1 - bruma) + col('#f5b377') * bruma * .85, paso(-1, 1, Y - perfil))

    def volumen(m, tono, semilla, grano=1.0, infla=44, fr='#ffca86', fuerza=1.0):
        nonlocal c
        alto = desenfoca(m, infla) * infla * 1.7 + desenfoca(m, 9) * 7 + ruido(semilla, 1.5, desde=5) * grano
        frente = luz(alto, -.55, -.5, .55)
        gy, gx = np.gradient(alto); f = np.sqrt(gx * gx + gy * gy)
        rim = paso(.35, 1.5, f) * np.clip((gx * -1 * .9 + -gy * .35) / (f + .01) * .8 + .35, 0, 1) * desenfoca(1 - m, 7) * 2.6
        c = mezcla(c, col(tono) * (.12 + .95 * frente ** 1.4)[..., None] + (rim * fuerza)[..., None] * col(fr) * .95, m)

    cuerpo = forma(curva([(110, 1040), (170, 850), (300, 770), (420, 722), (500, 712), (580, 722), (700, 770), (830, 850), (890, 1040)]))
    volumen(cuerpo, '#6e3a26', 173, .5, 60)
    # capucha caída y costura de la espalda
    volumen(forma(curva([(352, 748), (420, 706), (580, 706), (648, 748), (590, 822), (500, 846), (410, 822)])), '#7d452d', 174, .45, 20, fuerza=.5)
    c *= (1 - .45 * np.exp(-((X - 500 - 6 * np.sin(Y / 40)) / 3.5) ** 2) * paso(850, 870, Y))[..., None]
    # correa del zurrón
    volumen(forma([(268, 1010), (300, 1010), (690, 768), (668, 756)], suave=1.2), '#2e1c11', 178, .3, 6, fuerza=.6)
    # cabeza, cuello y trenza
    volumen(forma(curva([(446, 540), (554, 540), (566, 700), (590, 740), (410, 740), (434, 700)])), '#8a573a', 172, .15, 26, fuerza=.7)
    mechon = ruido(181, .9, .7, 8, 14)
    nuca = forma(curva([(404, 390), (398, 480), (414, 570), (458, 632), (500, 648), (542, 632), (586, 570), (602, 480), (596, 390)]))
    volumen(nuca, '#4a2c1a', 171, .3, 40, fuerza=.8)
    peine = np.sin((X - 500) / (24 + .22 * np.maximum(640 - Y, 0)) * 9 + mechon * .5)
    c *= (1 + nuca * (.16 * peine + .08 * mechon - .05))[..., None]
    c *= (1 - .65 * nuca * paso(520, 415, Y))[..., None]
    for n in range(11):  # cada vuelta de la trenza tapa la anterior
        y, w, lado = 622 + n * 27, 40 - n * 1.7, 1 if n % 2 else -1
        hoja = forma(curva([(500 - lado * w * .5, y - 26), (500 + lado * w * .7, y - 22), (500 + lado * w, y + 6), (500 + lado * w * .2, y + 34), (500 - lado * w * .7, y + 22)], 2))
        c *= (1 - .35 * desenfoca(hoja, 7) * (1 - hoja))[..., None]
        volumen(hoja, '#54331e', 190 + n, .2, 13, fuerza=.45)
        c *= (1 + hoja * .22 * np.sin(((X - 500) * lado * .8 + (Y - y)) / 3.1))[..., None]
    volumen(forma([(484, 912), (516, 912), (514, 926), (486, 926)], suave=1.2), '#8f2f22', 205, .1, 6, fuerza=.4)
    volumen(forma(curva([(488, 926), (512, 926), (518, 962), (500, 990), (482, 962)], 2)), '#54331e', 206, .4, 9, fuerza=.4)
    # sombrero
    volumen(forma(curva([(398, 414), (408, 300), (446, 252), (500, 268), (556, 250), (596, 300), (606, 414)])), '#5b4a2c', 177, .5, 40)
    volumen(forma([(399, 372), (605, 372), (607, 408), (396, 408)], suave=2), '#2a1c12', 178, .5, 12, fuerza=.7)
    volumen(forma(curva([(262, 420), (330, 388), (500, 396), (672, 384), (742, 412), (680, 446), (500, 436), (322, 450)])), '#6a5633', 179, .4, 13)
    guarda('Escena retrato', np.maximum(c, 0) * 1.12)


if __name__ == '__main__':
    import sys
    for f in (noche, costa, escalera, retrato):
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]:
            f()
