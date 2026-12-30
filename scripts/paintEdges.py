"""Paint rooms: every painted edge re-decided from the photo (npm run paint:edges [-- scene …]).

The outlines and SAM cuts are right to a pixel or a few, which on a strong paint shows as strips of bare
wall along a curve or as paint on a cushion. In a narrow band along each edge a pixel is explained as so
much wall and so much object from the colours either side of it, and painted by that share. Where wall and
object look alike (a cream sofa, a skirting, a picture's gold frame) or a shadow falls on the wall, the
baked edge stays. Run after a bake, with `scenes:seal`, before `scenes:light`. Idempotent to a pixel's edge.
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# Left as baked: things coloured like the wall, and shadows (x0, y0, x1, y1)
KEEP = {
    'paint-living': [(672, 432, 878, 756), (1228, 432, 1440, 756), (1640, 735, 1670, 1010), (1600, 708, 2048, 735), (398, 975, 460, 1020),
                     (1852, 340, 1940, 660), (0, 1100, 80, 1160), (1755, 640, 1880, 735),
                     # pleated shades, brass sconces, the shaded reveal of the far door
                     (700, 296, 985, 405), (855, 180, 1165, 300), (975, 340, 1250, 455), (0, 110, 80, 395), (415, 375, 458, 520), (605, 470, 662, 580), (748, 797, 835, 815), (905, 440, 1060, 600)],
    'paint-bedroom': [(0, 0, 78, 640), (74, 205, 308, 580), (215, 590, 470, 640), (1225, 700, 1445, 800), (690, 35, 740, 75), (180, 82, 214, 102), (456, 124, 490, 144), (674, 152, 704, 170),
                      # the glass globes: lit, their rims are the wall's colour
                      (1192, 455, 1296, 548), (804, 427, 864, 482), (538, 480, 580, 532), (720, 460, 780, 476)],
}
# Never wall, whatever a coarse outline says: polygons (item, points)
CLEAR = {'paint-living': [('feature-wall', [(900, 806), (960, 806), (960, 885), (900, 885)])]}
# Cords and rods, 2-3 px of dark before the wall (the pale lines beside them are the photo's sharpening):
# only what is darker than the wall either side stays (x0, y0, x1, y1)
LINES = {
    'paint-living': [(836, 0, 848, 245), (891, 0, 903, 222), (1009, 0, 1021, 178), (1110, 0, 1122, 227)],
    'paint-bedroom': [(706, 60, 723, 208)],
}
GROW, CUT = 6, 5  # px: how far bare wall may be painted, how far a leak may be taken back


def box(a, k):
    p = np.pad(a.astype(np.float64), ((k + 1, k), (k + 1, k))).cumsum(0).cumsum(1)
    n = 2 * k + 1
    return p[n:, n:] - p[:-n, n:] - p[n:, :-n] + p[:-n, :-n]


def grow(m, k):
    im = Image.fromarray(m.astype('uint8') * 255)
    for _ in range(k):
        im = im.filter(ImageFilter.MaxFilter(3))
    return np.asarray(im) > 127


def mean(rgb, w, radii):
    out = np.zeros_like(rgb)
    have = np.zeros(w.shape, bool)
    for r in radii:
        n = box(w, r)
        ok = (n > 1.5) & ~have
        for c in range(3):
            out[..., c][ok] = (box(rgb[..., c] * w, r)[ok] / n[ok])
        have |= ok
    return out, have


def run(scene):
    base = f'public/scenes/{scene}/'
    rgb = np.asarray(Image.open(base + 'photo.jpg').convert('RGB')).astype(np.float64)
    ids = ['walls', 'feature-wall', 'ceiling']
    read = lambda f: np.asarray(Image.open(base + f).convert('L')).astype(np.float64) / 255
    part = {i: read(f'{i}.part0.png') for i in ids}
    occ = {i: read(f'{i}.occluder.png') for i in ids}
    for item, poly in CLEAR.get(scene, []):
        m = Image.new('L', rgb.shape[1::-1])
        ImageDraw.Draw(m).polygon(poly, fill=255)
        part[item][np.asarray(m) > 0] = 0
    eff = {i: part[i] * (1 - occ[i]) for i in ids}
    tot = np.minimum(1, sum(eff.values()))
    on = tot > 0.5
    keep = np.zeros(on.shape, bool)
    for x0, y0, x1, y1 in KEEP.get(scene, []):
        keep[y0:y1, x0:x1] = True
    core = ~grow(~on, 5)
    wall, hw = mean(rgb, core.astype(float), (7, 14, 30))
    # The object's colour: unpainted pixels near the edge, the more the further they are from the wall's
    off = np.sqrt(((rgb - wall) ** 2).sum(2))
    weight = np.where(~grow(on, 1), np.clip((off - 25) / 60, 0, 1) ** 2, 0)
    obj, ho = mean(rgb, weight, (3, 5, 8))
    d = wall - obj
    sep = np.sqrt((d ** 2).sum(2))
    share = np.clip((((rgb - obj) * d).sum(2) / np.maximum(sep, 1) ** 2 - 0.08) / 0.84, 0, 1)
    trust = np.clip((sep - 45) / 25, 0, 1) * (hw & ho & ~keep)
    near_in, near_out = grow(~on, CUT) & on, grow(on, GROW) & ~on
    # Bare wall is only wall when it joins the painted wall through wall
    reach = on.copy()
    ok = on | (near_out & (share > 0.45))
    for _ in range(GROW + 2):
        reach = grow(reach, 1) & ok
    rim = grow(reach, 1) & near_out
    # A darker wall is a shadow on it, not the object: paint keeps it
    lum = rgb @ [0.3, 0.59, 0.11]
    lw = np.maximum(wall @ [0.3, 0.59, 0.11], 1)
    unit = rgb / np.maximum(lum, 1)[..., None] - wall / lw[..., None]
    shadow = (np.sqrt((unit ** 2).sum(2)) < 0.16) & (lum / lw > 0.45) & on
    new = tot.copy()
    m = near_in & ~shadow
    new[m] = np.minimum(tot, share)[m]
    m = near_out & (reach | rim)
    new[m] = np.maximum(tot, share)[m]
    new = tot * (1 - trust) + new * trust
    for x0, y0, x1, y1 in LINES.get(scene, []):
        side = np.median(np.hstack([lum[y0:y1, x0 - 5:x0], lum[y0:y1, x1:x1 + 5]]), 1)[:, None]
        new[y0:y1, x0:x1] = 1 - np.clip((side - lum[y0:y1, x0:x1]) / (side * 0.55) - 0.08, 0, 1)
    changed = np.abs(new - tot) > 0.02
    # Each changed pixel goes to the item whose wall it touches
    best = np.stack([box((eff[i] > 0.5) * 1.0, 8) for i in ids]).argmax(0)
    for k, i in enumerate(ids):
        mine = changed & (best == k)
        part[i][mine] = 1
        occ[i][mine] = 1 - new[mine]
        part[i][changed & (best != k)] = 0
        for name, a in ((f'{i}.part0.png', part[i]), (f'{i}.occluder.png', occ[i])):
            mode = Image.open(base + name).mode
            Image.fromarray((a * 255).round().astype('uint8')).convert(mode).save(base + name)
    print(f'{scene}: {int((changed & (new > tot)).sum())} px of bare wall painted, {int((changed & (new < tot)).sum())} px of leaks taken back')


# The far door's left side: a straight edge the share scattered along (item, y0, y1, {x: most paint})
SIDES = {'paint-living': [('feature-wall', 600, 800, {912: 0.5, 913: 0, 914: 0})]}


def joins(scene):
    """Where the ceiling meets a wall the pixel is shared: the wall whole, the ceiling (drawn over it)
    by its share. Both whole drew the join as a staircase. And the straight sides above."""
    base = f'public/scenes/{scene}/'
    read = lambda f: np.asarray(Image.open(base + f).convert('L')).astype(np.float64) / 255
    def write(f, a):
        Image.fromarray((a * 255).round().astype('uint8')).convert(Image.open(base + f).mode).save(base + f)
    ceil, n = read('ceiling.part0.png'), 0
    for i in ('walls', 'feature-wall'):
        wall = read(f'{i}.part0.png')
        both = (ceil > 0.98) & (wall > 0.02) & (wall < 0.98)
        ceil[both] = 1 - wall[both]
        wall[both] = 1
        n += int(both.sum())
        for item, y0, y1, cols in SIDES.get(scene, []):
            if item == i:
                for x, most in cols.items():
                    wall[y0:y1, x] = np.minimum(wall[y0:y1, x], most)
        write(f'{i}.part0.png', wall)
    write('ceiling.part0.png', ceil)
    print(f'{scene}: {n} px along the ceiling shared')


def pinholes(scene):
    """Single half-painted pixels left where a coarser outline ran: wall-coloured, whole paint either side."""
    base = f'public/scenes/{scene}/'
    rgb = np.asarray(Image.open(base + 'photo.jpg').convert('RGB')).astype(np.float64)
    read = lambda f: np.asarray(Image.open(base + f).convert('L')).astype(np.float64) / 255
    for i in ('walls', 'feature-wall', 'ceiling'):
        part, occ = read(f'{i}.part0.png'), read(f'{i}.occluder.png')
        n = 0
        for _ in range(3):
            eff = part * (1 - occ)
            whole = np.pad(eff > 0.98, 1)
            at = lambda dy, dx: whole[1 + dy:whole.shape[0] - 1 + dy, 1 + dx:whole.shape[1] - 1 + dx]
            between = (at(0, 1) & at(0, -1)) | (at(1, 0) & at(-1, 0)) | (at(1, 1) & at(-1, -1)) | (at(1, -1) & at(-1, 1))
            wall, have = mean(rgb, (eff > 0.98).astype(float), (3,))
            hole = (eff < 0.98) & between & have & (np.sqrt(((rgb - wall) ** 2).sum(2)) < 28)
            part[hole], occ[hole] = 1, 0
            n += int(hole.sum())
        for f, a in ((f'{i}.part0.png', part), (f'{i}.occluder.png', occ)):
            Image.fromarray((a * 255).round().astype('uint8')).convert(Image.open(base + f).mode).save(base + f)
        print(f'{scene}/{i}: {n} pinholes filled')


only_joins = '--joins' in sys.argv
for s in [a for a in sys.argv[1:] if a != '--joins'] or list(KEEP):
    if not only_joins:
        run(s)
    pinholes(s)
    joins(s)
