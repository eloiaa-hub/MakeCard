#!/usr/bin/env python3
"""
Hace las cartas de ejemplo de PrintCard (ejemplos/printcard/), en JPEG CMYK para que pesen poco.

Antes, en la versión descargable, con el perfil FOGRA39L de app/libs/ copiado en perfiles/, abre el ejemplo de EscCard y pulsa «Exportar», CMYK.

  python herramientas/ejemplo_printcard.py salida/CARPETA
"""
import hashlib, json, sys
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
# número en el ejemplo → nombres y copias en PrintCard
CARTAS = [(10, 'Nora Vidal', 'Nora Vidal', 1), (15, 'Grum', 'Grum', 1), (16, 'Linterna de aceite', 'Oil lantern', 2), (9, 'Miedo a las alturas', 'Fear of heights', 1), (8, 'La brújula del farero', 'The keeper’s compass', 1),
          (4, 'Buscar al farero', 'Find the keeper', 1), (5, 'Embarcadero', 'Jetty', 1), (19, 'Gaviota furiosa', 'Furious gull', 3), (20, 'Capitán Ferro', 'Captain Ferro', 1)]


def main():
    origen, destino = Path(sys.argv[1]), RAIZ / 'ejemplos' / 'printcard'
    destino.mkdir(parents=True, exist_ok=True)
    hechas, lista = {}, []
    for n, (numero, es, en, copias) in enumerate(CARTAS, 1):
        c = {'es': f'{n}-{es}', 'en': f'{n}-{en}', 'copias': copias}
        for cara, letra in (('anverso', 'a'), ('reverso', 'b')):
            with Image.open(next(origen.glob(f'{numero}-*-{letra}.tif'))) as im:
                clave = hashlib.sha256(im.tobytes()).digest()  # las traseras iguales, una sola vez
                if clave not in hechas:
                    hechas[clave] = f'{n}-{letra}.jpg'
                    Image.frombytes('CMYK', im.size, im.tobytes()).save(destino / hechas[clave], 'JPEG', quality=60, subsampling=0, dpi=(300, 300), optimize=True)
            c[cara] = hechas[clave]
        lista.append(c)
    (destino / 'cartas.json').write_text(json.dumps({'cartas': lista}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
