#!/usr/bin/env python3
"""
MakeCard · exportar_cmyk.py

Convierte el paquete de impresión que descarga EscCard en cartas CMYK listas para imprenta.
Cada capa Imagen se sustituye por el TIFF CMYK de tu carpeta con el mismo nombre; los textos
y formas llegan como máscaras/capas del navegador y se pasan a CMYK con tu perfil ICC.

Uso:
  python exportar_cmyk.py paquete-impresion.zip --tiff "D:/Cartas/TIFF" --salida "D:/Cartas/Salida" --pdf
  python exportar_cmyk.py previas "D:/Cartas/TIFF" --salida biblioteca.json

Opciones principales:
  --tiff CARPETA     dónde están tus TIFF CMYK (se busca también en subcarpetas)
  --salida CARPETA   dónde se escriben los TIFF y PDF
  --icc PERFIL.icc   perfil CMYK (por defecto, el que llevan incrustado tus TIFF, p. ej. Coated FOGRA39)
  --pdf              además de los TIFF, crea un PDF CMYK con todas las caras (cartas.pdf)
  --sin-tiff         no escribir un TIFF por cara (solo PDF)
  (por defecto) el texto negro automático se imprime solo con tinta K (0,0,0,100) y sobreimprime
  --no-negro-k / --sin-sobreimpresion   para desactivarlo

Requisitos: Python 3.9+ y  pip install numpy pillow tifffile imagecodecs
"""
import argparse, hashlib, io, json, os, re, struct, sys, unicodedata, zipfile, zlib
from pathlib import Path

try:
    import numpy as np
    from PIL import Image, ImageCms
    import tifffile
except ImportError as e:  # pragma: no cover
    sys.exit(f"Falta una librería ({e.name}). Instala con:  pip install numpy pillow tifffile imagecodecs")

Image.MAX_IMAGE_PIXELS = None



def _lzw_decode(data):
    """Descompresor LZW de TIFF (por si falta imagecodecs)."""
    out = bytearray()
    table = [bytes([i]) for i in range(256)] + [b'', b'']
    bits, width, pos, n = 0, 9, 0, len(data) * 8
    prev = None
    buf = int.from_bytes(data, 'big')
    while pos + width <= n:
        code = (buf >> (n - pos - width)) & ((1 << width) - 1)
        pos += width
        if code == 256:
            table = table[:258]; width = 9; prev = None; continue
        if code == 257:
            break
        if prev is None:
            entry = table[code]; out += entry; prev = entry; continue
        if code < len(table):
            entry = table[code]; table.append(prev + entry[:1])
        else:
            entry = prev + prev[:1]; table.append(entry)
        out += entry; prev = entry
        if len(table) + 1 >= (1 << width) and width < 12:
            width += 1
    return bytes(out)


def _lzw_pillow(t, pg):
    """Descomprime las tiras LZW con Pillow (C) envolviéndolas en un TIFF gris de ancho w*spp."""
    h, w, spp = pg.imagelength, pg.imagewidth, pg.samplesperpixel
    fh = t.filehandle
    strips = []
    for off, cnt in zip(pg.dataoffsets, pg.databytecounts):
        fh.seek(off); strips.append(fh.read(cnt))
    rps = min(int(pg.rowsperstrip or h), h)
    n = len(strips)
    buf = io.BytesIO(); buf.write(b'II*\x00' + struct.pack('<I', 0))
    offs = []
    for s in strips:
        offs.append(buf.tell()); buf.write(s)
        if buf.tell() & 1: buf.write(b'\x00')
    # arrays de offsets y tamaños
    def arr(vals):
        if n == 1: return None
        p = buf.tell(); buf.write(struct.pack('<%dI' % n, *vals)); return p
    po, pc = arr(offs), arr([len(s) for s in strips])
    entries = [(256, 4, 1, w * spp), (257, 4, 1, h), (258, 3, 1, 8), (259, 3, 1, 5), (262, 3, 1, 1),
               (273, 4, n, offs[0] if n == 1 else po), (277, 3, 1, 1), (278, 4, 1, rps),
               (279, 4, n, len(strips[0]) if n == 1 else pc)]
    ifd = buf.tell()
    buf.write(struct.pack('<H', len(entries)))
    for tag, typ, cnt, val in entries:
        if typ == 3 and cnt == 1: buf.write(struct.pack('<HHIHH', tag, typ, cnt, val, 0))
        else: buf.write(struct.pack('<HHII', tag, typ, cnt, val))
    buf.write(struct.pack('<I', 0))
    b = bytearray(buf.getvalue()); b[4:8] = struct.pack('<I', ifd)
    im = Image.open(io.BytesIO(bytes(b))); im.load()
    a = np.asarray(im, np.uint8).reshape(h, w, spp)
    if int(pg.predictor) == 2:
        a = np.cumsum(a, axis=1, dtype=np.uint8)
    return a if spp > 1 else a[:, :, 0]


def tiff_lzw_fallback(t, pg):
    """Lee una página TIFF LZW (8 bits, contigua) sin imagecodecs."""
    if int(pg.compression) != 5 or pg.bitspersample != 8 or int(pg.planarconfig) != 1:
        raise ValueError('Este TIFF necesita la librería imagecodecs:  pip install imagecodecs')
    try:  # rápido: Pillow descomprime las tiras (en C)
        return _lzw_pillow(t, pg)
    except Exception:
        pass
    h, w, spp = pg.imagelength, pg.imagewidth, pg.samplesperpixel
    fh = t.filehandle
    raw = bytearray()
    for off, cnt in zip(pg.dataoffsets, pg.databytecounts):
        fh.seek(off); raw += _lzw_decode(fh.read(cnt))
    a = np.frombuffer(bytes(raw[:h * w * spp]), np.uint8).reshape(h, w, spp)
    if int(pg.predictor) == 2:  # diferencia horizontal
        a = np.cumsum(a, axis=1, dtype=np.uint8)
    return a if spp > 1 else a[:, :, 0]

def norm(s):
    s = unicodedata.normalize('NFC', str(s)).replace('ñ', 'ny').replace('Ñ', 'ny')  # ñ → ny
    s = unicodedata.normalize('NFD', s).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', s)


# ---------------------------------------------------------------- perfiles
class Color:
    def __init__(self, icc_path, tiff_dir, rgb_icc=None):
        data = None
        if icc_path:
            data = Path(icc_path).read_bytes()
        elif tiff_dir:
            for p in sorted(Path(tiff_dir).rglob('*')):
                if p.suffix.lower() in ('.tif', '.tiff') and not any(x.lower() == 'old' for x in p.relative_to(tiff_dir).parts[:-1]):
                    try:
                        with tifffile.TiffFile(p) as t:
                            pg = t.pages[0]
                            if pg.photometric == 5 and 34675 in pg.tags:
                                data = bytes(pg.tags[34675].value)
                                print(f"Perfil CMYK tomado de {p.name}")
                                break
                    except Exception:
                        pass
        self.icc = data
        self.srgb = ImageCms.createProfile('sRGB')
        self.rgb_in = ImageCms.ImageCmsProfile(rgb_icc) if rgb_icc else self.srgb  # perfil de las imágenes RGB sin perfil propio
        if data:
            self.cmyk = ImageCms.ImageCmsProfile(io.BytesIO(data))
            print("Perfil:", ImageCms.getProfileDescription(self.cmyk).strip())
            self.to_cmyk = ImageCms.buildTransform(self.rgb_in, self.cmyk, 'RGB', 'CMYK', renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC,
                                                   flags=ImageCms.Flags.BLACKPOINTCOMPENSATION)
        else:
            print("AVISO: no hay perfil CMYK (copia el .icc de tu imprenta en la carpeta perfiles/). Conversión RGB→CMYK aproximada.")
            self.cmyk = None
            self.to_cmyk = None

    def rgb_to_cmyk(self, rgb_u8, src_icc=None):
        """rgb_u8: HxWx3 uint8 -> HxWx4 float 0..1 (tinta)"""
        im = Image.fromarray(rgb_u8, 'RGB')
        if self.to_cmyk is not None:
            if src_icc:
                try:
                    tr = ImageCms.buildTransform(ImageCms.ImageCmsProfile(io.BytesIO(src_icc)), self.cmyk, 'RGB', 'CMYK',
                                                 renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC, flags=ImageCms.Flags.BLACKPOINTCOMPENSATION)
                    out = ImageCms.applyTransform(im, tr)
                except Exception:
                    out = ImageCms.applyTransform(im, self.to_cmyk)
            else:
                out = ImageCms.applyTransform(im, self.to_cmyk)
        else:
            out = im.convert('CMYK')
        return np.asarray(out, dtype=np.float32) / 255.0

    def hex_to_cmyk(self, hx, black_k=True):
        hx = hx.lstrip('#')
        r, g, b = int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)
        if black_k and max(r, g, b) < 70 and max(r, g, b) - min(r, g, b) < 30:
            return np.array([0, 0, 0, 1], np.float32)
        return self.rgb_to_cmyk(np.array([[[r, g, b]]], np.uint8))[0, 0]


# ---------------------------------------------------------------- lectura de imágenes
class Library:
    def __init__(self, tiff_dir, pkg, color):
        self.color, self.pkg, self.cache, self.index = color, pkg, {}, {}
        if tiff_dir:
            for p in sorted(Path(tiff_dir).rglob('*')):
                if p.suffix.lower() in ('.tif', '.tiff') and not any(x.lower() == 'old' for x in p.relative_to(tiff_dir).parts[:-1]):  # carpetas OLD: se ignoran
                    self.index.setdefault(norm(p.stem), p)
        self.missing = set()
        self.info = {}  # nombre -> {'ancho','alto','color'} de la imagen de origen (control antes de imprenta)

    def get(self, name):
        """-> (cmyk premultiplicado HxWx4 float, alfa HxW float) en el tamaño original"""
        if name in self.cache:
            return self.cache[name]
        p = self.index.get(norm(name))
        res = None
        if p:
            try:
                res = self.read_tiff(p)
                self.info[name] = {'color': self.modo}
            except Exception as e:
                print(f"  ! No pude leer {p.name}: {e}")
        if res is None:
            self.missing.add(name)
            res = self.read_preview(name)
        self.cache[name] = res
        self.info.setdefault(name, {}).update(ancho=res[1].shape[1], alto=res[1].shape[0])
        return res

    def read_tiff(self, p):
        with tifffile.TiffFile(p) as t:
            pg = t.pages[0]
            try:
                a = pg.asarray()
            except ValueError:  # LZW sin la librería imagecodecs: lo descomprimimos nosotros
                a = tiff_lzw_fallback(t, pg)
            icc = bytes(pg.tags[34675].value) if 34675 in pg.tags else None
            photometric, extras = int(pg.photometric), [int(x) for x in (pg.extrasamples or ())]
        if a.dtype == np.uint16:
            a = (a / 257.0)
        self.modo = {5: 'CMYK', 2: 'RGB'}.get(photometric, 'gris')
        a = a.astype(np.float32) / 255.0
        if a.ndim == 2:
            a = a[:, :, None]
        if photometric == 5:  # CMYK
            cmyk = a[:, :, :4]
            if a.shape[2] > 4:
                alpha = a[:, :, 4]
                if not extras or extras[0] != 1:  # alfa no asociada -> premultiplicar
                    cmyk = cmyk * alpha[:, :, None]
            else:
                alpha = np.ones(a.shape[:2], np.float32)
            return cmyk, alpha
        if photometric == 2:  # RGB(A)
            rgb = a[:, :, :3]
            alpha = a[:, :, 3] if a.shape[2] > 3 else np.ones(a.shape[:2], np.float32)
            if a.shape[2] > 3 and extras and extras[0] == 1:  # asociada: des-premultiplicar
                rgb = np.where(alpha[:, :, None] > 0, rgb / np.maximum(alpha[:, :, None], 1e-6), 0)
            cmyk = self.color.rgb_to_cmyk((np.clip(rgb, 0, 1) * 255 + .5).astype(np.uint8), icc)
            return cmyk * alpha[:, :, None], alpha
        # escala de grises: 1 = negro en photometric 0
        g = a[:, :, 0]
        k = g if photometric == 0 else 1 - g
        alpha = a[:, :, 1] if a.shape[2] > 1 else np.ones(g.shape, np.float32)
        cmyk = np.zeros(g.shape + (4,), np.float32); cmyk[:, :, 3] = k
        return cmyk * alpha[:, :, None], alpha

    def read_preview(self, name):
        for ext in ('png', 'jpg'):
            f = f'previas/{name}.{ext}'
            if self.pkg is not None and f in self.pkg.namelist():
                im = Image.open(io.BytesIO(self.pkg.read(f))).convert('RGBA')
                a = np.asarray(im, np.float32) / 255.0
                alpha = a[:, :, 3]
                cmyk = self.color.rgb_to_cmyk(np.asarray(im.convert('RGB')))
                return cmyk * alpha[:, :, None], alpha
        raise FileNotFoundError(f"No hay TIFF ni vista previa para «{name}»")


# ---------------------------------------------------------------- composición
def resize(cmyk, alpha, w, h):
    w, h = max(1, int(round(w))), max(1, int(round(h)))
    if cmyk.shape[1] == w and cmyk.shape[0] == h:
        return cmyk, alpha
    ch = [np.asarray(Image.fromarray(cmyk[:, :, i]).resize((w, h), Image.LANCZOS)) for i in range(4)]
    al = np.asarray(Image.fromarray(alpha).resize((w, h), Image.LANCZOS))
    return np.clip(np.stack(ch, -1), 0, 1), np.clip(al, 0, 1)


def paste(canvas, cmyk, alpha, x, y, clip=None, opacity=1.0):
    """Composición «sobre» en CMYK premultiplicado. clip=(x0,y0,x1,y1) en píxeles del lienzo."""
    H, W = canvas.shape[:2]
    x0, y0 = int(round(x)), int(round(y))
    h, w = alpha.shape
    cx0, cy0, cx1, cy1 = clip if clip else (0, 0, W, H)
    cx0, cy0, cx1, cy1 = max(0, cx0), max(0, cy0), min(W, cx1), min(H, cy1)
    ax0, ay0 = max(x0, cx0), max(y0, cy0)
    ax1, ay1 = min(x0 + w, cx1), min(y0 + h, cy1)
    if ax1 <= ax0 or ay1 <= ay0:
        return
    s = (slice(ay0 - y0, ay1 - y0), slice(ax0 - x0, ax1 - x0))
    a = alpha[s] * opacity
    c = cmyk[s] * opacity
    dst = canvas[ay0:ay1, ax0:ax1]
    dst *= (1 - a)[:, :, None]
    dst += c


def place_image(canvas, lib, L, k):
    cmyk, alpha = lib.get(L['name'])
    ih, iw = alpha.shape
    x, y, w, h = L['x'] * k, L['y'] * k, L['w'] * k, L['h'] * k
    fit = L.get('fit', 'cover')
    if fit == 'stretch':
        dw, dh = w, h
    else:
        s = (max if fit == 'cover' else min)(w / iw, h / ih)
        dw, dh = iw * s, ih * s
    px, py = L.get('posX', 50) / 100, L.get('posY', 50) / 100
    ox, oy = (w - dw) * px, (h - dh) * py
    sc = L.get('scale', 1) or 1
    orx, ory = w * px, h * py  # transform-origin
    fx, fy = orx + (ox - orx) * sc, ory + (oy - ory) * sc
    c2, a2 = resize(cmyk, alpha, dw * sc, dh * sc)
    if L.get('rot'):
        hh, ww = int(round(h)), int(round(w))
        sub = np.zeros((hh, ww, 4), np.float32); suba = np.zeros((hh, ww), np.float32)
        paste(sub, c2, a2, fx, fy); paste(suba[:, :, None], a2[:, :, None], a2, fx, fy)
        rot_paste(canvas, sub, suba, x, y, L['rot'], L.get('opacity', 1))
    else:
        paste(canvas, c2, a2, x + fx, y + fy, clip=(int(x), int(y), int(round(x + w)), int(round(y + h))), opacity=L.get('opacity', 1))


def rot_paste(canvas, cmyk, alpha, x, y, deg, opacity):
    h, w = alpha.shape
    ims = [Image.fromarray(cmyk[:, :, i]).rotate(-deg, Image.BICUBIC, expand=True) for i in range(4)]
    al = Image.fromarray(alpha).rotate(-deg, Image.BICUBIC, expand=True)
    W2, H2 = al.size
    paste(canvas, np.stack([np.asarray(i) for i in ims], -1), np.asarray(al), x + (w - W2) / 2, y + (h - H2) / 2, opacity=opacity)


def place_icons(canvas, lib, L, k):
    cmyk, alpha = lib.get(L['name'])
    ih, iw = alpha.shape
    n = int(L.get('count', 1))
    x, y, w, h = L['x'] * k, L['y'] * k, L['w'] * k, L['h'] * k
    ew, eh = h * iw / ih, h
    gap = L.get('gap', 0) * k
    total = n * ew + (n - 1) * gap
    sx = x + (w - total) / 2 if n == 1 else x
    stx, sty = float(L.get('stepX') or 0) * k, float(L.get('stepY') or 0) * k
    if stx or sty:  # cada copia desplazada desde la primera; la caja es la del primer icono (encaje «contain», centrado)
        sc = min(w / iw, h / ih)
        c2, a2 = resize(cmyk, alpha, iw * sc, ih * sc)
        ox, oy = x + (w - iw * sc) / 2, y + (h - ih * sc) / 2
        for i in range(n):
            paste(canvas, c2, a2, ox + i * stx, oy + i * sty, opacity=L.get('opacity', 1))
        return
    c2, a2 = resize(cmyk, alpha, ew, eh)
    for i in range(n):
        paste(canvas, c2, a2, sx + i * (ew + gap), y, opacity=L.get('opacity', 1))


def place_png(canvas, pkg, L, color, black_k, overprint=True):
    im = Image.open(io.BytesIO(pkg.read(L['file']))).convert('RGBA')
    if im.size != (canvas.shape[1], canvas.shape[0]):
        im = im.resize((canvas.shape[1], canvas.shape[0]), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255.0
    alpha = a[:, :, 3]
    if L['type'] == 'mask':
        if L.get('cmyk'):
            col = np.array((L['cmyk'] + [0, 0, 0, 0])[:4], np.float32) / 100.0
        else:
            col = color.hex_to_cmyk(L.get('hex', '#000000'), black_k)
        cm = alpha[:, :, None] * col[None, None, :]
        if overprint and col[0] == col[1] == col[2] == 0 and col[3] > 0.5:  # negro puro: sobreimprime (no reserva C, M, Y debajo)
            k = canvas[:, :, 3]; k *= (1 - alpha); k += cm[:, :, 3]
            return
    else:
        rgb = np.asarray(im.convert('RGB')); cm = color.rgb_to_cmyk(rgb) * alpha[:, :, None]
        if L.get('negro') and black_k:  # texto de varios colores: lo negro va solo con K, como en las máscaras
            m = rgb.max(axis=2).astype(int); neg = (m < 70) & (m - rgb.min(axis=2) < 30) & (alpha > 0)
            cm[neg] = np.outer(alpha[neg], [0, 0, 0, 1])
            if overprint:
                k = canvas[:, :, 3]; k[neg] = k[neg] * (1 - alpha[neg]) + alpha[neg]
                cm[neg] = 0; alpha = np.where(neg, 0, alpha)
    paste(canvas, cm, alpha, 0, 0)


# ---------------------------------------------------------------- salida
def write_tiff(path, canvas_u8, dpi, icc):
    kw = dict(photometric='separated', compression='zlib', resolution=(dpi, dpi), resolutionunit='INCH', metadata=None)
    extratags = [(34675, 7, len(icc), icc, False)] if icc else []
    tifffile.imwrite(path, canvas_u8, extratags=extratags, **kw)


class PDF:
    """PDF mínimo: una página por cara, imagen CMYK sin pérdidas (Flate) con perfil ICC de salida."""
    def __init__(self, icc):
        self.objs, self.pages, self.icc, self.imagenes = [], [], icc, {}
        self.icc_ref = self.add(b'<< /N 4 /Length %d /Filter /FlateDecode >>\nstream\n' % len(zlib.compress(icc)) + zlib.compress(icc) + b'\nendstream') if icc else None

    def add(self, body):
        self.objs.append(body); return len(self.objs)

    def imagen(self, canvas_u8, w, h):
        data = zlib.compress(canvas_u8.tobytes(), 6)
        cs = b'[/ICCBased %d 0 R]' % self.icc_ref if self.icc_ref else b'/DeviceCMYK'
        return self.add(b'<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace %s /BitsPerComponent 8 /Filter /FlateDecode /Length %d >>\nstream\n'
                       % (w, h, cs, len(data)) + data + b'\nendstream')

    def page(self, canvas_u8, dpi, bleed=0, clave=None):
        """clave: la misma imagen en varias páginas (una trasera común) se guarda una sola vez."""
        h, w = canvas_u8.shape[:2]
        img = self.imagenes.get(clave) or self.imagen(canvas_u8, w, h)
        if clave: self.imagenes[clave] = img
        pw, ph = w * 72.0 / dpi, h * 72.0 / dpi
        content = b'q %.4f 0 0 %.4f 0 0 cm /Im0 Do Q' % (pw, ph)
        cont = self.add(b'<< /Length %d >>\nstream\n' % len(content) + content + b'\nendstream')
        self.pages.append((cont, img, pw, ph, bleed * 72.0 / dpi))

    def save(self, path):
        kids_start = len(self.objs) + 1
        page_ids = []
        pages_id = kids_start + len(self.pages)
        for cont, img, pw, ph, b in self.pages:
            page_ids.append(self.add(b'<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.3f %.3f] /BleedBox [0 0 %.3f %.3f] /TrimBox [%.3f %.3f %.3f %.3f] /Resources << /XObject << /Im0 %d 0 R >> >> /Contents %d 0 R >>'
                                     % (pages_id, pw, ph, pw, ph, b, b, pw - b, ph - b, img, cont)))
        assert self.add(b'<< /Type /Pages /Kids [%s] /Count %d >>' % (b' '.join(b'%d 0 R' % i for i in page_ids), len(page_ids))) == pages_id
        intent = b''
        if self.icc_ref:
            oi = self.add(b'<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (CMYK) /DestOutputProfile %d 0 R >>' % self.icc_ref)
            intent = b' /OutputIntents [%d 0 R]' % oi
        root = self.add(b'<< /Type /Catalog /Pages %d 0 R%s >>' % (pages_id, intent))
        out = io.BytesIO(); out.write(b'%PDF-1.6\n%\xe2\xe3\xcf\xd3\n')
        offs = []
        for i, o in enumerate(self.objs, 1):
            offs.append(out.tell()); out.write(b'%d 0 obj\n' % i + o + b'\nendobj\n')
        x = out.tell()
        out.write(b'xref\n0 %d\n0000000000 65535 f \n' % (len(self.objs) + 1))
        for o in offs: out.write(b'%010d 00000 n \n' % o)
        out.write(b'trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(self.objs) + 1, root, x))
        Path(path).write_bytes(out.getvalue())


# ---------------------------------------------------------------- composición de una cara y control antes de imprenta
def componer(face, W, H, k, lib, pkg, color, negro_k=True, sobreimprime=True):
    """Todas las capas de una cara -> CMYK HxWx4 uint8, tal como se escribe en el TIFF y el PDF."""
    canvas = np.zeros((H, W, 4), np.float32)
    for L in face['layers']:
        try:
            if L['type'] == 'image': place_image(canvas, lib, L, k)
            elif L['type'] == 'icons': place_icons(canvas, lib, L, k)
            else: place_png(canvas, pkg, L, color, negro_k, sobreimprime)
        except FileNotFoundError as e:
            print("  !", e)
    return (np.clip(canvas, 0, 1) * 255 + .5).astype(np.uint8)


TINTA_MINIMA = 0.1  # % de la cara: por debajo son puntos sueltos y no se avisa
NEGRO_REPUESTO = 0.3  # al bajar la tinta, negro que se añade por cada parte que se quita de C, M y Y


def medir_tinta(u8, limite, bleed=0, mapa=False):
    """Cobertura total de tinta (C+M+Y+K, 0-400 %) de una cara ya compuesta, comparada con el límite de la imprenta."""
    tac = u8.astype(np.uint16).sum(axis=2) * (100 / 255)
    mal = tac > limite + 0.5
    b = int(round(bleed)); dentro = mal[b:mal.shape[0] - b, b:mal.shape[1] - b] if b else mal
    area, area_d = float(mal.mean() * 100), float(dentro.mean() * 100)
    res = {'max': int(round(float(tac.max()))), 'area': round(area, 1), 'area_dentro': round(area_d, 1), 'pasa': area >= TINTA_MINIMA, 'solo_sangrado': bool(b) and area >= TINTA_MINIMA and area_d < TINTA_MINIMA}
    if mapa and res['pasa']:  # zonas que pasan, en rojo sobre transparente
        import base64
        m = Image.fromarray((mal * 200).astype(np.uint8)).resize((240, max(1, round(240 * mal.shape[0] / mal.shape[1]))), Image.BOX)
        im = Image.new('RGBA', m.size, (230, 0, 40, 0)); im.putalpha(m)
        buf = io.BytesIO(); im.save(buf, 'PNG')
        res['mapa'] = 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()
    return res


def limitar_tinta(u8, limite):
    """Baja la tinta total de los puntos que pasan del límite. Quita C, M y Y en proporción y repone
    parte en negro: así el color casi no cambia. Los demás puntos no se tocan. Devuelve (cara, máximo de antes en %)."""
    tope = int(limite * 255 / 100)  # se trabaja en 0-255 por tinta
    total = u8.astype(np.uint16).sum(axis=2); maximo = int(round(int(total.max()) * 100 / 255)); m = total > tope
    if not m.any():
        return u8, maximo
    p = u8[m].astype(np.float32); cmy = p[:, :3]
    k = np.minimum(255, p[:, 3] + NEGRO_REPUESTO * (total[m] - tope) / (3 - NEGRO_REPUESTO))
    cmy *= np.clip((tope - k) / np.maximum(cmy.sum(axis=1), 1), 0, 1)[:, None]  # con el negro ya puesto, el resto se reparte en proporción
    res = u8.copy(); res[m] = np.floor(np.column_stack([cmy, k])).astype(np.uint8)
    return res, maximo


def ppp_capa(L, info):
    """Resolución real (ppp) con la que se imprime una imagen, según lo que se agranda en la carta."""
    iw, ih = info['ancho'], info['alto']
    if L['type'] == 'icons':
        esc = min(L['w'] / iw, L['h'] / ih) if float(L.get('stepX') or 0) or float(L.get('stepY') or 0) else L['h'] / ih
    elif L.get('fit', 'cover') == 'stretch':
        esc = max(L['w'] / iw, L['h'] / ih)
    else:
        esc = (max if L.get('fit', 'cover') == 'cover' else min)(L['w'] / iw, L['h'] / ih)
    return 300 / (esc * (L.get('scale', 1) or 1))  # las medidas de las capas están a 300 ppp


def control(paquete, tiff_dir, icc=None, rgb_icc=None, limite=300, ppp_min=250):
    """Revisa un paquete sin escribir nada: tinta de cada cara, resolución y tipo de color de cada imagen."""
    pkg = zipfile.ZipFile(paquete); man = json.loads(pkg.read('manifest.json'))
    k = man['dpi'] / man['base']['dpi']
    color = Color(icc, tiff_dir, rgb_icc); lib = Library(tiff_dir, pkg, color)
    vector, hechas, caras = set(man.get('vectores', [])), {}, []
    for card in man['cards']:
        sz = card.get('size') or {'w': man['base']['w'], 'h': man['base']['h'], 'bleed': 0}
        W, H, bleed = int(round(sz['w'] * k)), int(round(sz['h'] * k)), sz.get('bleed', 0) * k
        for face in card['faces']:
            clave = json.dumps([W, H, bleed, face['layers']], sort_keys=True)  # las traseras comunes se miden una sola vez
            if clave not in hechas:
                u8 = componer(face, W, H, k, lib, pkg, color)
                imgs = {}
                for L in face['layers']:
                    if L['type'] not in ('image', 'icons') or L['name'] not in lib.info: continue
                    n, inf = L['name'], lib.info[L['name']]
                    d = {'nombre': n, 'capa': (L.get('nodes') or [''])[0], 'color': inf.get('color', '')}
                    if n not in vector:
                        d['ppp'] = int(round(ppp_capa(L, inf))); d['baja'] = d['ppp'] < ppp_min
                    if n in vector or n not in lib.missing and d['color'] == 'CMYK' and not d.get('baja'): continue
                    if n in lib.missing and n not in vector: d['sin_tiff'] = True
                    if n not in imgs or d.get('ppp', 9999) < imgs[n].get('ppp', 9999): imgs[n] = d
                hechas[clave] = {'tinta': medir_tinta(u8, limite, bleed, True), 'imagenes': list(imgs.values())}
            caras.append({'id': card['id'], 'cara': face['face'], 'nombre': face['name'], **hechas[clave]})
    perfil = ImageCms.getProfileDescription(color.cmyk).strip() if color.cmyk else ''
    return {'caras': caras, 'perfil': perfil, 'limite': limite, 'ppp_min': ppp_min}


# ---------------------------------------------------------------- traseras comunes
class Traseras:
    """Un reverso que llevan varias cartas se guarda una sola vez, como Trasera_NOMBRE.tif, y traseras.json dice qué cartas lo llevan:
    {"traseras": {"Trasera_NOMBRE.tif": ["18-Carta", …]}}. Lo leen PrintCard y el Montador A4. Los demás siguen siendo CARTA-b.tif."""
    ARCHIVO = 'traseras.json'

    def __init__(self, out):
        self.out, self.hechas, self.exportadas = out, {}, set()  # huella -> {'archivo', 'cartas'}

    def nombre(self, card, face):
        capas = face['layers']  # si es solo una imagen, su nombre; si no, el de la primera carta
        n = capas[0]['name'] if len(capas) == 1 and capas[0]['type'] == 'image' else re.sub(r'^\d+-', '', card['file'])
        n = unicodedata.normalize('NFD', str(n)).encode('ascii', 'ignore').decode()
        n = re.sub(r'^trasera_(?=.)', '', re.sub(r'\W+', '_', n).strip('_'), flags=re.I)[:60] or 'comun'
        usados, k = {x['archivo'].lower() for x in self.hechas.values()}, 1
        while (f := f"Trasera_{n}{'' if k == 1 else f'_{k}'}.tif").lower() in usados: k += 1
        return f

    def repetida(self, huella, card, face):
        """True si ya está guardada con otra carta. La segunda vez que aparece, el CARTA-b.tif de la primera pasa a ser la trasera común."""
        self.exportadas.add(card['file'])
        x = self.hechas.get(huella)
        if x is None:
            self.hechas[huella] = {'archivo': f"{card['file']}-b.tif", 'cartas': [card['file']]}
            return False
        if len(x['cartas']) == 1:
            antes, x['archivo'] = x['archivo'], self.nombre(card, face)
            (self.out / antes).replace(self.out / x['archivo'])
        x['cartas'].append(card['file'])
        return True

    def guardar(self):
        ruta, res = self.out / self.ARCHIVO, {x['archivo']: x['cartas'] for x in self.hechas.values() if len(x['cartas']) > 1}
        n = len(res), sum(map(len, res.values()))
        try:  # al exportar otra vez a la misma carpeta, las cartas que no van esta vez conservan la suya
            for f, cartas in json.loads(ruta.read_text('utf-8'))['traseras'].items():
                quedan = [c for c in cartas if c not in self.exportadas]
                if quedan: res[f] = res.get(f, []) + quedan
        except (OSError, ValueError, KeyError, AttributeError):
            pass
        if res: ruta.write_text(json.dumps({'traseras': res}, ensure_ascii=False, indent=1), 'utf-8')
        else: ruta.unlink(missing_ok=True)
        return n


# ---------------------------------------------------------------- órdenes
def cmd_export(a):
    pkg = zipfile.ZipFile(a.paquete) if a.paquete.lower().endswith('.zip') else None
    if pkg is None:
        sys.exit("Indica el paquete .zip descargado de EscCard.")
    man = json.loads(pkg.read('manifest.json'))
    dpi = man['dpi']; k = dpi / man['base']['dpi']
    out = Path(a.salida); out.mkdir(parents=True, exist_ok=True)
    color = Color(a.icc, a.tiff, getattr(a, 'rgb_icc', None))
    lib = Library(a.tiff, pkg, color)
    pdf = PDF(color.icc) if a.pdf else None
    n, limite, pasadas = 0, getattr(a, 'tinta', 0), []
    bajar, bajadas = bool(limite and getattr(a, 'bajar_tinta', False)), []
    traseras, hechas = Traseras(out), {}  # hechas: las caras de una sola imagen, que son las que se repiten, ya compuestas
    for card in man['cards']:
        sz = card.get('size') or {'w': man['base']['w'], 'h': man['base']['h'], 'bleed': 0}
        W, H, bleed = int(round(sz['w'] * k)), int(round(sz['h'] * k)), sz.get('bleed', 0) * k
        for face in card['faces']:
            name, sola = f"{card['file']}-{face['face']}", len(face['layers']) == 1 and face['layers'][0]['type'] == 'image'
            clave = json.dumps([W, H, face['layers']], sort_keys=True) if sola and face['face'] == 'b' else None
            if clave in hechas:
                u8, antes = hechas[clave]
            else:
                u8, antes = componer(face, W, H, k, lib, pkg, color, not a.no_negro_k, not a.sin_sobreimpresion), 0
                if bajar: u8, antes = limitar_tinta(u8, limite)
                if clave: hechas[clave] = u8, antes
            if bajar and antes > limite: bajadas.append(antes)
            huella = (u8.shape, hashlib.sha256(u8).digest()) if face['face'] == 'b' else None
            repetida = bool(huella) and not a.sin_tiff and traseras.repetida(huella, card, face)
            if not a.sin_tiff and not repetida:
                write_tiff(out / f"{name}.tif", u8, dpi, color.icc)
            if pdf: pdf.page(u8, dpi, bleed, huella)
            n += 1
            print(f"✓ {name}" + (' (trasera común)' if repetida else ''))
            if limite and not bajar and not repetida:
                t = medir_tinta(u8, limite, bleed)
                if t['pasa']: pasadas.append(f"{name}: {t['max']} %" + (' (solo en el sangrado)' if t['solo_sangrado'] else ''))
    if not a.sin_tiff:
        distintas, cartas = traseras.guardar()
        if distintas: print(f"\nTraseras comunes: {distintas} TIFF para {cartas} cartas. {Traseras.ARCHIVO} dice cuál lleva cada una: déjalo en la carpeta.")
    if pdf:
        pdf.save(out / 'cartas.pdf'); print(f"✓ {out / 'cartas.pdf'}")
    sin_tiff = lib.missing - set(man.get('vectores', []))  # los SVG no tienen TIFF: se convierten siempre
    if sin_tiff:
        print("\nAVISO: estas imágenes no tienen TIFF en la carpeta y se usó la vista previa (RGB convertida):")
        for m in sorted(sin_tiff): print("   -", m)
    for w in man.get('warnings', []): print("AVISO:", w)
    if bajadas:
        print(f"\nTinta: {len(bajadas)} de {n} caras pasaban del {limite} % (la que más, {max(bajadas)} %) y se han bajado a {limite} %. Tus imágenes originales no se han tocado.")
    if pasadas:
        print(f"\nAVISO: {len(pasadas)} caras pasan del {limite} % de tinta (el detalle, en ⚠ Revisar → Imprenta):")
        for t in pasadas: print("   -", t)
    print(f"\nHecho: {n} caras a {dpi} ppp en {out}")


def cmyk_to_rgba(cmyk, alpha, color):
    straight = np.where(alpha[:, :, None] > 0, cmyk / np.maximum(alpha[:, :, None], 1e-6), 0)
    im = Image.fromarray((np.clip(straight, 0, 1) * 255 + .5).astype(np.uint8), 'CMYK')
    if color.cmyk is not None:
        rgb = ImageCms.applyTransform(im, ImageCms.buildTransform(color.cmyk, color.srgb, 'CMYK', 'RGB'))
    else:
        rgb = im.convert('RGB')
    rgba = rgb.convert('RGBA'); rgba.putalpha(Image.fromarray((np.clip(alpha, 0, 1) * 255 + .5).astype(np.uint8)))
    return rgba


def cmd_previas(a):
    """Crea vistas previas sRGB de tus TIFF para importarlas en EscCard («⇪ Piezas»)."""
    color = Color(a.icc, a.carpeta)
    lib = Library(a.carpeta, None, color)
    out = {'library': {}}
    for key, p in sorted(lib.index.items()):
        try:
            cmyk, alpha = lib.read_tiff(p)
        except Exception as e:
            print("  !", p.name, e); continue
        h, w = alpha.shape
        s = min(1.0, a.max / max(w, h))
        cmyk, alpha = resize(cmyk, alpha, w * s, h * s)
        rgba = cmyk_to_rgba(cmyk, alpha, color)
        buf = io.BytesIO(); rgba.save(buf, 'PNG', optimize=True)
        import base64
        out['library'][p.stem] = {'src': 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode(), 'w': rgba.width, 'h': rgba.height}
        print("✓", p.name)
    Path(a.salida).write_text(json.dumps(out))
    print(f"\n{len(out['library'])} piezas en {a.salida}. Impórtalo en EscCard con «⇪ Piezas».")


def main():
    if len(sys.argv) > 1 and sys.argv[1] == 'previas':
        ap = argparse.ArgumentParser(prog='exportar_cmyk.py previas')
        ap.add_argument('cmd'); ap.add_argument('carpeta')
        ap.add_argument('--salida', default='biblioteca.json'); ap.add_argument('--icc'); ap.add_argument('--max', type=int, default=1200)
        return cmd_previas(ap.parse_args())
    ap = argparse.ArgumentParser(description='Genera cartas CMYK (TIFF/PDF) a partir del paquete de EscCard.')
    ap.add_argument('paquete'); ap.add_argument('--tiff', help='carpeta con tus TIFF CMYK'); ap.add_argument('--salida', default='salida_cmyk')
    ap.add_argument('--icc'); ap.add_argument('--rgb-icc', help='perfil RGB de las imágenes RGB sin perfil (por defecto sRGB)'); ap.add_argument('--pdf', action='store_true'); ap.add_argument('--sin-tiff', action='store_true')
    ap.add_argument('--no-negro-k', action='store_true', help='no forzar el negro automático a K100')
    ap.add_argument('--tinta', type=int, default=0, help='avisar de las caras que pasan de este %% de tinta total (p. ej. 300)')
    ap.add_argument('--bajar-tinta', action='store_true', help='bajar hasta --tinta los puntos que pasen (no toca tus imágenes)')
    ap.add_argument('--sin-sobreimpresion', action='store_true', help='el texto negro reserva (no sobreimprime) las tintas de debajo')
    cmd_export(ap.parse_args())


if __name__ == '__main__':
    main()
