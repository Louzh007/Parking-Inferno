"""Bake the two coastal plates offline. Requires Pillow and NumPy."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets-source/coast'
OUTPUT = ROOT / 'public/image/coast/panorama.webp'


def plate(name, top, bottom, height, threshold):
    rgb = np.array(Image.open(SOURCE / f'{name}.jpg').convert('RGB'))[top:bottom]
    # Only remove sky above the first non-white ridge, never plaster or blossom below.
    ridge = np.argmax(rgb.min(axis=2) < threshold, axis=0)
    ridge = np.array(Image.fromarray(ridge.astype('int32')[None, :]).filter(ImageFilter.MedianFilter(3)))[0]
    y, x = np.indices(rgb.shape[:2])
    alpha = np.where(y > ridge + 1, 128, 0).astype('uint8')
    rgb = rgb[np.maximum(y, ridge + 3), x]
    result = Image.fromarray(rgb)
    result.putalpha(Image.fromarray(alpha))
    return result.resize((2048, height), Image.Resampling.LANCZOS)


town = plate('hills', 612, 1312, 480, 230)
islands = plate('islands', 570, 1147, 384, 236)
# The upper half of the alpha range encodes hand-placed illuminated panes.
# Coordinates refer to a 1040 px wide working print of the uncropped town.
windows = [
    (264,366,3,3), (272,366,3,3), (292,358,4,3), (306,358,3,3),
    (329,367,4,3), (336,367,3,3), (359,370,4,3), (373,369,3,3),
    (457,341,3,3), (473,343,3,3), (481,343,3,3), (512,346,3,3),
    (538,340,3,3), (555,346,3,3), (570,347,3,3),
]
mask = town.getchannel('A')
draw = ImageDraw.Draw(mask)
for i, (x, y, w, h) in enumerate(windows):
    u, v = round(x*2048/1040), round((y*3061/1040-612)*480/700)
    draw.rectangle((u, v, u+round(w*1.8), v+round(h*1.8)), 196 + i*37 % 60)
town.putalpha(mask)
atlas = Image.new('RGBA', (2048, 864))
atlas.paste(town)
atlas.paste(islands, (0, 480))
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
atlas.save(OUTPUT, quality=85, method=5)

# Key the chroma background before downsampling, removing green bleed on fine petals.
rgb = np.asarray(Image.open(SOURCE / 'sakura.jpg').convert('RGB'), dtype=np.float32).copy()
r, g, b = rgb.transpose(2, 0, 1)
spill = g - np.maximum(r, b)
a = np.clip((105 - spill) / 96, 0, 1)
g[:] = np.minimum(g, (r + b) * .5)
rgb[a < .03] = (255, 196, 210)
flowers = Image.fromarray(rgb.astype('uint8'))
flowers.putalpha(Image.fromarray((a * 255).astype('uint8')))
flowers = flowers.resize((768, 768), Image.Resampling.LANCZOS)
flowers.save(OUTPUT.with_name('blossoms.webp'), quality=86, method=5)
