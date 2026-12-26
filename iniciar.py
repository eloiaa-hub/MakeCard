#!/usr/bin/env python3
"""
MakeCard · servidor local (versión descargable).

Abre los programas en tu navegador desde esta carpeta (http://127.0.0.1:8765) para que puedan:
  - leer las fuentes de  fuentes/  y las piezas de  piezas/  (TIFF, PNG, JPG, SVG),
  - crear vistas previas de tus TIFF CMYK (se guardan en  .cache/),
  - guardar y abrir proyectos en  proyectos/,
  - exportar las cartas en CMYK (TIFF + PDF) a  salida/  con un botón,
  - guardar las plantillas de carta en  plantillas/  (oficiales con candado, mías y versiones anteriores).

  python iniciar.py             abre EscCard, el creador de escenarios
  python iniciar.py --herocard  abre HeroCard, personajes y cartas de jugador con niveles
  python iniciar.py --makecard  abre MakeCard, el diseño de plantillas
  python iniciar.py --printcard abre PrintCard, las hojas A4 en CMYK para la imprenta
Solo escucha en tu ordenador (127.0.0.1); nadie más puede conectarse.
"""
import io, json, os, re, shutil, sys, threading, time, traceback, unicodedata, urllib.parse, webbrowser, zipfile, zlib
from contextlib import redirect_stdout
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIRS = {k: ROOT / k for k in ('fuentes', 'piezas', 'perfiles', 'proyectos', 'salida', 'plantillas', '.cache')}
for d in DIRS.values():
    d.mkdir(exist_ok=True)
IMG_EXT = {'.tif', '.tiff', '.png', '.jpg', '.jpeg', '.svg', '.webp'}
FONT_EXT = {'.ttf', '.otf', '.woff', '.woff2'}

try:
    import exportar_cmyk as X  # noqa: E402
    HAVE_LIBS = True
    LIB_ERROR = ''
except SystemExit as e:  # faltan numpy/pillow/tifffile
    X, HAVE_LIBS, LIB_ERROR = None, False, str(e)
except Exception as e:  # pragma: no cover
    X, HAVE_LIBS, LIB_ERROR = None, False, repr(e)


def rel(p):
    return p.relative_to(ROOT).as_posix()


def safe(path_str):
    p = (ROOT / urllib.parse.unquote(path_str)).resolve()
    if ROOT not in p.parents and p != ROOT:
        raise PermissionError(path_str)
    return p


def entero(q, clave, defecto, mini, maxi):
    """Número entero de la dirección (?clave=…), dentro de unos límites."""
    try:
        return max(mini, min(maxi, int(q.get(clave, [defecto])[0])))
    except (TypeError, ValueError):
        return defecto


def icc_paths():
    cmyk = rgb = None
    for p in sorted(DIRS['perfiles'].glob('*.ic[cm]')):
        try:
            data = p.read_bytes()
            space = data[16:20]
            if space == b'CMYK' and not cmyk: cmyk = p
            if space == b'RGB ' and not rgb: rgb = p
        except Exception:
            pass
    return cmyk, rgb


def datos_fuente(p):
    """Familia, peso y estilo que lleva dentro un .ttf/.otf, sin librerías. {} si no se puede leer."""
    num = lambda b: int.from_bytes(b, 'big')
    try:
        with open(p, 'rb') as f:
            cab = f.read(12)
            if cab[:4] not in (b'\0\1\0\0', b'OTTO', b'true'):
                return {}
            dirs = f.read(16 * num(cab[4:6]))
            tabla = {dirs[i:i + 4]: (num(dirs[i + 8:i + 12]), num(dirs[i + 12:i + 16])) for i in range(0, len(dirs), 16)}
            def leer(n):
                if n not in tabla: return b''
                f.seek(tabla[n][0]); return f.read(tabla[n][1])
            d, o, nombres = leer(b'name'), leer(b'OS/2'), {}
        for j in range(num(d[2:4])):
            plat, _, _, ident, largo, pos = (num(d[6 + 12 * j + 2 * k:8 + 12 * j + 2 * k]) for k in range(6))
            base = num(d[4:6]) + pos
            v = d[base:base + largo].decode('latin-1' if plat == 1 else 'utf-16-be', 'ignore').strip()
            if v and (plat == 3 or ident not in nombres): nombres[ident] = v
        return {'familia': nombres.get(16) or nombres.get(1, ''), 'peso': num(o[4:6]) or 400, 'estilo': 'italic' if num(o[62:64]) & 1 else 'normal'}
    except (OSError, ValueError):
        return {}


def fuentes():
    """Las de fuentes/fuentes.json (con su licencia) y, además, cualquier otra que se copie en la carpeta o se haga con «Aa Tipos»."""
    lista, d = [], DIRS['fuentes']
    try:
        lista = [f for f in json.loads((d / 'fuentes.json').read_text(encoding='utf-8')) if (d / f['archivo']).is_file()]
    except (OSError, ValueError) as e:
        print('fuentes.json no válido:', e)
    ya, hay = {f['archivo'] for f in lista}, {(f['familia'], int(f.get('peso') or 400), f.get('estilo') or 'normal') for f in lista}
    for p in sorted(d.glob('*')):
        if p.suffix.lower() not in FONT_EXT or p.name in ya: continue
        propia = d / 'propias' / (p.stem + '.tipografia.json')
        try:
            v = json.loads(propia.read_text(encoding='utf-8')) if propia.is_file() else datos_fuente(p)
        except (OSError, ValueError):
            v = datos_fuente(p)
        cara = (v.get('familia') or p.stem, int(v.get('peso') or 400), v.get('estilo') or 'normal')
        if cara in hay: continue
        hay.add(cara); lista.append({'familia': cara[0], 'archivo': p.name, 'peso': cara[1], 'estilo': cara[2], **({'propia': True} if propia.is_file() else {})})
    return [{**f, 'url': urllib.parse.quote('fuentes/' + f['archivo'])} for f in lista]


def tipografias():
    """Tipografías hechas con el editor: fuentes/propias/<nombre>.tipografia.json (+ fuentes/<nombre>.otf)."""
    d = DIRS['fuentes'] / 'propias'
    lista, simbolos = [], []
    if d.is_dir():
        for p in sorted(d.glob('*.tipografia.json')):
            nombre = p.name[:-len('.tipografia.json')]
            lista.append(nombre)
            try:
                T = json.loads(p.read_text(encoding='utf-8'))
                if (DIRS['fuentes'] / (nombre + '.otf')).exists():
                    for g in (T.get('glifos') or {}).values():
                        if g.get('nombre') and g.get('c'):
                            simbolos.append({'nombre': g['nombre'], 'u': g['u'], 'familia': T.get('familia', nombre)})
            except Exception as e:
                print('tipografía no válida:', p.name, e)
    return lista, simbolos


def guardar_tipografia(nombre, datos, antes=''):
    import base64
    nombre = re.sub(r'[^\w\- áéíóúñÁÉÍÓÚÑ]', '_', nombre).strip() or 'MiFuente-Regular'
    d = DIRS['fuentes'] / 'propias'; d.mkdir(exist_ok=True)
    otf = nombre + '.otf'
    (DIRS['fuentes'] / otf).write_bytes(base64.b64decode(datos['otf']))
    fuente = {**datos['fuente'], **{k: datos[k] for k in ('familia', 'peso', 'estilo') if datos.get(k)}}
    (d / (nombre + '.tipografia.json')).write_text(json.dumps(fuente, ensure_ascii=False), encoding='utf-8')
    antes = re.sub(r'[^\w\- áéíóúñÁÉÍÓÚÑ]', '_', antes or '').strip()
    if antes and antes != nombre:  # renombrada (otra familia, peso o estilo): la anterior va a propias/papelera
        pap = d / 'papelera'; pap.mkdir(exist_ok=True)
        for src in (DIRS['fuentes'] / (antes + '.otf'), d / (antes + '.tipografia.json')):
            if src.exists(): src.replace(pap / src.name)
    return 'fuentes/' + otf


# ---------- plantillas de carta ----------
# plantillas/oficiales/<tipo>.json · plantillas/mias/<id>.json · plantillas/versiones/<id>/<fecha>.json (lo que había antes de cada guardado)
_pl_lock = threading.Lock()


def _pl_id(s):
    if not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,90}', str(s or '')):
        raise ValueError('identificador de plantilla no válido')
    return s


def _pl_archivo(ident, oficial):
    return DIRS['plantillas'] / ('oficiales' if oficial else 'mias') / (ident + '.json')


def plantillas():
    lista = []
    for oficial in (True, False):
        for p in sorted((DIRS['plantillas'] / ('oficiales' if oficial else 'mias')).glob('*.json')):
            try:
                d = json.loads(p.read_text(encoding='utf-8'))
                d['id'], d['oficial'] = p.stem, oficial
                if d.get('tipo') and d.get('plantilla'):
                    lista.append(d)
            except Exception as e:
                print('plantilla no válida:', p.name, e)
    return lista


def _pl_versionar(p, ident, sufijo=''):
    d = DIRS['plantillas'] / 'versiones' / ident
    d.mkdir(parents=True, exist_ok=True)
    base = time.strftime('%Y-%m-%d_%H-%M-%S'); n = 1; dest = d / f'{base}{sufijo}.json'
    while dest.exists():
        n += 1; dest = d / f'{base}_{n}{sufijo}.json'
    dest.write_bytes(p.read_bytes())


def guardar_plantilla(d):
    ident, oficial, pl = _pl_id(d.get('id')), bool(d.get('oficial')), d.get('plantilla') or {}
    if not d.get('tipo') or not isinstance(pl.get('faces'), list) or not pl.get('size'):
        raise ValueError('plantilla incompleta')
    if oficial and not d.get('desbloqueada'):
        raise PermissionError('La plantilla oficial está bloqueada.')
    p = _pl_archivo(ident, oficial)
    if not oficial and _pl_archivo(ident, True).exists():
        raise PermissionError('Ese nombre es el de una plantilla oficial.')
    with _pl_lock:
        if p.exists():
            antes = json.loads(p.read_text(encoding='utf-8'))
            if 'base' in d and antes.get('modificada') != d['base']:
                raise RuntimeError('Esta plantilla se ha guardado desde otra ventana. Cierra esta y ábrela de nuevo para no perder esos cambios.')
            _pl_versionar(p, ident)
        p.parent.mkdir(parents=True, exist_ok=True)
        nueva = {'app': 'makecard', 'formato': 1, 'id': ident, 'tipo': d['tipo'], 'oficial': oficial,
                 'modificada': time.strftime('%Y-%m-%dT%H:%M:%S') + f'.{time.time_ns() // 1000000 % 1000:03d}', 'plantilla': pl}
        tmp = p.with_suffix('.tmp')
        tmp.write_text(json.dumps(nueva, ensure_ascii=False, indent=1), encoding='utf-8')
        os.replace(tmp, p)
    return nueva


def borrar_plantilla(ident):
    p = _pl_archivo(_pl_id(ident), False)  # las oficiales no se borran
    with _pl_lock:
        if p.exists():
            _pl_versionar(p, ident, '_borrada'); p.unlink()


def versiones_plantilla(ident):
    d = DIRS['plantillas'] / 'versiones' / _pl_id(ident)
    res = []
    for p in sorted(d.glob('*.json'), key=lambda p: p.name, reverse=True) if d.is_dir() else []:
        f = p.stem.split('_')
        res.append({'archivo': p.name, 'fecha': f"{'/'.join(reversed(f[0].split('-')))} {f[1].replace('-', ':')}" if len(f) > 1 else p.stem})
    return res


_prev_lock = threading.Lock()
_prev_locks = {}  # un candado por archivo: varias vistas previas a la vez (una por núcleo)


def preview_for(p):
    """PNG sRGB de un TIFF (CMYK o RGB), guardado en .cache/."""
    key = re.sub(r'[^\w.-]', '_', rel(p)) + f'.{int(p.stat().st_mtime)}.png'
    out = DIRS['.cache'] / key
    if out.exists():
        return out
    with _prev_lock:
        lk = _prev_locks.setdefault(key, threading.Lock())
    with lk:
        if out.exists():
            return out
        cmyk_icc, rgb_icc = icc_paths()
        color = X.Color(str(cmyk_icc) if cmyk_icc else None, None if cmyk_icc else str(DIRS['piezas']))
        lib = X.Library(None, None, color)
        c, a = lib.read_tiff(p)
        h, w = a.shape
        s = min(1.0, 1400 / max(w, h))
        c, a = X.resize(c, a, w * s, h * s)
        img = X.cmyk_to_rgba(c, a, color)
        (DIRS['.cache'] / (key + '.json')).write_text(json.dumps({'w': w, 'h': h}))
        tmp = out.with_name(out.name + f'.{threading.get_ident()}.tmp')
        img.save(tmp, 'PNG')
        os.replace(tmp, out)  # el PNG aparece entero de una vez
    return out


def firma(p):
    """Para saber si una imagen ha cambiado desde la última exportación. En las pequeñas, el contenido: la fecha cambia al descargar otra versión."""
    st = p.stat()
    return f'{zlib.crc32(p.read_bytes()):x}' if st.st_size < 1_000_000 else f'{int(st.st_mtime)}-{st.st_size}'


def pieces():
    res = []
    for p in sorted(DIRS['piezas'].rglob('*')):
        if p.suffix.lower() not in IMG_EXT or any(part.startswith('.') or part.lower() == 'old' for part in p.relative_to(ROOT).parts):  # carpetas OLD: se ignoran
            continue
        sub = p.relative_to(DIRS['piezas']).parts
        res.append({'nombre': p.stem, 'archivo': rel(p), 'tipo': p.suffix.lower().lstrip('.'), 'carpeta': sub[0] if len(sub) > 1 else '', 'firma': firma(p),
                    'previa': ('api/previa?f=' + urllib.parse.quote(rel(p))) if p.suffix.lower() in ('.tif', '.tiff') else urllib.parse.quote(rel(p))})
    return res


def guardar_pieza(carpeta, nombre, datos):
    """Imagen subida desde el programa: piezas/<carpeta>/<nombre>. Si ya hay una con ese nombre, la anterior va a piezas/OLD."""
    limpia = lambda s: re.sub(r'[^\w\- áéíóúüñÁÉÍÓÚÜÑ.()]', '_', s or '').strip(' .')
    carpeta, nombre = limpia(carpeta) or 'Imagenes', limpia(nombre)
    if Path(nombre).suffix.lower() not in IMG_EXT or not datos:
        raise ValueError('Solo se pueden añadir imágenes: TIFF, PNG, JPG, WEBP o SVG.')
    p = DIRS['piezas'] / carpeta / nombre
    p.parent.mkdir(exist_ok=True)
    if p.exists():
        (DIRS['piezas'] / 'OLD').mkdir(exist_ok=True)
        p.replace(DIRS['piezas'] / 'OLD' / f"{p.stem}-{time.strftime('%Y%m%d-%H%M%S')}{p.suffix}")
    p.write_bytes(datos)
    return rel(p)


def nombre_proyecto(nombre):
    name = re.sub(r'[^\w\- áéíóúñÁÉÍÓÚÑ.()]', '_', nombre).strip() or 'proyecto'
    return name if name.endswith('.json') else name + '.makecard.json'


def lista_proyectos(d):
    """Proyectos de una carpeta, el último primero. heroes = los que son de HeroCard; los demás, de EscCard."""
    ps = sorted(d.glob('*.json'), key=lambda p: -p.stat().st_mtime) if d.is_dir() else []
    return {'ok': True, 'proyectos': [p.name for p in ps], 'heroes': [p.name for p in ps if b'"prog":"herocard"' in p.read_bytes()]}


def fecha_ms(p):
    return p.stat().st_mtime_ns // 1_000_000


def mismo_proyecto(p, datos):
    """¿El archivo dice lo mismo que lo que llega, sin contar el zoom de la pantalla?"""
    try:
        a, b = json.loads(p.read_text(encoding='utf-8')), json.loads(datos.decode('utf-8'))
        return {**a, 'view': 0} == {**b, 'view': 0}
    except (ValueError, TypeError):
        return False


class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def log_message(self, fmt, *args):
        msg = fmt % args
        if '/api/' in msg and 'favicon' not in msg:
            sys.stderr.write('  ' + msg + '\n')

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def send_json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code); self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

    def body(self):
        n = int(self.headers.get('Content-Length', 0))
        return self.rfile.read(n)

    def de_casa(self):
        """Solo se atiende a las páginas de este mismo programa: otra web abierta en el navegador no puede leer ni guardar nada."""
        aqui = lambda h: re.fullmatch(r'(127\.0\.0\.1|localhost)(:\d+)?', h or '')
        origen = self.headers.get('Origin')
        return bool(aqui(self.headers.get('Host')) and (origen is None or aqui(urllib.parse.urlparse(origen).netloc)))

    def do_GET(self):
        if not self.de_casa():
            return self.send_json({'ok': False, 'error': 'origen no permitido'}, 403)
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        try:
            if u.path == '/api/recursos':
                cmyk, rgb = icc_paths()
                return self.send_json({'ok': True, 'librerias': HAVE_LIBS, 'error_librerias': LIB_ERROR, 'fuentes': fuentes(), 'piezas': pieces(),
                                       'perfiles': {'cmyk': rel(cmyk) if cmyk else None, 'rgb': rel(rgb) if rgb else None}, 'carpeta': str(ROOT)})
            if u.path == '/api/tipografias':
                lista, simbolos = tipografias()
                return self.send_json({'ok': True, 'lista': lista, 'simbolos': simbolos})
            if u.path == '/api/plantillas':
                return self.send_json({'ok': True, 'plantillas': plantillas()})
            if u.path == '/api/plantilla-versiones':
                return self.send_json({'ok': True, 'versiones': versiones_plantilla(q.get('id', [''])[0])})
            if u.path == '/api/previa':
                if not HAVE_LIBS:
                    return self.send_json({'ok': False, 'error': LIB_ERROR}, 500)
                p = safe(q['f'][0])
                out = preview_for(p)
                data = out.read_bytes()
                self.send_response(200); self.send_header('Content-Type', 'image/png'); self.send_header('Content-Length', str(len(data)))
                self.end_headers(); self.wfile.write(data); return
            if u.path == '/api/terminos':
                p = ROOT / 'listas' / 'terminos.txt'
                return self.send_json({'ok': True, 'texto': p.read_text(encoding='utf-8') if p.is_file() else None})
            if u.path == '/api/hola':
                return self.send_json({'ok': True, 'app': 'makecard', 'carpeta': str(ROOT)})
            if u.path == '/api/proyecto-info':  # fecha del archivo de un proyecto
                name = Path(q.get('archivo', [''])[0]).name
                p = DIRS['proyectos'] / name
                return self.send_json({'ok': True, 'archivo': name, 'fecha': fecha_ms(p) if name and p.is_file() else None})
            if u.path == '/api/proyectos' and q.get('copias'):
                d = DIRS['proyectos'] / 'copias'
                return self.send_json(lista_proyectos(d))
            if u.path == '/api/proyectos':
                return self.send_json(lista_proyectos(DIRS['proyectos']))
            return super().do_GET()
        except Exception as e:
            traceback.print_exc()
            return self.send_json({'ok': False, 'error': str(e)}, 500)

    def do_POST(self):
        if not self.de_casa():
            return self.send_json({'ok': False, 'error': 'origen no permitido'}, 403)
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        try:
            if u.path == '/api/proyecto':
                name = nombre_proyecto(q.get('nombre', ['proyecto'])[0]); datos = self.body()
                p = DIRS['proyectos'] / name; tmp = p.with_name(name + '.tmp')
                # «de» y «fecha»: el archivo del que sale lo que se guarda. Si el de la carpeta es otro o ha cambiado, no se toca y se pregunta
                if p.is_file() and (q.get('de', [''])[0] != name or q.get('fecha', [''])[0] != str(fecha_ms(p))) and not mismo_proyecto(p, datos):
                    if not q.get('encima'):
                        return self.send_json({'ok': False, 'conflicto': True, 'archivo': name, 'fecha': fecha_ms(p)})
                    d = DIRS['proyectos'] / 'copias'; d.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(p, d / f"{re.sub(r'[.]makecard[.]json$|[.]json$', '', name)}-{time.strftime('%Y%m%d-%H%M%S')}.makecard.json")
                tmp.write_bytes(datos); os.replace(tmp, p)  # si algo falla a medias, el archivo anterior queda entero
                return self.send_json({'ok': True, 'nombre': name, 'archivo': 'proyectos/' + name, 'fecha': fecha_ms(p)})
            if u.path == '/api/pieza':
                return self.send_json({'ok': True, 'archivo': guardar_pieza(q.get('carpeta', [''])[0], q.get('nombre', [''])[0], self.body())})
            if u.path == '/api/tipografia':
                datos = json.loads(self.body().decode('utf-8'))
                arch = guardar_tipografia(q.get('nombre', [''])[0], datos, q.get('antes', [''])[0])
                return self.send_json({'ok': True, 'archivo': arch})
            if u.path in ('/api/plantilla', '/api/plantilla-borrar'):
                datos = json.loads(self.body().decode('utf-8'))
                if u.path.endswith('borrar'):
                    borrar_plantilla(datos.get('id')); return self.send_json({'ok': True})
                return self.send_json({'ok': True, 'plantilla': guardar_plantilla(datos)})
            if u.path == '/api/copia':
                # copia de seguridad automática: proyectos/copias/<nombre>-AAAAMMDD-HHMMSS.makecard.json (30 últimas)
                base = re.sub(r'[^\w\- áéíóúñÁÉÍÓÚÑ.()]', '_', q.get('nombre', ['proyecto'])[0]).strip() or 'proyecto'
                base = re.sub(r'\.makecard\.json$|\.json$', '', base)
                d = DIRS['proyectos'] / 'copias'; d.mkdir(parents=True, exist_ok=True)
                name = f"{base}-{time.strftime('%Y%m%d-%H%M%S')}.makecard.json"
                (d / name).write_bytes(self.body())
                viejas = sorted(d.glob(base + '-????????-??????.makecard.json'), key=lambda p: p.name)
                for p in viejas[:-30]:
                    try: p.unlink()
                    except OSError: pass
                return self.send_json({'ok': True, 'archivo': 'proyectos/copias/' + name})
            if u.path == '/api/terminos':  # lista de términos de «Revisar → Textos de juego»
                d = ROOT / 'listas'; d.mkdir(exist_ok=True)
                p, tmp = d / 'terminos.txt', d / 'terminos.tmp'
                tmp.write_bytes(self.body()); os.replace(tmp, p)
                return self.send_json({'ok': True, 'archivo': rel(p)})
            if u.path == '/api/control':  # control antes de imprenta: mide el paquete, no escribe nada
                if not HAVE_LIBS:
                    return self.send_json({'ok': False, 'error': LIB_ERROR}, 500)
                cmyk, rgb = icc_paths()
                with redirect_stdout(io.StringIO()):
                    r = X.control(io.BytesIO(self.body()), str(DIRS['piezas']), str(cmyk) if cmyk else None, str(rgb) if rgb else None,
                                  entero(q, 'tinta', 300, 100, 400), entero(q, 'ppp', 250, 50, 1200))
                return self.send_json({'ok': True, **r})
            if u.path == '/api/exportar':
                if not HAVE_LIBS:
                    return self.send_json({'ok': False, 'error': LIB_ERROR}, 500)
                stamp = time.strftime('%Y%m%d-%H%M%S')
                sufijo = re.sub(r'[^\w\- ]', '', q.get('nombre', [''])[0]).strip()[:40]  # p. ej. el nombre de la colección exportada
                out = DIRS['salida'] / (stamp + ('-' + sufijo if sufijo else ''))
                out.mkdir(parents=True)
                pk = out / 'paquete-impresion.zip'
                pk.write_bytes(self.body())
                cmyk, rgb = icc_paths()
                args = type('A', (), dict(paquete=str(pk), tiff=str(DIRS['piezas']), salida=str(out), icc=str(cmyk) if cmyk else None,
                                          rgb_icc=str(rgb) if rgb else None, pdf=q.get('pdf', ['1'])[0] == '1', sin_tiff=q.get('tiff', ['1'])[0] == '0',
                                          no_negro_k=False, sin_sobreimpresion=False, tinta=entero(q, 'tinta', 0, 0, 400), bajar_tinta=q.get('bajar', ['0'])[0] == '1'))()
                buf = io.StringIO()
                with redirect_stdout(buf):
                    X.cmd_export(args)
                if q.get('guardar_paquete', ['0'])[0] != '1':
                    pk.unlink()
                return self.send_json({'ok': True, 'log': buf.getvalue(), 'carpeta': str(out), 'nombre': out.name})
            return self.send_json({'ok': False, 'error': 'ruta desconocida'}, 404)
        except Exception as e:
            traceback.print_exc()
            return self.send_json({'ok': False, 'error': str(e), 'log': traceback.format_exc()}, 500)


def ya_abierto(port):
    """¿Hay ya un MakeCard de esta misma carpeta escuchando en ese puerto?"""
    try:
        import urllib.request
        with urllib.request.urlopen(f'http://127.0.0.1:{port}/api/hola', timeout=1.5) as r:
            d = json.loads(r.read().decode('utf-8'))
        return d.get('app') == 'makecard' and Path(d.get('carpeta', '')) == ROOT
    except Exception:
        return False


def main():
    port = int(os.environ.get('MAKECARD_PUERTO', '8765'))
    pagina, programa = ('makecard.html', 'MakeCard') if '--makecard' in sys.argv else ('herocard.html', 'HeroCard') if '--herocard' in sys.argv else ('printcard.html', 'PrintCard') if '--printcard' in sys.argv else ('esccard.html', 'EscCard')
    abre = '--sin-navegador' not in sys.argv
    if abre and ya_abierto(port):  # el otro programa (o este) ya está abierto: se usa el mismo servidor
        url = f'http://127.0.0.1:{port}/{pagina}'
        webbrowser.open(url)
        print(f'{programa} abierto en {url}\nUsa la ventana que ya tenías abierta: no la cierres mientras trabajes.')
        return
    srv = None
    for p in range(port, port + 20):
        try:
            srv = ThreadingHTTPServer(('127.0.0.1', p), H); break
        except OSError:
            continue
    if not srv:
        sys.exit(f'No hay ningún puerto libre entre {port} y {port + 19}.')
    url = f'http://127.0.0.1:{srv.server_address[1]}/'
    print(f'{programa} en {url}{pagina}\nCarpeta: {ROOT}')
    if not HAVE_LIBS:
        print('\nAVISO:', LIB_ERROR, '\nEl programa funciona, pero sin vistas previas de TIFF ni exportación CMYK.\n')
    print('Deja esta ventana abierta mientras trabajas. Ctrl+C para cerrar.')
    if abre:
        threading.Timer(0.8, lambda: webbrowser.open(url + pagina)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
