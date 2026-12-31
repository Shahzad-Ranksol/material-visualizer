"""Paint rooms: every painted edge re-decided from the photo (npm run paint:edges [-- scene …]).

The outlines and SAM cuts are right to a pixel or a few, which on a strong paint shows as strips of bare
wall along a curve or as paint on a cushion. In a narrow band along each edge a pixel is explained as so
much wall and so much object from the colours either side of it, and painted by that share. Where wall and
object look alike (a cream sofa, a skirting, a picture's gold frame) or a shadow falls on the wall, the
baked edge stays. Run after a bake, with `scenes:seal`, before `scenes:light`. Idempotent to a pixel's edge.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# Left as baked: things coloured like the wall, and shadows (x0, y0, x1, y1)
KEEP = {
    'paint-kitchen': [(0, 780, 400, 1543), (276, 835, 470, 960), (440, 725, 690, 960), (1255, 390, 1310, 960), (1100, 840, 1310, 960), (485, 370, 800, 475), (1795, 180, 2048, 1543), (118, 0, 300, 1010)],
    'paint-bathroom': [(695, 695, 1300, 1000), (1690, 880, 1930, 1060), (1000, 430, 1255, 855), (1630, 35, 1885, 885), (1335, 1000, 1615, 1345), (1290, 1280, 1345, 1345),
                       # the downlights: traced
                       (665, 15, 735, 55), (1130, 128, 1195, 165), (1115, 215, 1170, 245), (1095, 293, 1145, 318)],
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
# Each room's items; a wall is any but the ceiling
ITEMS = {'paint-kitchen': ['walls', 'window-wall', 'feature-wall', 'ceiling'], 'paint-bathroom': ['walls', 'feature-wall', 'pillar', 'ceiling']}
items_of = lambda scene: ITEMS.get(scene, ['walls', 'feature-wall', 'ceiling'])
walls_of = lambda scene: [i for i in items_of(scene) if i != 'ceiling']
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
    ids = items_of(scene)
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
    for i in walls_of(scene):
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
    for i in items_of(scene):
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


# Lamps coloured like the wall behind them, traced by hand: their edge is the shape's, smooth, not the
# photo's. `fit` slides a smooth outline onto the strongest edge within 2.5 px. `off` (x0, y0, x1, y1): cords,
# frames and other things beside them, left alone; `lines`: cords passing by, kept where darker than the wall. `reach`: how far out the wall is painted whole (0: not at all)
def ellipse(cx, cy, rx, ry):
    t = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    return list(zip(cx + rx * np.cos(t), cy + ry * np.sin(t)))


LAMPS = {'paint-living': [
    dict(fit=True, reach=7, owner=lambda x, y: 'feature-wall', off=[(838, 280, 847, 300)], shapes=[
        [(710.4, 371.4), (717, 361), (729, 350.5), (746, 341.5), (769, 333), (798, 326.2), (831, 322.8), (853, 322.8), (878.5, 326.2), (907, 335), (930, 344), (950, 355), (963, 363.6), (970, 373), (966, 378), (953, 384), (930, 389.5), (901.5, 394.5), (873, 397), (841, 398), (815, 396.7), (786, 394), (757.5, 389.5), (734.5, 384), (720, 379), (712, 374.3)]],
        hard=[[(830, 326), (830, 301), (838, 299.4), (845, 299.4), (852.5, 301), (852.5, 326)]]),
    dict(fit=True, reach=7, owner=lambda x, y: 'ceiling' if y < 291 else 'feature-wall', off=[(1008, 170, 1019, 186)], lines=[(890, 196, 903, 236), (1110, 200, 1122, 233), (1110, 280, 1122, 312), (866, 279, 903, 297)], shapes=[
        [(865.5, 260), (867, 254), (874, 247), (883, 239), (895, 232), (912, 223.5), (935, 216), (960, 210.5), (985, 207), (1002, 205.5), (1025, 205.5), (1050, 208), (1078, 214), (1105, 223), (1123, 231), (1136, 239), (1146, 249), (1150.5, 257), (1151, 262), (1148, 268), (1140, 274), (1128, 279.5), (1112, 284), (1090, 289), (1065, 292), (1040, 295), (1010, 296), (985, 295), (960, 292), (935, 288.5), (910, 283.5), (890, 279), (875, 272), (868, 266)]],
        hard=[[(1002, 209), (1002, 187), (1008, 184.5), (1020, 184.5), (1026, 188), (1026, 209)]]),
    dict(fit=True, reach=7, owner=lambda x, y: 'feature-wall', off=[(1111, 330, 1121, 347), (1230, 430, 1260, 470)], shapes=[
        [(984, 425.5), (987.5, 419), (997, 408), (1011, 397), (1030.5, 386), (1055.5, 376), (1083, 370), (1105.5, 368), (1128, 368), (1153, 371), (1180.5, 379), (1205.5, 390.5), (1228, 404), (1240, 415), (1245, 423.3), (1243, 427.5), (1233, 433), (1214, 440), (1186, 445), (1155.5, 447.8), (1119.5, 449), (1086, 447.8), (1055.5, 445), (1025, 439.5), (1003, 433), (989, 428)]],
        hard=[[(1105.5, 372), (1105.5, 348), (1110, 346), (1122, 346), (1126.7, 348), (1126.7, 372)]]),
    dict(reach=6, owner=lambda x, y: 'walls' if x < 621 else 'feature-wall', off=[], shapes=[], hard=[
        [(628.5, 479.5), (634, 478.7), (645, 479), (651, 480), (654.3, 482), (655.5, 513), (656, 514.5), (652, 516.5), (645, 517.3), (635, 516), (628, 514.5), (626.8, 513.5), (627.5, 503)],
        [(639.5, 515), (643, 515), (643, 520), (639.5, 520)],
        [(635, 519), (646.3, 519), (646.3, 525), (645, 528), (646.5, 532), (645, 536), (646.5, 539), (648, 547), (648, 552), (646.7, 555), (646.7, 569), (645, 569.5), (644, 572.5), (638.5, 572.5), (636, 568.5), (634.8, 568.5), (634.8, 546), (619, 546), (619, 541), (634.5, 540.5), (637, 537), (635, 532), (636.5, 528), (635, 525)],
        ellipse(615.1, 543.7, 5, 15.9)]),
    dict(reach=6, owner=lambda x, y: 'walls', off=[(451.5, 437, 520, 480), (456, 360, 520, 560)], shapes=[], hard=[
        [(442.3, 381.3), (450, 379.8), (500, 379.5), (500, 437), (455, 436.7), (440, 434.5), (437.8, 433), (438.5, 427)],
        [(429, 457.7), (433.5, 458.8), (437, 462), (440, 470), (442, 480), (442, 490), (440, 498.5), (436, 503), (431, 505), (427, 503.5), (424.5, 498), (422.5, 488), (422, 478), (423, 468), (425, 461)],
        [(440, 480.5), (447.5, 481), (450, 479.5), (457, 480), (457, 488), (451, 488), (447, 486), (440, 486)]]),
    dict(reach=0, owner=lambda x, y: 'walls', off=[], shapes=[], hard=[
        [(20, 232), (38, 232), (38, 262), (39, 264), (39, 271), (38, 276), (38, 306), (42, 308), (42, 345), (38, 357), (20, 360)]]),
]}


def cover(size, polys, k=8):
    """Anti-aliased coverage (0-1) of polygons in photo px."""
    w, h = size
    xs, ys = [p[0] for q in polys for p in q], [p[1] for q in polys for p in q]
    x0, y0, x1, y1 = max(0, int(min(xs)) - 2), max(0, int(min(ys)) - 2), min(w, int(max(xs)) + 3), min(h, int(max(ys)) + 3)
    im = Image.new('L', ((x1 - x0) * k, (y1 - y0) * k))
    for q in polys:
        ImageDraw.Draw(im).polygon([((x - x0) * k, (y - y0) * k) for x, y in q], fill=255)
    out = np.zeros((h, w))
    out[y0:y1, x0:x1] = np.asarray(im).reshape(y1 - y0, k, x1 - x0, k).mean((1, 3)) / 255
    return out


def smooth_closed(pts, n=360):
    """A closed curve through the points (Catmull-Rom), n points evenly along it."""
    p = np.array(pts, float)
    t = np.linspace(0, 1, 12, endpoint=False)[:, None]
    a, b, c, d = np.roll(p, 1, 0), p, np.roll(p, -1, 0), np.roll(p, -2, 0)
    q = np.concatenate([0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t**2 + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t**3) for i in range(len(p))])
    s = np.concatenate([[0], np.sqrt((np.diff(np.vstack([q, q[:1]]), axis=0) ** 2).sum(1)).cumsum()])
    q = np.vstack([q, q[:1]])
    u = np.linspace(0, s[-1], n, endpoint=False)
    return np.stack([np.interp(u, s, q[:, 0]), np.interp(u, s, q[:, 1])], 1)


def fit_edge(rgb, pts):
    q = smooth_closed(pts)
    tan = np.roll(q, -2, 0) - np.roll(q, 2, 0)
    nrm = np.stack([tan[:, 1], -tan[:, 0]], 1) / np.sqrt((tan ** 2).sum(1))[:, None]
    def at(p):
        x, y = np.clip(p[:, 0] - 0.5, 0, rgb.shape[1] - 2), np.clip(p[:, 1] - 0.5, 0, rgb.shape[0] - 2)
        i, j = x.astype(int), y.astype(int)
        u, v = (x - i)[:, None], (y - j)[:, None]
        return (rgb[j, i] * (1 - u) + rgb[j, i + 1] * u) * (1 - v) + (rgb[j + 1, i] * (1 - u) + rgb[j + 1, i + 1] * u) * v
    ds = np.arange(-2.5, 2.51, 0.25)
    score = np.stack([np.sqrt(((at(q + nrm * (d + 1)) - at(q + nrm * (d - 1))) ** 2).sum(1)) - 3 * abs(d) for d in ds], 1)
    # A pleat's own edge is one point's; the shade's is its neighbours' too
    k = np.exp(-np.arange(-12, 13) ** 2 / (2 * 5.0 ** 2)); k /= k.sum()
    ring = lambda a: np.stack([np.convolve(np.r_[a[-12:, c], a[:, c], a[:12, c]], k, 'valid') for c in range(a.shape[1])], 1)
    best = ds[ring(score).argmax(1)][:, None]
    return [tuple(p) for p in q + nrm * ring(best)]


def lamps(scene):
    base = f'public/scenes/{scene}/'
    if scene not in LAMPS:
        return
    rgb = np.asarray(Image.open(base + 'photo.jpg').convert('RGB')).astype(np.float64)
    h, w = rgb.shape[:2]
    ids = items_of(scene)
    read = lambda f: np.asarray(Image.open(base + f).convert('L')).astype(np.float64) / 255
    part, occ = {i: read(f'{i}.part0.png') for i in ids}, {i: read(f'{i}.occluder.png') for i in ids}
    for lamp in LAMPS[scene]:
        polys = [fit_edge(rgb, q) for q in lamp['shapes']] + lamp['hard']
        a = cover((w, h), polys)
        band = grow(a > 0, lamp['reach'] + 1) if lamp['reach'] else a > 0
        for x0, y0, x1, y1 in lamp['off']:
            band[int(y0):int(y1), int(x0):int(x1)] &= a[int(y0):int(y1), int(x0):int(x1)] > 0.98
        lum = rgb @ [0.3, 0.59, 0.11]
        for x0, y0, x1, y1 in lamp.get('lines', []):
            side = np.median(np.hstack([lum[y0:y1, x0 - 5:x0], lum[y0:y1, x1:x1 + 5]]))
            dark = np.clip((side - lum[y0:y1, x0:x1]) / (side * 0.4) - 0.15, 0, 1)
            a[y0:y1, x0:x1] = np.maximum(a[y0:y1, x0:x1], dark)
            band[y0:y1, x0:x1] = True
        for y, x in zip(*np.nonzero(band)):
            own = lamp['owner'](x + 0.5, y + 0.5)
            for i in ids:
                if lamp['reach']:
                    part[i][y, x], occ[i][y, x] = (1, a[y, x]) if i == own else (0, 0)
                else:
                    occ[i][y, x] = max(occ[i][y, x], a[y, x])
    for i in ids:
        for f, v in ((f'{i}.part0.png', part[i]), (f'{i}.occluder.png', occ[i])):
            Image.fromarray((v * 255).round().astype('uint8')).convert(Image.open(base + f).mode).save(base + f)
    print(f'{scene}: {len(LAMPS[scene])} lamps drawn')


# The bedroom's media wall: a pale panel printed with brown shapes, which stay as they are (some nearly as
# light as the panel, so traced), as do the TV, its shelf and sound bar and what is seen through the glass lamp
MEDIA = {'paint-bedroom': dict(
    outline=[(0, 0), (14, 0), (19.5, 10), (25, 20), (31, 30), (38, 42), (50, 63), (60, 81), (71, 100), (71, 504), (62, 504), (53, 505), (45, 507.5), (38.5, 510.5), (24, 521), (14, 542.5), (9, 560), (12.5, 575), (26, 595.5), (0, 621)],
    clear=[[(0, 329), (37, 339.5), (37, 367), (40.5, 371), (33.5, 497), (38, 503), (39.5, 511), (24, 518.5), (0, 530.5)],
           [(-9, 340), (-9, 212), (0, 201.5), (4, 200.5), (10, 206), (16, 217), (20, 229), (22.6, 236), (22.6, 340)],
           [(63.8, 371), (70.5, 371.5), (70.5, 387), (67.5, 388.5), (65, 384), (64, 378)],
           [(52.5, 484), (61, 481), (63.5, 488), (63.5, 498), (62, 505), (54, 506), (53.5, 495)]],
    shapes=[[(-6, -6), (0, 2), (4, 7), (7, 14), (8.7, 24), (9, 34), (7.5, 38.5), (0, 39.5), (-6, 39)],
            [(0, 62), (3, 72), (5, 84), (5.8, 100), (6, 120), (6.8, 145), (4, 135), (2, 118), (0, 103), (-3, 82)],
            [(26, 27), (29, 30), (33, 36), (36.5, 43), (38, 52), (37.5, 62), (35, 73), (33, 84), (32, 98), (31, 107), (28, 110.5), (24, 108.5), (21, 101), (20, 88), (20.3, 70), (21, 50), (22.5, 37), (24, 30)],
            [(34, 122), (38, 125.5), (41, 133), (43.5, 145), (44.5, 165), (44.5, 190), (43, 202), (41.5, 204), (37, 199.5), (30, 191), (26.5, 178), (24.5, 160), (22.8, 145), (23.2, 136), (27, 128), (31, 123)],
            [(58, 176), (61, 179), (63.5, 187), (65, 203), (65.2, 225), (65, 250), (63.5, 267), (61.5, 273.5), (59, 274), (56, 270), (54, 258), (53.3, 240), (53.2, 210), (54, 187), (56, 178)],
            [(27, 193), (31, 197), (35, 207), (38, 216), (38.3, 222), (35, 229), (34, 236), (34.3, 250), (36, 270), (37.3, 288), (36.8, 305), (36, 318), (35.5, 340), (22.3, 342), (22.3, 290), (22.3, 234), (22.8, 215), (24, 200)],
            [(37.5, 290), (40, 289.5), (44, 292), (47, 300), (48.2, 315), (47.8, 335), (46, 352), (44.3, 367), (37, 367), (37.6, 340), (37.8, 318)]],
)}


def media(scene):
    if scene not in MEDIA:
        return
    m, base = MEDIA[scene], f'public/scenes/{scene}/'
    im = Image.open(base + 'ceiling.part0.png')
    out = cover(im.size, [m['outline']])
    # The ceiling comes down to the panel
    ceil = np.asarray(im.convert('L')).astype(np.float64) / 255
    ceil[:100, :71] = 1 - out[:100, :71]
    Image.fromarray((ceil * 255).round().astype('uint8')).convert(im.mode).save(base + 'ceiling.part0.png')
    kept = cover(im.size, m['clear'] + [[tuple(p) for p in smooth_closed(q)] for q in m['shapes']])
    for f, v in (('media-wall.part0.png', out), ('media-wall.occluder.png', np.where(out > 0, kept, 0))):
        Image.fromarray((v * 255).round().astype('uint8')).convert(im.mode).save(base + f)
    print(f'{scene}: media wall, {int((out * (1 - kept)).sum())} px painted')


# Things before a wall that a SAM cut took too much or too little of: `bare` is given back to the wall, then
# `solid` shapes are kept whole (item, polygons in photo px)
OBJECTS = {'paint-kitchen': [
    # The pier behind the glass bottle went with it; the tube beside it, the frame and boards on the
    # cabinets, the board on the worktop
    dict(item='window-wall', bare=[[(276, 95), (467, 95), (467, 958), (276, 958)]], solid=[[(348, 842), (361.5, 842), (362, 965), (348, 965)]],
         # clear glass: the wall seen through it
         glass=[[(375.5, 843), (379.5, 843), (380.5, 866), (388.5, 886), (390, 960), (364, 960), (364, 897), (373, 872)]]),
    dict(item='walls', bare=[[(490, 372), (628, 372), (628, 408), (614, 425), (490, 425)], [(1112, 842), (1262, 842), (1262, 900), (1112, 900)]],
         solid=[[(493, 378.3), (613.5, 378.3), (613.5, 471), (493, 471)], [(1119.7, 851), (1222, 851), (1222, 950), (1119.7, 950)]])],
    'paint-bathroom': [
        dict(item='walls', bare=[[(701, 690), (845, 690), (845, 870), (701, 870)]], solid=[]),
        dict(item='feature-wall', bare=[[(1695, 875), (1925, 875), (1925, 1020), (1695, 975)], [(1703, 998), (1728, 994), (1732, 1020), (1712, 1020)]], solid=[])]}
# Twigs, dried flowers, leaves and glass, pixel by pixel: how far each is from the wall behind it, which is
# read from the wall round it. `hue`: by colour (log g/r, b/r), `dark`/`light`: by brightness against the
# wall; each (none below, whole above). `fine`: px over which the wall's own light changes
SPRIGS = {
    'paint-kitchen': [
        # (dense: the wall read only from round it)
        dict(item='walls', dense=True, hue=(0.07, 0.24), dark=(0.12, 0.35), light=(0.2, 0.5), region=[(500, 735), (672, 735), (672, 840), (630, 858), (607, 864), (549, 864), (549, 880), (500, 860)]),
        dict(item='window-wall', fine=20, dark=(0.22, 0.6), region=[(40, 790), (118, 790), (118, 1009), (340, 1009), (372, 1031), (372, 1088), (345, 1108), (330, 1137), (262, 1131), (150, 1140), (40, 1160)]),
        dict(item='window-wall', fine=9, dark=(0.1, 0.35), region=[(279, 890), (345, 890), (345, 958), (279, 958)]),
    ],
    'paint-bathroom': [
        dict(item='walls', fine=16, hue=(0.12, 0.34), light=(0.5, 0.9), region=[(722, 700), (840, 700), (840, 860), (795, 890), (782, 896), (752, 896), (745, 890), (722, 872)]),
        dict(item='walls', fine=10, light=(0.14, 0.45), region=[(704, 754), (722, 754), (722, 872), (703, 850)]),
        dict(item='walls', fine=14, hue=(0.12, 0.34), light=(0.5, 0.9), region=[(1210, 846), (1299, 846), (1299, 919), (1210, 919)]),
        dict(item='feature-wall', fine=9, dark=(0.14, 0.4),
             # the tap behind them, and its white fitting on the wall
             keep=[[(1700, 981), (1725, 976), (1790, 979), (1790, 993), (1725, 988), (1700, 995)], ellipse(1799.5, 984, 9.5, 20)], region=[(1700, 885), (1920, 885), (1920, 1010), (1860, 1050), (1770, 1046), (1712, 1000), (1700, 975)])],
}


def objects(scene):
    base = f'public/scenes/{scene}/'
    # An item with nothing before it is baked without an occluder: an empty one, for its edges
    for i in items_of(scene):
        if not os.path.exists(base + f'{i}.occluder.png'):
            im = Image.open(base + f'{i}.part0.png')
            Image.new('L', im.size).convert(im.mode).save(base + f'{i}.occluder.png')
    for o in OBJECTS.get(scene, []):
        im = Image.open(base + f"{o['item']}.occluder.png")
        a = np.asarray(im.convert('L')).astype(np.float64) / 255
        a = np.maximum(a * (1 - cover(im.size, o['bare'])), cover(im.size, o['solid']) if o['solid'] else 0)
        if 'glass' in o:
            a = np.maximum(a, 0.3 * cover(im.size, o['glass']))
        Image.fromarray((a * 255).round().astype('uint8')).convert(im.mode).save(base + f"{o['item']}.occluder.png")


def sprigs(scene):
    if scene not in SPRIGS:
        return
    base = f'public/scenes/{scene}/'
    rgb = np.maximum(np.asarray(Image.open(base + 'photo.jpg').convert('RGB')).astype(np.float64), 2)
    log = np.log(np.stack([rgb @ [0.3, 0.59, 0.11], rgb[..., 1] / rgb[..., 0], rgb[..., 2] / rgb[..., 0]], 2))
    for s in SPRIGS[scene]:
        part = np.asarray(Image.open(base + f"{s['item']}.part0.png").convert('L')) / 255
        im = Image.open(base + f"{s['item']}.occluder.png")
        occ = np.asarray(im.convert('L')).astype(np.float64) / 255
        region = cover(im.size, [s['region']])
        inside = (region > 0.5) & (part > 0.5)
        share = lambda v, r: np.clip((v - r[0]) / (r[1] - r[0]), 0, 1)
        # The wall first from round the region, then again with the wall seen between the twigs
        sure = ((part > 0.98) & (occ < 0.02) & (region == 0)).astype(np.float64)
        for radii in ((40, 90, 160),) if s.get('dense') else ((40, 90, 160), (s['fine'] * 2, 60, 160), (s['fine'], 40, 160)):
            wall, _ = mean(log, sure, radii)
            d = log - wall
            a = np.zeros(occ.shape)
            if 'hue' in s:
                a = np.maximum(a, share(np.abs(d[..., 1]) + 0.5 * np.abs(d[..., 2]), s['hue']))
            if 'dark' in s:
                a = np.maximum(a, share(-d[..., 0], s['dark']))
            if 'light' in s:
                a = np.maximum(a, share(d[..., 0], s['light']))
            sure = np.where(inside, a < 0.15, sure).astype(np.float64)
        if 'keep' in s:
            a = np.maximum(a, cover(im.size, s['keep']))
        occ = np.where(inside, a, occ)
        Image.fromarray((occ * 255).round().astype('uint8')).convert(im.mode).save(base + f"{s['item']}.occluder.png")
        print(f"{scene}/{s['item']}: sprigs, {int(a[inside].sum())} px kept")


# Two walls of one room clicked and painted apart, one wall to everything above: (item, its right part, the x between)
SPLIT = {'paint-living': ('walls', 'fireplace-wall', 1042)}


# The edge of a mirror's glass where a painted wall is seen in it: (the wall it hangs on, what shows in
# the glass, box in photo px, the box its edge is smoothed in, what is kept as it is, the thin rim caught by the light)
GLASS = {'paint-bathroom': [
    ('walls', ['ceiling'], (1000, 430, 1156, 564), (1000, 430, 1148, 554), [ellipse(1057, 453.5, 9, 5)], None),
    ('feature-wall', ['pillar', 'ceiling'], (1630, 38, 1776, 876), (1630, 38, 1758, 876), [], [(1690, 121), (1700, 106.5), (1710, 94), (1720, 83), (1730, 72), (1740, 62), (1750, 53.5), (1760, 47.5)])]}


def glass(scene):
    base = f'public/scenes/{scene}/'
    for wall, seen, (x0, y0, x1, y1), (ex0, ey0, ex1, ey1), keep, rim in GLASS.get(scene, []):
        ims = {i: Image.open(base + f'{i}.part0.png') for i in [wall, *seen]}
        a = {i: np.asarray(im.convert('L')).astype(np.float64) / 255 for i, im in ims.items()}
        cut = np.s_[y0:y1, x0:x1]
        inside = np.zeros(a[wall].shape)
        inside[cut] = np.clip(sum(a[i] for i in seen), 0, 1)[cut]
        blur = lambda m, r: np.asarray(Image.fromarray((m * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(np.float64) / 255
        # Only where the glass meets the wall it hangs on: that wall runs on under the glass's soft edge
        edge = (blur(inside, 2.5) > 0.02) & (blur(a[wall], 2.5) > 0.02)
        soft = np.clip((blur((inside > 0.5) * 1.0, 1.6) - 0.5) * 2 + 0.5, 0, 1)
        nearest = np.argmax([blur(np.where(inside > 0, a[i], 0), 3) for i in seen], 0)
        box_ = np.zeros(edge.shape, bool)
        # (short of where the glass meets its frame, or shows something unpainted)
        box_[ey0:ey1, ex0:ex1] = True
        edge &= box_ & ((cover((edge.shape[1], edge.shape[0]), keep) if keep else 0) == np.zeros(edge.shape))
        for n, i in enumerate(seen):
            a[i] = np.where(edge, np.where(nearest == n, soft, 0), a[i])
        a[wall] = np.where(edge, soft < 1, a[wall])
        for i, im in ims.items():
            Image.fromarray((a[i] * 255).round().astype('uint8')).convert(im.mode).save(base + f'{i}.part0.png')
        # What is before them there is the rim alone
        k = 8
        line = Image.new('L', (edge.shape[1], edge.shape[0]))
        if rim:
            big = Image.new('L', ((x1 - x0) * k, (y1 - y0) * k))
            ImageDraw.Draw(big).line([((x - x0) * k, (y - y0) * k) for x, y in rim], fill=255, width=int(2.4 * k), joint='curve')
            line.paste(big.resize((x1 - x0, y1 - y0), Image.BOX), (x0, y0))
        for i in [wall, *seen]:
            im = Image.open(base + f'{i}.occluder.png')
            o = np.asarray(im.convert('L'))
            Image.fromarray(np.where(edge, np.asarray(line), o).astype('uint8')).convert(im.mode).save(base + f'{i}.occluder.png')
        print(f'{scene}/{wall}: {int(edge.sum())} px round a mirror smoothed')


def split(scene, apart):
    if scene not in SPLIT:
        return
    left, right, x = SPLIT[scene]
    for kind in ('part0', 'occluder'):
        paths = [f'public/scenes/{scene}/{i}.{kind}.png' for i in (left, right)]
        im = Image.open(paths[0])
        a = np.asarray(im.convert('L')).copy()
        if not apart:
            a = np.maximum(a, np.asarray(Image.open(paths[1]).convert('L')))
        b = a.copy()
        if apart:
            a[:, x:], b[:, :x] = 0, 0
            Image.fromarray(b).convert(im.mode).save(paths[1])
        Image.fromarray(a).convert(im.mode).save(paths[0])


# The living room's fireplace: its shelf and surround, traced by hand; not the opening, the hearth or the candle
FIREPLACE = {'paint-living': dict(
    outline=[(1616, 713.3), (1650, 713.6), (1700, 714.6), (1750, 715.6), (1800, 716.4), (1900, 717.4), (2000, 718.6), (2048, 719.2), (2048, 1254.5), (2000, 1229.5), (1957, 1207), (1953.5, 1200), (1763, 1077), (1702, 1074.5), (1699.5, 1072.5), (1675, 1060), (1649, 1046.3), (1649, 747.5), (1639, 743.2), (1633.5, 742), (1631, 735.5), (1626, 730), (1621, 727.3), (1616, 726.3), (1612, 722.5), (1611, 719), (1612.5, 715.3)],
    clear=[[(1763, 1078), (1763, 900), (1765, 890.5), (1769, 883), (1775, 876.5), (1784, 872), (1795, 869.5), (1808, 868.8), (1820, 869.5), (1835, 872.5), (1852, 878), (1867, 883.5), (1884.3, 892.8), (1899.2, 901.8), (1914.2, 912.8), (1927, 924.7), (1936, 936.6), (1942.9, 949.4), (1947.4, 962.2), (1949, 975), (1949.7, 1000), (1951, 1050), (1952.5, 1100), (1953.2, 1150), (1953.5, 1201)],
           [(1993, 700.7), (2015, 700.7), (2015, 718), (2013, 720.2), (1994.5, 720.2), (1993, 718)]],
    speck=[(1769.6, 695), (1768.8, 700), (1765.6, 704.6), (1760.3, 710), (1755.6, 715), (1772, 715), (1770.3, 711), (1769.6, 705)])}


def fireplace(scene):
    """Drawn under the wall: whole where the wall shares a pixel with it; its own share (`alone`) by a bare wall."""
    if scene not in FIREPLACE:
        return
    base, f = f'public/scenes/{scene}/', FIREPLACE[scene]
    im = Image.open(base + 'fireplace-wall.part0.png')
    read = lambda n: np.asarray(Image.open(base + n).convert('L')).astype(np.float64) / 255
    wall = read('fireplace-wall.part0.png') * (1 - read('fireplace-wall.occluder.png'))
    own = cover(im.size, [f['outline']]) * (1 - cover(im.size, f['clear']))
    # The speck of wall between two jugs, and the wall round the candle but not in its glass: traced
    rgb = np.asarray(Image.open(base + 'photo.jpg').convert('RGB')).astype(np.float64)
    speck = cover(im.size, [f['speck']])
    speck[715:] = 0
    glass = cover(im.size, f['clear'][1:])
    box = (slice(698, 717), slice(1990, 2019))
    wall = np.maximum(wall, speck)
    wall[box] = 1 - glass[box]
    touched = speck > 0
    touched[box] = True
    for n, v in (('part0', wall), ('alone', wall), ('occluder', 0)):
        a = np.where(touched, v, read(f'fireplace-wall.{n}.png'))
        Image.fromarray((a * 255).round().astype('uint8')).convert(im.mode).save(base + f'fireplace-wall.{n}.png')
    # No wall on it but along its edge
    inside = np.asarray(Image.fromarray((own > 0.98).astype('uint8') * 255).filter(ImageFilter.MinFilter(3))) > 0
    wall[inside] = 0
    for n in ('fireplace-wall.part0.png', 'fireplace-wall.alone.png'):
        a = np.where(inside, 0, read(n))
        Image.fromarray((a * 255).round().astype('uint8')).convert(im.mode).save(base + n)
    # Bare stone or wall left between the two along the shelf (as pale as they are; never a vase or the door)
    pale = np.sqrt(((rgb - np.median(rgb[inside], 0)) ** 2).sum(2)) < 60
    gap = grow(own > 0.5, 1) & pale & (wall < 0.98) & (cover(im.size, f['clear']) == 0)
    gap[750:] = False
    # …and the line between wall and shelf, in shadow by the vases: whole wall just above, shelf just below
    up = np.zeros(gap.shape, bool)
    down = up.copy()
    for d in (1, 2):
        up[d:] |= wall[:-d] > 0.9
        down[:-d] |= own[d:] > 0.9
    gap |= up & down & (wall < 0.98) & (np.arange(len(gap))[:, None] < 725)
    for n, a in (('fireplace.alone.png', own * (1 - wall)), ('fireplace.part0.png', np.where(((own > 0.02) & (wall > 0.02)) | gap, 1, own))):
        Image.fromarray((a * 255).round().astype('uint8')).convert(im.mode).save(base + n)


def alone(scene):
    """Each wall as it is painted while the ceiling isn't: at their join only its own share, where the
    wall under a painted ceiling is whole (that edge, a staircase, showed against the bare ceiling)."""
    base = f'public/scenes/{scene}/'
    ceil = np.asarray(Image.open(base + 'ceiling.part0.png').convert('L')).astype(np.float64) / 255
    for i in walls_of(scene) + ([SPLIT[scene][1]] if scene in SPLIT else []):
        im = Image.open(base + f'{i}.part0.png')
        wall = np.asarray(im.convert('L')) / 255 * (1 - ceil)
        Image.fromarray((wall * 255).round().astype('uint8')).convert(im.mode).save(base + f'{i}.alone.png')


only_joins = '--joins' in sys.argv
for s in [a for a in sys.argv[1:] if a != '--joins'] or list(KEEP) + list(ITEMS):
    split(s, False)
    if not only_joins:
        objects(s)
        run(s)
        sprigs(s)
    pinholes(s)
    joins(s)
    lamps(s)
    media(s)
    glass(s)
    split(s, True)
    alone(s)
    fireplace(s)
