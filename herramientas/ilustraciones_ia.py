#!/usr/bin/env python3
"""
Las ilustraciones realistas de ejemplo (piezas/Ejemplo/* IA.jpg), hechas con inteligencia artificial en el propio ordenador.
Modelo: Z-Image-Turbo, de Tongyi-MAI, con licencia Apache 2.0 (https://huggingface.co/Tongyi-MAI/Z-Image-Turbo).
Los personajes son inventados. Las descripciones no nombran a nadie real, ni a artistas, ni a obras de otros.

  pip install torch diffusers transformers accelerate pillow
  python herramientas/ilustraciones_ia.py                        hace las que falten
  python herramientas/ilustraciones_ia.py "Objeto linterna"      solo una

Baja unos 27 GB y necesita 15 GB de memoria libre. Sin tarjeta gráfica, cada imagen tarda varios minutos.
Licencia: MIT, como el resto del programa.
"""
import gc
import sys
from pathlib import Path

import torch
from diffusers import AutoencoderKL, ZImagePipeline
from diffusers.image_processor import VaeImageProcessor

SALIDA = Path(__file__).resolve().parent.parent / 'piezas' / 'Ejemplo'
MODELO = 'Tongyi-MAI/Z-Image-Turbo'
LADO, PASOS, SEMILLA = 896, 7, 21
ESTILO = ' Realistic cinematic photograph, warm key light and soft rim light, shallow depth of field, rich natural textures. Square image, subject centered with empty space around it. No text, no letters, no watermark.'
CARA = ' Chest-up portrait, looking at the camera, generous empty space above the head, detailed natural skin and fabric. An invented person, an ordinary face, fully clothed.'
TEXTOS = {
 'Retrato cartografa': 'An adult woman explorer and mapmaker, about 40 years old, friendly half smile, olive skin with a few freckles, straight dark brown shoulder-length hair, olive green felt hat with a brown leather band, dark red wool coat, cream shirt, leather satchel strap across the chest. Behind her an old parchment map hangs on the wall.' + CARA,
 'Retrato erudito': 'An old man, an archivist about 68 years old, full grey beard, wavy grey hair, round gold spectacles, blue eyes, dark green wool jacket, cream shirt. Behind him a dim library with old leather books.' + CARA,
 'Retrato guerrera': 'An adult woman, a soldier captain about 42 years old, dark brown skin, natural black afro hair, small gold hoop earrings, a thin scar on the cheek, determined look, plain steel plate armor, dark red neck scarf. Behind her a stone castle wall with burning torches.' + CARA,
 'Retrato guardabosques': 'An adult male elf forest ranger, looks about 35 years old, long pointed ears, long blond hair combed back, a thin silver circlet with one small green stone, green eyes, moss green wool cloak and scarf. Behind him a misty green forest.' + CARA,
 'Retrato hechicera': 'An adult woman sorceress about 40 years old with crimson red skin, two ridged dark curved horns, amber eyes, long wavy black hair, dark purple high-necked robe with an ochre collar, pale blue stone pendant. Behind her a starry night sky and a large brass astronomical ring.' + CARA,
 'Retrato orco': 'An adult male fantasy orc miner with grey-green skin, two big lower tusks sticking up out of his mouth, pointed ears, short black mohawk, amber eyes, kind but tough face, wearing a thick closed brown leather tunic with a fur mantle over the shoulders and a leather strap. Behind him a dark cave with glowing orange crystals.' + CARA,
 'Unico capitan': 'An adult man, a stout smuggler and fishing boat skipper about 60 years old, broad round weathered face, short trimmed grey beard, shaved head under a dark knitted wool cap, thick navy blue pea coat buttoned up to the neck, dark red wool scarf, distrustful look. Behind him a foggy harbour at night with a distant lighthouse.' + CARA,
 'Unico reina': 'An elderly woman, a severe queen of the ice about 65 years old, broad round face with wrinkles, pale bluish skin, thick white hair in two long braids, a simple crown of rough ice shards, heavy dark blue wool cloak with a grey fur collar closed up to the neck. Behind her a frozen blue cave with icicles.' + CARA,
 'Objeto linterna': 'An old brass oil lantern with a lit flame inside its glass, standing on a worn wooden table at night.',
 'Objeto brujula': 'An open antique brass pocket compass with a compass rose dial, lying on an old hand-drawn parchment map.',
 'Accion hoguera': 'A campfire with tall flames and flying sparks inside a ring of stones, dark pine forest at night.',
 'Accion puerta': 'A heavy old wooden door with iron bands, slightly open in a dark stone wall, bright warm light pouring through the gap onto the floor.',
 'Talento libro': 'An old open leather book on a dark desk, tiny golden light particles rising from its pages, candle light.',
 'Talento ajedrez': 'A chess board seen from close: a single small light wooden pawn stands upright in front of a fallen black king lying on its side.',
 'Adversario gaviota': 'An angry seagull with its beak wide open and its wings spread, standing on a sea rock, grey stormy sea behind.',
 'Adversario arana': 'A giant dark hairy spider with several shining amber eyes walking towards the camera in a rocky cave lit by orange light.',
 'Defecto altura': 'A dizzying view straight down the center of a stone spiral staircase inside a very tall tower, a small warm light far below at the bottom.',
 'Defecto espejo': 'A broken oval mirror with a carved golden frame hanging on a dark red wall, cracked glass with missing shards, candle light, nobody reflected.',
 'Peligro escalon': 'A broken step in an old wooden staircase: the splintered plank has snapped in the middle and leaves a dark hole, dust in the light.',
 'Peligro tentaculos': 'Several huge dark tentacles with suckers rising out of a stormy sea at night, splashing water.',
 'Amenaza barco': 'A ghostly old sailing ship with torn sails coming out of the fog at night under a full moon, faint green lanterns on board, dark sea.',
 'Amenaza reloj': 'An old round clock with ornate black iron hands both pointing almost straight up, close to midnight, brass rim and brass gears, on a dark stone wall in moonlight.',
 'Objetivo llave': 'An ornate old iron key lying on a folded blank parchment letter with a red wax seal, wooden table, candle light.',
 'Objetivo cofre': 'An open wooden treasure chest with iron bands, full of gold coins, golden light coming from inside, on the floor of a dark cave.',
 'Lugar faro': 'A lighthouse with red and white stripes on a rocky sea cliff at dusk, its lamp shining, calm sea.',
 'Lugar cabana': 'A small log cabin with warm lit windows among tall pine trees at night, snow on the roof and light snow falling.',
 'Escena costa': 'An old wooden jetty with wet planks leading into a calm bay at sunset, a small white sailboat with a single sail moored beside it, distant hills, golden light on the water, nobody around.',
 'Escena noche': 'A tall stone lighthouse with its lamp switched off, completely dark, on a rocky headland at night, and beside it a small stone keeper cottage with one window glowing warm behind a curtain, full moon behind clouds, dark sea.',
 'Escena escalera': 'Inside an old lighthouse tower, seen from below: worn stone steps curving up along a round brick wall with an iron handrail, a small arched window letting in a beam of warm light with floating dust, nobody around.',
}
OTRA_SEMILLA = {}  # las que no quedaron bien a la primera


def main():
    cuales = [k for k in (sys.argv[1:] or TEXTOS) if sys.argv[1:] or not (SALIDA / f'{k} IA.jpg').exists()]
    if not cuales:
        return
    # por partes, para que quepa en memoria: primero los textos, luego la imagen y al final el revelado
    p = ZImagePipeline.from_pretrained(MODELO, transformer=None, vae=None, torch_dtype=torch.bfloat16)
    with torch.no_grad():
        textos = {k: p.encode_prompt(TEXTOS[k] + ESTILO, do_classifier_free_guidance=False)[0] for k in cuales}
    del p
    gc.collect()
    p = ZImagePipeline.from_pretrained(MODELO, text_encoder=None, tokenizer=None, vae=None, torch_dtype=torch.bfloat16)
    latentes = {k: p(prompt=None, prompt_embeds=e, width=LADO, height=LADO, num_inference_steps=PASOS, guidance_scale=0., output_type='latent',
                     generator=torch.Generator().manual_seed(OTRA_SEMILLA.get(k, SEMILLA))).images for k, e in textos.items()}
    del p
    gc.collect()
    v = AutoencoderKL.from_pretrained(MODELO, subfolder='vae')
    v.enable_tiling()
    for k, x in latentes.items():
        with torch.no_grad():
            im = v.decode(x.float() / v.config.scaling_factor + v.config.shift_factor, return_dict=False)[0]
        VaeImageProcessor(vae_scale_factor=16).postprocess(im, output_type='pil')[0].save(SALIDA / f'{k} IA.jpg', quality=88)
        print(k)


if __name__ == '__main__':
    main()
