"""
npm run fences:stains — the fencing app's wood finishes as they look on a real fence: each scan's
own grain (public/materials/, npm run materials:build) stained to the colour that finish has on
timber outdoors, as photographed in daylight. The scans' own averages are far off it (the cedar
scan averages a saturated orange, 174/99/12; the "stained pine" one a dark brown, 93/50/30), and a
fence is recoloured to its finish's average, so a stain is the swatch the customer taps and the
colour the fence takes. Writes public/materials/fence_<name>_stain.jpg and its _chip.jpg.
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAT = os.path.join(ROOT, 'public/materials')

# name: (scan, colour in sRGB, share of the scan's brightness variation kept (grain), share of its hue
# variation kept). Colours: fresh western red cedar left natural; timber silvered by the weather;
# pine under a clear honey stain
STAINS = {
    'cedar': ('japanese_cedar_planks', (176, 112, 62), 0.9, 0.2),
    'silver_grey': ('wood_planks_grey', (170, 165, 156), 0.8, 0.1),
    'honey_pine': ('stained_pine', (214, 158, 96), 0.9, 0.2),
}


def lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def stain(scan, colour, grain, hue):
    src = Image.open(os.path.join(MAT, f'{scan}.jpg')).convert('RGB')
    px = lin(np.asarray(src, np.float32) / 255)
    L = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    rel = L / L.mean()
    chroma = px / np.maximum(L, 1e-5)[..., None]
    chroma /= chroma.reshape(-1, 3).mean(0)
    target = lin(np.array(colour, np.float32) / 255)
    out = target * (1 + grain * (rel - 1))[..., None] * (1 + hue * (np.clip(chroma, 0, 3) - 1))
    # the average stays the colour
    out *= target / out.reshape(-1, 3).mean(0)
    return Image.fromarray((srgb(out) * 255 + 0.5).astype(np.uint8)), src.size


for name, (scan, colour, grain, hue) in STAINS.items():
    img, size = stain(scan, colour, grain, hue)
    img.save(os.path.join(MAT, f'fence_{name}_stain.jpg'), quality=88)
    chip = Image.open(os.path.join(MAT, f'{scan}_chip.jpg'))
    img.resize(chip.size, Image.LANCZOS).save(os.path.join(MAT, f'fence_{name}_stain_chip.jpg'), quality=88)
    print(f'fence_{name}_stain: {size[0]}×{size[1]}, rgb{colour}')
