#!/usr/bin/env python3
"""
Dibuja las ilustraciones del escenario de ejemplo (piezas/Ejemplo). Son paisajes sencillos hechos con formas, dibujo propio.

  python herramientas/ejemplos.py
Licencia: MIT, como el resto del programa.
"""
import math
import random
from pathlib import Path

DESTINO = Path(__file__).resolve().parent.parent / 'piezas' / 'Ejemplo'
W = H = 1000


def grad(ident, *colores):
    paradas = ''.join(f'<stop offset="{i / (len(colores) - 1):.2f}" stop-color="{c}"/>' for i, c in enumerate(colores))
    return f'<linearGradient id="{ident}" x1="0" y1="0" x2="0" y2="1">{paradas}</linearGradient>'


def guarda(nombre, defs, cuerpo):
    DESTINO.mkdir(parents=True, exist_ok=True)
    (DESTINO / f'{nombre}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><defs>{defs}</defs>{cuerpo}</svg>\n', encoding='utf-8')


def loma(y, alto, color, semilla, paso=100):
    """Una línea de colinas de lado a lado."""
    r = random.Random(semilla)
    p = [(x, y - r.random() * alto) for x in range(-paso, W + 2 * paso, paso)]
    d = f'M{p[0][0]} {H}L{p[0][0]} {p[0][1]:.0f}' + ''.join(f'Q{a[0]} {a[1]:.0f} {(a[0] + b[0]) / 2:.0f} {(a[1] + b[1]) / 2:.0f}' for a, b in zip(p, p[1:]))
    return f'<path fill="{color}" d="{d}V{H}Z"/>'


def olas(y0, color, semilla, n=26):
    r = random.Random(semilla)
    return ''.join(f'<path d="M{x} {y}q{a / 2} -7 {a} 0" fill="none" stroke="{color}" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/>'
                   for x, y, a in ((r.randrange(-40, W), r.randrange(y0, H - 10), r.randrange(40, 130)) for _ in range(n)))


def estrellas(n, hasta, semilla):
    r = random.Random(semilla)
    return ''.join(f'<circle cx="{r.randrange(W)}" cy="{r.randrange(hasta)}" r="{r.choice((1.5, 2, 3))}" fill="#fff" fill-opacity="{r.choice((.5, .8, 1))}"/>' for _ in range(n))


def torre(x, y, k, luz):
    """Faro con la base en (x, y) y tamaño k."""
    g = '<path d="M-44 0L-28 -300H28L44 0Z" fill="#efe6d6"/><path d="M-39.700 -80L-36 -150H36L39.700 -80Z" fill="#b5402f"/><path d="M-32.300 -220L-28.500 -290H28.500L32.300 -220Z" fill="#b5402f"/><path d="M8 0L6 -300H28L44 0Z" fill="#000" fill-opacity=".14"/><rect x="-40" y="-314" width="80" height="14" rx="4" fill="#2b2b35"/>'
    g += f'<rect x="-24" y="-366" width="48" height="52" fill="{luz}"/><path d="M-24 -366V-314M0 -366V-314M24 -366V-314" stroke="#2b2b35" stroke-width="5"/><path d="M-34 -364L0 -404L34 -364Z" fill="#2b2b35"/><rect x="-10" y="-46" width="20" height="46" rx="10" fill="#3a2c25"/>'
    return f'<g transform="translate({x} {y}) scale({k})">{g}</g>'


def barco(x, y, k, casco, vela):
    return f'<g transform="translate({x} {y}) scale({k})"><path d="M-90 0H90L62 40H-66Z" fill="{casco}"/><path d="M0 -8V-150" stroke="{casco}" stroke-width="7"/><path d="M8 -146L78 -20H8Z" fill="{vela}"/><path d="M-8 -120L-56 -20H-8Z" fill="{vela}" fill-opacity=".85"/></g>'


def main():
    guarda('Ejemplo noche', grad('c', '#101a38', '#27407a', '#6b6f9e') + grad('m', '#22396b', '#0d1730'),
           f'<rect width="{W}" height="{H}" fill="url(#c)"/>{estrellas(90, 520, 3)}<path d="M262 131A70 70 0 1 0 318 216A58 58 0 0 1 262 131Z" fill="#f3ecd2"/>'
           f'<rect y="600" width="{W}" height="400" fill="url(#m)"/>{olas(620, "#8fa6d8", 5)}{barco(270, 680, .7, "#0b1226", "#c9cfe6")}'
           f'<path d="M520 1000L560 700Q600 610 700 600Q820 580 880 620L1000 640V1000Z" fill="#0c1428"/>{torre(740, 606, .95, "#4b4f66")}<path d="M560 1000L640 780Q760 700 1000 760V1000Z" fill="#070d1c"/>')
    guarda('Ejemplo costa', grad('c', '#f6c98a', '#f3dcb4', '#dfe7de') + grad('m', '#4f9aa5', '#1f5866'),
           f'<rect width="{W}" height="{H}" fill="url(#c)"/><circle cx="700" cy="330" r="80" fill="#fff4d8"/>{loma(520, 150, "#a9b9a4", 2)}{loma(560, 90, "#7f9a8b", 8)}'
           f'<rect y="540" width="{W}" height="460" fill="url(#m)"/>{olas(560, "#d7efe9", 9, 34)}{barco(660, 640, 1, "#5b3423", "#fbf3df")}'
           '<path d="M0 760L420 800L440 830L0 850Z" fill="#6b4a33"/>' + ''.join(f'<rect x="{x}" y="{790 + x // 22}" width="22" height="210" fill="#4c3324"/>' for x in (40, 160, 280, 390)) + f'{loma(960, 40, "#d9b982", 4, 140)}')
    guarda('Ejemplo escalera', grad('c', '#3a2c3f', '#241b2c') + grad('l', '#ffd98a', '#e9a24a'),
           f'<rect width="{W}" height="{H}" fill="url(#c)"/>' + ''.join(f'<rect x="{(j % 2) * -60 + i * 125}" y="{j * 62}" width="119" height="56" rx="5" fill="#fff" fill-opacity="{.03 + .02 * ((i * 7 + j * 3) % 3)}"/>' for j in range(17) for i in range(9)) +
           '<path d="M640 330V200Q640 110 720 110T800 200V330Z" fill="url(#l)"/><path d="M720 110V330M640 220H800" stroke="#241b2c" stroke-width="10"/>'
           '<path d="M640 330L240 1000H760L800 330Z" fill="#ffd98a" fill-opacity=".10"/>' +
           ''.join(f'<path d="M{80 + i * 105} {900 - i * 92}h170v34h-170z" fill="#8a5b3a"/><path d="M{80 + i * 105} {934 - i * 92}h170l-14 22h-142z" fill="#54351f"/>' for i in range(9) if i != 4) +
           '<path d="M500 532h70l-22 34h-48zM610 560l60 -14v30l-52 12z" fill="#8a5b3a"/><path d="M80 800L1000 -5" stroke="#b98a55" stroke-width="14"/>')
    hojas = ''.join(f'<path d="M0 {130 + 74 * i}H1000" stroke="#a98a58" stroke-opacity=".35" stroke-width="2"/><path d="M{60 + 110 * i} 0V1000" stroke="#a98a58" stroke-opacity=".35" stroke-width="2"/>' for i in range(12))
    guarda('Ejemplo retrato', grad('c', '#ecdcb8', '#cdb283') + grad('a', '#a0402f', '#6d261d'),
           f'<rect width="{W}" height="{H}" fill="url(#c)"/>{hojas}<path d="M90 210Q240 110 330 250T560 300Q640 180 800 220T930 420Q860 520 900 640T760 820" fill="none" stroke="#7a5a34" stroke-width="7" stroke-dasharray="4 18" stroke-linecap="round"/><path d="M735 795l50 50M785 795l-50 50" stroke="#a0402f" stroke-width="14" stroke-linecap="round"/>'
           '<path d="M210 1000Q220 730 420 690L500 760L580 690Q780 730 790 1000Z" fill="url(#a)"/><path d="M420 690L500 1000L580 690L540 660H460Z" fill="#f2e7cf"/><path d="M450 600H550V700L500 756L450 700Z" fill="#b9805a"/>'
           '<ellipse cx="500" cy="500" rx="118" ry="142" fill="#c98f66"/><path d="M372 520Q350 330 500 330T628 520Q640 640 600 690Q612 560 590 470Q500 480 420 440Q392 520 400 690Q352 620 372 520Z" fill="#3a2419"/>'
           '<path d="M320 392Q500 330 680 392Q700 420 660 424Q500 380 340 424Q300 420 320 392Z" fill="#4d5a3a"/><path d="M392 378Q400 250 500 250T608 378Q500 344 392 378Z" fill="#62734a"/>'
           '<circle cx="455" cy="512" r="9" fill="#2a1a12"/><circle cx="548" cy="512" r="9" fill="#2a1a12"/><path d="M462 582Q502 612 542 580" fill="none" stroke="#7a4030" stroke-width="8" stroke-linecap="round"/><path d="M500 520L490 556H508" fill="none" stroke="#a06a48" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>')
    print('4 ilustraciones de ejemplo')


if __name__ == '__main__':
    main()
