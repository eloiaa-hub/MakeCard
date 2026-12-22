#!/usr/bin/env python3
"""
Hace recursos.json, que es lo que lee la versión web: las piezas SVG, la lista de fuentes y las plantillas oficiales.
Hay que volver a hacerlo cada vez que se cambie algo en piezas/, en fuentes/fuentes.json o en plantillas/oficiales/.

  python herramientas/recursos.py
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def main():
    piezas = [{'nombre': p.stem, 'archivo': p.relative_to(RAIZ).as_posix(), 'carpeta': p.parent.name, 'tipo': 'svg', 'svg': p.read_text(encoding='utf-8').strip()}
              for p in sorted((RAIZ / 'piezas').rglob('*.svg'))]
    # las fotos no van dentro: solo se apunta dónde están (piezas/Imagenes es lo que añade cada persona)
    piezas += [{'nombre': p.stem, 'archivo': p.relative_to(RAIZ).as_posix(), 'carpeta': p.parent.name, 'tipo': 'jpg'} for p in sorted((RAIZ / 'piezas' / 'Ejemplo').glob('*.jpg'))]
    repes = {p['nombre'] for p in piezas if sum(q['nombre'] == p['nombre'] for q in piezas) > 1}
    if repes:
        raise SystemExit('Hay piezas con el mismo nombre: ' + ', '.join(sorted(repes)))
    fuentes = json.loads((RAIZ / 'fuentes' / 'fuentes.json').read_text(encoding='utf-8'))
    for f in fuentes:
        for k in ('archivo', 'archivo_licencia'):
            if f.get(k) and not (RAIZ / 'fuentes' / f[k]).is_file():
                raise SystemExit(f'Falta fuentes/{f[k]}')
    plantillas = [json.loads(p.read_text(encoding='utf-8')) for p in sorted((RAIZ / 'plantillas' / 'oficiales').glob('*.json'))]
    (RAIZ / 'recursos.json').write_text(json.dumps({'piezas': piezas, 'fuentes': fuentes, 'plantillas': plantillas}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'recursos.json: {len(piezas)} piezas, {len(fuentes)} fuentes y {len(plantillas)} plantillas')


if __name__ == '__main__':
    main()
