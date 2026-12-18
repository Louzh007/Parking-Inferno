"""Bake the coastal cumulus belt in azimuth and elevation. Requires NumPy and Pillow."""
from pathlib import Path

import numpy as np
from PIL import Image

OUTPUT = Path(__file__).resolve().parents[1] / 'public/image/coast/cumulus.webp'
W, H = 4096, 288
rng = np.random.default_rng(9829)
rand = rng.uniform
result = np.zeros((H, W, 2), np.float32)


def noise(w, h, scale, stretch=1.):
    data = np.zeros((h, w), np.float32)
    while scale >= 1:
        shape = int(h / scale) + 1, int(w / scale / stretch) + 1
        grid = Image.fromarray(rng.standard_normal(shape).astype('f'))
        data += np.array(grid.resize((w, h), Image.Resampling.BICUBIC)) * scale**.61
        scale *= .5
    return data / data.std()


def smooth(t):
    a = np.clip(t, 0, 1)
    return a*a*(3-2*a)


def bank(cx, base, width, height, strength=1.):
    w, h = int(width*1.6), min(H-base, int(height*1.65)+12)
    y, x = np.indices((h, w), dtype=np.float32)
    x -= w/2
    k = max(3, int(height*.22))
    warped_x = x + noise(w, h, k)*height*.034
    warped_y = y + noise(w, h, k)*height*.046
    streaks = noise(w, h, k*2, 3)
    field = np.full_like(x, -1)
    peak = rand(-.25, .25)*width
    # Overlapping lobes of progressively smaller radius towards either edge.
    for _ in range(46):
        u = rand(-.46, .46)*width
        top = height*(.17+.81*np.exp(-((u-peak)/(.24*width))**2))*(1-1.5*abs(u/width))**.45
        v = top*rand(.15, .88)
        r = rand(.08, .45)*top
        p = (warped_x-u)/(r*rand(1.1, 2.4))
        q = (warped_y-v-height*.03)/r
        field = np.maximum(field, (1.-p*p-q*q)*(r/height)**.8)
    field += .055*noise(w, h, k*.7)
    field = np.minimum(field, (y/height-.065)*2+streaks*.043)
    opacity = smooth(.58+field*7.4)*strength

    # Estimate self-shadowing by sampling the bank along the sunlight direction.
    direct = np.zeros_like(x)
    for r in (.04, .13, .3, .54):
        step = max(1, int(r*height))
        higher = np.roll(field, (-step, round(step*.37)), (0, 1))
        higher[-step:] = -1
        direct += smooth((field-higher)/r*.58+.26)*.25
    light = np.clip(.065+.69*direct+.18*np.clip(y/height, 0, 1)+.1*streaks, 0, 1)
    light *= .55+.45*strength
    alpha = opacity[..., None]
    ix = (np.arange(w)+W//2+int(cx)-w//2) % W
    area = result[base:base+h, ix]
    result[base:base+h, ix] = area*(1-alpha)+np.stack((light, np.ones_like(x)), axis=-1)*alpha


for _ in range(70):
    bank(rand(-2048, 2048), rng.integers(4, 25), rand(86, 245), rand(8, 32), .62)

# Leave open sky above the jump. Taller cloud heads frame it on either side.
for params in [
    (-1910, 30, 430, 116), (-1480, 51, 530, 132), (-1040, 83, 238, 56), (-850, 25, 469, 72),
    (-512, 65, 238, 52), (-316, 22, 382, 132), (-128, 50, 94, 15), (19, 83, 101, 19),
    (161, 24, 274, 89), (306, 56, 185, 53), (512, 48, 358, 125), (830, 25, 282, 50),
    (960, 85, 415, 125), (1320, 34, 517, 86), (1640, 65, 162, 84)
]:
    bank(*params)

for _ in range(36):
    bank(rand(-2048, 2048), rng.integers(30, 180), rand(50, 186), rand(7, 28), .63)

# Red holds prelit brightness, alpha holds coverage. The shader supplies the colours.
image = Image.fromarray(np.uint8(result[::-1]*255)).convert('RGBA')
image = image.resize((3584, 252), Image.Resampling.LANCZOS)
image.putalpha(image.getchannel('A').point(lambda p: round(p/17)*17))
image.save(OUTPUT, quality=80, method=6)
