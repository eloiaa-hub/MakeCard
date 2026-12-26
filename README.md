# MakeCard

Crea tus cartas de juego en el navegador. Son cuatro programas que trabajan juntos:

- **MakeCard** diseña las plantillas: trece tipos de carta, en vertical y en horizontal.
- **HeroCard** crea los personajes, con sus cartas y defectos, y las cartas de cada clase con sus niveles.
- **EscCard** escribe las cartas del escenario, lo monta y lo exporta en PDF o PNG.
- **PrintCard** coloca las cartas en hojas A4 en CMYK para la imprenta y retoca su color.

![EscCard con una carta de Personaje abierta](img/esccard-carta.jpg)

**Abrir en el navegador:** https://eloiaa-hub.github.io/MakeCard/

No hay que instalar nada. Tus cartas se guardan en tu navegador.

## Versión descargable

Es el mismo programa, pero guarda en carpetas de tu ordenador, lee TIFF y exporta en CMYK. Necesita Python 3.9 o posterior.

1. [Descarga el ZIP](https://github.com/eloiaa-hub/MakeCard/archive/refs/heads/main.zip) y descomprímelo.
2. Abre `Instalar-librerias` una sola vez (`.bat` en Windows, `.command` en Mac, `.sh` en Linux).
3. Abre `Iniciar-MakeCard`, `Iniciar-EscCard`, `Iniciar-HeroCard` o `Iniciar-PrintCard`.

El resto está en el [manual](https://eloiaa-hub.github.io/MakeCard/manual.html).

## Cómo está hecho

HTML, CSS y JavaScript, sin compilar nada. La parte descargable usa Python.

| Ruta | Qué es |
|---|---|
| `index.html`, `manual.html` | Página principal y manual |
| `primera-carta.html` | Tu primera carta en 5 pasos. Sus capturas las hace `node herramientas/primera-carta.js`, que sigue esos mismos pasos |
| `makecard.html`, `esccard.html`, `herocard.html` | Los tres programas, que comparten el código de `app/`. Cada uno se reconoce por `data-prog` en `<body>` |
| `printcard.html` | PrintCard. No usa el código de los otros tres, solo el aspecto y el idioma |
| `leer.html`, `leer-sw.js` | Leer un escenario en el móvil, también sin conexión. Su código está en `app/lector.js` |
| `piezas/` | Marcos, iconos e ilustraciones de ejemplo |
| `plantillas/oficiales/` | Las plantillas que trae el programa |
| `texturas/` | Madera, pergamino, cuero, metal y piedra para los temas |
| `fuentes/` | Tipografías y sus licencias |
| `recursos.json` | Todo lo anterior junto, para la versión web |
| `iniciar.py`, `exportar_cmyk.py` | Servidor local y exportación en CMYK |
| `herramientas/` | Lo que genera los iconos, los marcos, las texturas, las ilustraciones de ejemplo, y las capturas |

Si cambias algo en `piezas/`, `fuentes/` o `plantillas/oficiales/`, ejecuta `python herramientas/recursos.py` para que se vea en la web.

Los tipos de carta propios están en `app/tipos.js`. La definición (nombre, color, composición y campos) va dentro de la plantilla, en `plantilla.propio`, y el marco se dibuja en el navegador a partir de ella.

PrintCard: el montaje, el retoque y los TIFF están en `app/montaje.js`, que también se ejecuta en hilos; el color en pantalla, en `app/icc.js`; los PDF ya montados, en `app/pdfmontado.js`; las miniaturas y los grupos de retoque, en `app/galeria.js`, y la ventana, en `app/printcard.js`. Sus cartas de ejemplo las hace `herramientas/ejemplo_printcard.py`.

EscCard y HeroCard le mandan las cartas con `app/enviar.js`. En la web las pasa a CMYK `app/tintas.js`, en hilos y con las mismas reglas que `exportar_cmyk.py`: si cambias una, cambia la otra.

Lo propio de HeroCard está en `app/herocard.js`, y los nombres, colores y símbolos de las clases y habilidades, en `app/clases.js`.

El programa está escrito en español y sus textos en inglés están en `app/interfaz-en.js`: al añadir o cambiar un texto del programa, añade ahí su traducción. Si falta, ese texto sale en español. La página principal y el manual tienen su versión en inglés en `index-en.html` y `manual-en.html`: al cambiar una, cambia también la otra.

Los temas visuales están en `app/temas.js`: cada uno es una lista de materiales (textura, color, relieve y brillo) con la que se vuelven a pintar las piezas SVG. Para añadir uno, copia un tema de la lista y cambia sus valores.

Para probar la web en tu ordenador: `python -m http.server 8123` y abre http://localhost:8123.

## Licencias

- Código, marcos, iconos, plantillas, texturas e ilustraciones de ejemplo: [MIT](LICENSE). Las texturas y las escenas están calculadas por los scripts de `herramientas/`; no salen de fotos ni de generadores de imágenes. Los retratos y las ilustraciones de cada tipo de carta están modelados en 3D por `herramientas/retratos.py` y `herramientas/ilustraciones.py` con [Blender](https://www.blender.org/), también a partir de fórmulas propias. Son personajes inventados.
- Las ilustraciones realistas, las que acaban en « IA», están hechas con inteligencia artificial: el modelo [Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo), con licencia Apache 2.0, y las descripciones de `herramientas/ilustraciones_ia.py`. Los personajes son inventados.
- Crimson Pro, Teutonic y Belgrano: [SIL Open Font License 1.1](fuentes/). Crimson Pro lleva una [modificación](fuentes/CAMBIOS-CrimsonPro.txt).
- PrintCard usa [pdf-lib](https://pdf-lib.js.org/) 1.17.1 ([MIT](app/libs/LICENCIA-pdf-lib.txt)), [pdf.js](https://mozilla.github.io/pdf.js/) 4.10.38 ([Apache 2.0](app/libs/LICENCIA-pdf.js.txt)) y el perfil FOGRA39L del proyecto colord ([CC0](app/libs/LICENCIA-FOGRA39L.txt)).
- opentype.js: [MIT](app/LICENCIA-opentype.js.txt).
