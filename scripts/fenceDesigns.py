"""
npm run fences:draw — draws the fencing app's designs (Chevron, Diamond lattice, Peaked herringbone, Peaked
diamond, Two-tone chevron, Wired) onto the
client's picket-fence photo, in code: no image AI. The fence faces the camera square on, so a
design is drawn flat over each run's area between the same posts, with wood grain from a texture
scan (public/textures/, npm run assets:fetch) tinted to the photo's own cedar, and the light of
the photo's pickets (their brightness, row by row, falling toward the ground). Wired takes the
pickets away: the garden behind them is rebuilt from what shows through their gaps, then posts,
a top rail and welded mesh are drawn over it.

Writes, per design, public/scenes/fencing/styles/fence--<id>/patch.webp (the design over the
fence's area, with alpha) and <item>.part0.png (where each run's new fence is), and the entries
for scenes/styles.baked.json to node_modules/.cache/fence-designs.json, which
scripts/fenceDesigns.mjs merges in, with each design's baked light (scenes/intrinsics.json): the
light it was drawn in, so no Marigold run is needed (Marigold read cedar as warm light). Run
after a change to the photo, its fence bake or its light (npm run scenes:light). Deterministic (fixed seeds): a re-run gives the same pictures.
"""
import json
import os
import sys
from datetime import datetime, timezone

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')
W = H = 1600

# The fence's area (photo px): the two runs either side of the path, from just above the
# pickets' rounded tops down to the soil
TOP, BOTTOM = 966, 1301
RUNS = {'left-fence': (0, 758), 'right-fence': (898, 1600)}
# Square posts, 30 px (about 9 cm): one by the gate at each run's end, one a panel's length
# (558 px, about 1.65 m) further out; the rest stand beyond the picture
POST_W = 30
POSTS = {'left-fence': [140, 728], 'right-fence': [898, 1486]}
POST_TOP = 950
# Rails: a capping rail along the top, a bottom rail, and a gravel board down to the soil
TOP_RAIL = (TOP, 984)
BOTTOM_RAIL = (1268, 1284)


def load_rgb(path):
    return np.asarray(Image.open(path).convert('RGB'), dtype=np.float32) / 255.0


def load_mask(path):
    return np.asarray(Image.open(path).convert('L').resize((W, H)), dtype=np.float32) / 255.0


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


photo = load_rgb(os.path.join(PUB, 'scenes/fencing/photo.jpg'))
photo_lin = srgb_to_lin(photo)
baked = json.load(open(os.path.join(ROOT, 'scenes/baked.json')))['fencing']['items']
masks = {item: load_mask(os.path.join(PUB, baked[item]['parts'][0]['mask'].lstrip('/').split('?')[0])) for item in RUNS}
pickets = np.maximum(masks['left-fence'], masks['right-fence'])

# The photo's cedar and its light: the pickets' median colour, and their brightness row by row
# (lit tops, darker toward the soil) relative to it, smoothed
solid = pickets > 0.95
CEDAR = np.median(photo_lin[solid], axis=0)
lum = photo_lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
row_light = np.ones(H, dtype=np.float32)
med = np.median(lum[solid])
for y in range(TOP, BOTTOM + 1):
    v = lum[y][solid[y]]
    if v.size > 50:
        row_light[y] = np.median(v) / med
# fill the rows the pickets don't reach (the domes' tops) and smooth
first = next(y for y in range(TOP, BOTTOM) if row_light[y] != 1)
row_light[TOP:first] = row_light[first]
# peaked designs rise above the pickets: the light there as at their tops
row_light[:TOP] = row_light[TOP]
k = np.exp(-0.5 * (np.arange(-12, 13) / 5.0) ** 2)
k /= k.sum()
row_light[TOP - 20:BOTTOM + 20] = np.convolve(row_light[TOP - 20:BOTTOM + 20], k, mode='same')

# Wood grain: the oak veneer scan's brightness (grain runs down the scan), mean 1
oak = np.asarray(Image.open(os.path.join(PUB, 'textures/white_oak_veneer.jpg')).convert('L'), dtype=np.float32)
# as a deviation in standard units: the scan itself is pale and low in contrast
oak = (oak - oak.mean()) / oak.std()
GRAIN_SCALE = 1.6  # scan px per photo px: about the grain of a sawn board at this distance


def grain(along, across, offset):
    """Grain at board coordinates (px along and across the board), shifted per board."""
    v = ((along * GRAIN_SCALE + offset * 137.0) % oak.shape[0]).astype(np.int32)
    u = ((across * GRAIN_SCALE + offset * 311.0) % oak.shape[1]).astype(np.int32)
    return np.clip(1 + 0.13 * oak[v, u], 0.6, 1.4)


ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def band(lo, hi, x, aa=0.75):
    """1 inside [lo, hi), anti-aliased over about a pixel."""
    return smoothstep(lo - aa, lo + aa, x) * (1 - smoothstep(hi - aa, hi + aa, x))


def run_area(item):
    x0, x1 = RUNS[item]
    return band(x0, x1, xs) * band(TOP, BOTTOM, ys)


def posts_mask(item, top=POST_TOP):
    m = np.zeros((H, W), np.float32)
    for px in POSTS[item]:
        m = np.maximum(m, band(px, px + POST_W, xs) * band(top, BOTTOM, ys))
    return m


def panels(item):
    """The panels between and beyond a run's posts, as (left, right) x ranges."""
    x0, x1 = RUNS[item]
    edges = [x0] + [e for p in POSTS[item] for e in (p, p + POST_W)] + [x1]
    return [(edges[i], edges[i + 1]) for i in range(0, len(edges), 2) if edges[i + 1] - edges[i] > 2]


def timber(albedo_scale, along, across, offset):
    """Linear RGB of timber: the cedar × the grain × a board's own tone."""
    g = grain(along, across, offset)
    return CEDAR[None, None, :] * (albedo_scale * g)[..., None]


def lit(rgb, extra=None):
    light = row_light[:, None] * (extra if extra is not None else 1)
    return rgb * light[..., None]


def board_tone(index, seed):
    rng = np.random.default_rng(seed)
    tones = 1 + 0.09 * rng.standard_normal(4096)
    return tones[np.mod(index.astype(np.int64), 4096)]


def frame(rgb, shade, alpha, item):
    """Posts, capping rail, bottom rail and gravel board over a design; shadows under the rails."""
    x0, x1 = RUNS[item]
    run_x = band(x0, x1, xs)
    # Rails: horizontal grain, a lit top edge and a dark lower edge
    for (lo, hi), tone in ((TOP_RAIL, 1.08), (BOTTOM_RAIL, 0.98), ((BOTTOM_RAIL[1], BOTTOM), 0.82)):
        m = band(lo, hi, ys) * run_x
        wood = timber(np.full((H, W), tone, np.float32), xs, ys, lo)
        edge = 1 + 0.18 * band(lo, lo + 2, ys) - 0.28 * band(hi - 2, hi, ys)
        rgb[:] = rgb * (1 - m[..., None]) + (wood * edge[..., None]) * m[..., None]
        alpha[:] = np.maximum(alpha, m)
        # its shadow on what is below it
        shade *= 1 - 0.35 * m.max() * band(hi, hi + 6, ys) * run_x * (1 - (ys - hi) / 6).clip(0, 1)
    # Posts: vertical grain, a lit left face and a shaded right side, a bevelled cap
    pm = posts_mask(item)
    for px in POSTS[item]:
        m = band(px, px + POST_W, xs) * band(POST_TOP, BOTTOM, ys)
        u = (xs - px) / POST_W
        face = 1.05 - 0.22 * smoothstep(0.62, 0.8, u) + 0.1 * band(px, px + 2, xs)
        cap = band(POST_TOP, POST_TOP + 5, ys) * 0.2
        wood = timber(np.full((H, W), 1.0, np.float32), ys, xs, px) * (face + cap)[..., None]
        rgb[:] = rgb * (1 - m[..., None]) + wood * m[..., None]
    # the rails' shadows fall on the boards, never on the posts standing in front of them
    shade[:] = shade * (1 - pm) + pm
    for px in POSTS[item]:
        # the post's shadow on the panel to its right
        shade *= 1 - 0.25 * band(px + POST_W, px + POST_W + 5, xs) * band(TOP_RAIL[1], BOTTOM, ys)
    alpha[:] = np.maximum(alpha, pm)
    return pm


def finish(rgb, shade, alpha):
    """Light the design like the photo's pickets, darken its foot into the soil, encode sRGB.
    Returns the picture and its light (relative to the pickets' median), for the baked light."""
    soil = 1 - 0.3 * smoothstep(BOTTOM - 26, BOTTOM, ys)
    light = row_light[:, None] * shade * soil
    out = lin_to_srgb(rgb * light[..., None])
    return out, alpha, light


def chevron():
    rgb = np.zeros((H, W, 3), np.float32)
    alpha = np.zeros((H, W), np.float32)
    shade = np.ones((H, W), np.float32)
    BOARD = 30  # board width, px across
    pitch = BOARD * np.sqrt(2)
    item_masks = {}
    for n, item in enumerate(RUNS):
        area = band(TOP_RAIL[1], BOTTOM_RAIL[0], ys)
        for (a, b) in panels(item):
            xc = (a + b) / 2 if b - a > 300 else (b if item == 'left-fence' else a) - (279 if item == 'left-fence' else -279)
            m = band(a, b, xs) * area
            # V boards: y + |x − xc| constant along a board; the halves meet down the middle
            u = ys + np.abs(xs - xc)
            index = np.floor(u / pitch)
            f = u / pitch - index
            side = np.where(xs < xc, 0, 1)
            along = np.where(xs < xc, (xs + ys) / np.sqrt(2), (ys - xs) / np.sqrt(2))
            across = u / np.sqrt(2)
            tone = board_tone(index * 2 + side, 11 + n)
            wood = timber(tone, along, across, index * 2 + side)
            # the shadow line under each board's lower edge, a lit edge on its upper one
            line = 1 - 0.55 * (1 - smoothstep(0.0, 0.07, f)) + 0.08 * band(0.07, 0.12, f, 0.01)
            seam = 1 - 0.45 * band(xc - 1, xc + 1, xs)
            rgb[:] = rgb * (1 - m[..., None]) + (wood * (line * seam)[..., None]) * m[..., None]
            alpha[:] = np.maximum(alpha, m)
        frame(rgb, shade, alpha, item)
        item_masks[item] = np.maximum(run_area(item), posts_mask(item)) * alpha
    out, alpha, light = finish(rgb, shade, alpha)
    return out, alpha, item_masks, light


def diamond():
    rgb = np.zeros((H, W, 3), np.float32)
    alpha = np.zeros((H, W), np.float32)
    shade = np.ones((H, W), np.float32)
    BOARD = 31
    BATTEN = 16
    y0, y1 = TOP_RAIL[1], BOTTOM_RAIL[0]
    item_masks = {}
    for n, item in enumerate(RUNS):
        area = band(y0, y1, ys)
        for (a, b) in panels(item):
            m = band(a, b, xs) * area
            # Tight vertical boards
            index = np.floor((xs - a) / BOARD)
            f = (xs - a) / BOARD - index
            tone = board_tone(index + a, 21 + n)
            boards = timber(tone, ys, xs, index + a)
            boards *= (1 - 0.5 * (1 - smoothstep(0.0, 0.05, f)))[..., None]
            # Diamond battens over them: three diamonds across a full panel, as tall as it; the
            # panel cut by the photo's edge keeps the same spacing from its post
            width = 558 / 3
            anchor = b if (item == 'left-fence' and a == RUNS[item][0]) else a
            s = (xs - anchor) / (width / 2)
            r = (ys - y0) / ((y1 - y0) / 2)
            grad = np.hypot(2 / width, 2 / (y1 - y0))
            layer = boards.copy()
            for sign, lift in ((-1, 0.93), (1, 1.0)):  # one family laid over the other
                g = s + sign * r
                d = np.abs(g - 2 * np.round(g / 2)) / grad  # px to the nearest batten's centre line
                bm = 1 - smoothstep(BATTEN / 2 - 0.75, BATTEN / 2 + 0.75, d)
                # its drop shadow on the boards, down and to the right
                gs = (xs - 3 - anchor) / (width / 2) + sign * (ys - 3 - y0) / ((y1 - y0) / 2)
                ds = np.abs(gs - 2 * np.round(gs / 2)) / grad
                sh = 1 - smoothstep(BATTEN / 2 - 1, BATTEN / 2 + 2, ds)
                layer *= (1 - 0.4 * sh * (1 - bm))[..., None]
                along = ys * 0.5 - sign * xs
                bat = timber(np.full((H, W), 0.82 * lift, np.float32), along, d, 5 + sign)
                edge = 1 + 0.12 * (1 - smoothstep(0, 2, BATTEN / 2 - d))
                layer = layer * (1 - bm[..., None]) + (bat * edge[..., None]) * bm[..., None]
            rgb[:] = rgb * (1 - m[..., None]) + layer * m[..., None]
            alpha[:] = np.maximum(alpha, m)
        frame(rgb, shade, alpha, item)
        item_masks[item] = np.maximum(run_area(item), posts_mask(item)) * alpha
    out, alpha, light = finish(rgb, shade, alpha)
    return out, alpha, item_masks, light


def blur(img, sigma):
    """Separable Gaussian blur (rows, then columns) of an H × W (× C) array."""
    r = int(3 * sigma)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    out = img.astype(np.float32)
    for axis in (0, 1):
        pad = [(0, 0)] * out.ndim
        pad[axis] = (r, r)
        p = np.pad(out, pad, mode='edge')
        acc = np.zeros_like(out)
        for i, w in enumerate(k):
            sl = [slice(None)] * out.ndim
            sl[axis] = slice(i, i + out.shape[axis])
            acc += w * p[tuple(sl)]
        out = acc
    return out


def gravel_board(rgb, alpha, item, tone=0.82):
    """The board along the foot of a run, horizontal grain, a lit top edge."""
    x0, x1 = RUNS[item]
    lo, hi = BOTTOM_RAIL[1], BOTTOM
    m = band(lo, hi, ys) * band(x0, x1, xs)
    wood = timber(np.full((H, W), tone, np.float32), xs, ys, lo)
    edge = 1 + 0.15 * band(lo, lo + 2, ys) - 0.25 * band(hi - 2, hi, ys)
    rgb[:] = rgb * (1 - m[..., None]) + (wood * edge[..., None]) * m[..., None]
    alpha[:] = np.maximum(alpha, m)


def over_garden(out, alpha, light):
    """A design shaped differently at the top (points with valleys between) would leave the old
    pickets' tops showing in its valleys: the garden behind them is rebuilt there (as for Wired),
    and the patch covers them too. The items' masks stay the new fence's own."""
    garden, hole = garden_behind()
    a = alpha[..., None]
    out = out * a + garden * (1 - a)
    return out, np.maximum(alpha, hole.astype(np.float32)), light


def gate_anchor(item):
    """Patterns are laid out from the gate: the end of each run by the path."""
    x0, x1 = RUNS[item]
    return x1 if item == 'left-fence' else x0


def peaked_herringbone():
    """Narrow columns of herringbone, boards rising to a ridge down each column's middle, each
    column cut to a point (the client's reference #8): no posts or rails showing."""
    rgb = np.zeros((H, W, 3), np.float32)
    alpha = np.zeros((H, W), np.float32)
    shade = np.ones((H, W), np.float32)
    CW = 758 / 8  # column width: eight columns on the left run, about 28 cm each
    SHOULDER = 990  # where a column's sloping top meets its sides; the point is CW / 2 above
    BOARD = 22
    pitch = BOARD * np.sqrt(2)
    item_masks = {}
    for n, item in enumerate(RUNS):
        x0, x1 = RUNS[item]
        anchor = gate_anchor(item)
        c = np.floor((xs - anchor) / CW)
        xc = anchor + (c + 0.5) * CW
        dx = xs - xc
        top = SHOULDER - (CW / 2 - np.abs(dx))
        m = band(x0, x1, xs) * smoothstep(top - 0.75, top + 0.75, ys) * (1 - smoothstep(BOTTOM - 0.75, BOTTOM + 0.75, ys))
        u = ys + np.abs(dx)
        index = np.floor(u / pitch)
        f = u / pitch - index
        side = (dx >= 0).astype(np.float32)
        key = c * 4096 + index * 2 + side
        along = np.where(dx < 0, (xs + ys) / np.sqrt(2), (ys - xs) / np.sqrt(2))
        # boards differ more from one another than sawn panels do: each is its own plank
        wood = timber(1 + 2.2 * (board_tone(key, 31 + n) - 1), along, u / np.sqrt(2), key)
        line = 1 - 0.7 * (1 - smoothstep(0.0, 0.1, f)) + 0.12 * band(0.1, 0.18, f, 0.01)
        # each column folds along its ridge (lit left half, shaded right), a dark joint between columns
        fold = np.where(dx < 0, 1.1, 0.78)
        joint = 1 - 0.6 * band(CW / 2 - 1.5, CW / 2 + 1.5, np.abs(dx)) - 0.3 * band(-0.8, 0.8, dx)
        # the sloping tops: a lit edge
        rim = 1 + 0.15 * band(top, top + 2.5, ys)
        rgb[:] = rgb * (1 - m[..., None]) + (wood * (line * fold * joint * rim)[..., None]) * m[..., None]
        alpha[:] = np.maximum(alpha, m)
        gravel_board(rgb, alpha, item)
        item_masks[item] = alpha * band(x0, x1, xs)
    out, alpha, light = over_garden(*finish(rgb, shade, alpha))
    return out, alpha, item_masks, light


def peaked_diamond():
    """Pale vertical boards with dark crossed battens making tall diamonds, the top cut along the
    battens into points (the client's reference #9): no posts showing."""
    rgb = np.zeros((H, W, 3), np.float32)
    alpha = np.zeros((H, W), np.float32)
    shade = np.ones((H, W), np.float32)
    D = 150  # one diamond's width, about 45 cm
    S = 1.3  # the battens' slope (tall diamonds)
    APEX = 905
    BAT = 16
    BOARD = 22
    k = np.sqrt(1 + S * S)
    item_masks = {}
    for n, item in enumerate(RUNS):
        x0, x1 = RUNS[item]
        anchor = gate_anchor(item)
        d = np.abs((xs - anchor) - D * np.round((xs - anchor) / D))
        top = APEX + S * d - BAT / 2 * k
        m = band(x0, x1, xs) * smoothstep(top - 0.75, top + 0.75, ys) * (1 - smoothstep(BOTTOM - 0.75, BOTTOM + 0.75, ys))
        # Boards: pale, tight, upright
        index = np.floor((xs - anchor) / BOARD)
        f = (xs - anchor) / BOARD - index
        layer = timber(board_tone(index, 41 + n) * 1.25, ys, xs, index)
        # pale natural cedar: the photo's cedar with some of its orange taken out
        grey = (layer @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
        layer = layer * 0.7 + grey * 0.3
        layer *= (1 - 0.5 * (1 - smoothstep(0.0, 0.06, f)))[..., None]
        # Battens, one family laid over the other, dark stained, each with its shadow on the boards
        for sign, lift in ((1, 0.92), (-1, 1.0)):
            g = (ys - APEX) / S - sign * (xs - anchor)
            dist = np.abs(g - D * np.round(g / D)) * S / k  # px to the nearest batten's centre line
            bm = 1 - smoothstep(BAT / 2 - 0.75, BAT / 2 + 0.75, dist)
            gs = (ys - 3 - APEX) / S - sign * (xs - 3 - anchor)
            ds = np.abs(gs - D * np.round(gs / D)) * S / k
            sh = 1 - smoothstep(BAT / 2 - 1, BAT / 2 + 2.5, ds)
            layer *= (1 - 0.45 * sh * (1 - bm))[..., None]
            bat = timber(np.full((H, W), 0.26 * lift, np.float32), ys * 0.6 + sign * xs * 0.8, dist, 7 + sign)
            edge = 1 + 0.25 * (1 - smoothstep(0, 2, BAT / 2 - dist))
            layer = layer * (1 - bm[..., None]) + (bat * edge[..., None]) * bm[..., None]
        rgb[:] = rgb * (1 - m[..., None]) + layer * m[..., None]
        alpha[:] = np.maximum(alpha, m)
        gravel_board(rgb, alpha, item, 0.3)
        item_masks[item] = alpha * band(x0, x1, xs)
    out, alpha, light = over_garden(*finish(rgb, shade, alpha))
    return out, alpha, item_masks, light


def two_tone_chevron():
    """V boards pointing down to the middle of each panel, alternating dark and light timber,
    between square posts under a capping rail (the client's reference #11, the far panel)."""
    rgb = np.zeros((H, W, 3), np.float32)
    alpha = np.zeros((H, W), np.float32)
    shade = np.ones((H, W), np.float32)
    BOARD = 26
    pitch = BOARD * np.sqrt(2)
    item_masks = {}
    for n, item in enumerate(RUNS):
        area = band(TOP_RAIL[1], BOTTOM_RAIL[0], ys)
        for (a, b) in panels(item):
            xc = (a + b) / 2 if b - a > 300 else (b - 279 if item == 'left-fence' else a + 279)
            m = band(a, b, xs) * area
            u = ys - np.abs(xs - xc)
            index = np.floor(u / pitch)
            f = u / pitch - index
            side = np.where(xs < xc, 0, 1)
            along = np.where(xs < xc, (ys - xs) / np.sqrt(2), (xs + ys) / np.sqrt(2))
            key = index * 2 + side
            two = np.where(np.mod(index, 2) == 0, 0.36, 1.12)
            wood = timber(board_tone(key, 51 + n) * two, along, u / np.sqrt(2), key)
            line = 1 - 0.5 * (1 - smoothstep(0.0, 0.06, f))
            seam = 1 - 0.45 * band(xc - 1, xc + 1, xs)
            rgb[:] = rgb * (1 - m[..., None]) + (wood * (line * seam)[..., None]) * m[..., None]
            alpha[:] = np.maximum(alpha, m)
        frame(rgb, shade, alpha, item)
        item_masks[item] = np.maximum(run_area(item), posts_mask(item)) * alpha
    out, alpha, light = finish(rgb, shade, alpha)
    return out, alpha, item_masks, light


def garden_behind():
    """The photo with the pickets taken away. Behind them is the gravel bed with its plants, seen
    only through the gaps: its colour is filled in from the gaps around (a blur of the known
    pixels only, wide enough to bridge a picket and the rail), and its fine texture is gravel-like
    grain as strong as the gaps' own, so the fill doesn't read as a smear behind the mesh."""
    hole = np.zeros((H, W), bool)
    for item in RUNS:
        m = masks[item] > 0.02
        hole |= np.maximum.reduce([np.roll(m, d, axis=1) for d in (-1, 0, 1)])
    hole[:TOP - 4] = False
    y0, y1 = TOP - 40, BOTTOM + 8
    crop = photo[y0:y1]
    known = (~hole[y0:y1]).astype(np.float32)
    # colour: known pixels blurred, normalised by how much of the blur was known
    num = blur(crop * known[..., None], 9)
    den = blur(known, 9)[..., None]
    smooth = num / np.maximum(den, 1e-3)
    wide = blur(crop * known[..., None], 24) / np.maximum(blur(known, 24)[..., None], 1e-3)
    fill = np.where(den > 0.08, smooth, wide)
    # texture: the gaps' own fine detail, its strength by place
    detail = crop - blur(crop, 2)
    strength = np.sqrt(blur((detail ** 2).mean(axis=2) * known, 10) / np.maximum(blur(known, 10), 1e-3))
    rng = np.random.default_rng(7)
    noise = rng.standard_normal((y1 - y0, W)).astype(np.float32)
    noise = blur(noise, 0.9)
    noise /= noise.std()
    tint = rng.standard_normal((y1 - y0, W, 3)).astype(np.float32) * 0.25
    grain_rgb = (noise[..., None] + tint) * strength[..., None] * 0.9
    out = photo.copy()
    region = hole[y0:y1]
    out[y0:y1][region] = np.clip(fill + grain_rgb, 0, 1)[region]
    return out, hole


def wired():
    garden, hole = garden_behind()
    rgb_s = garden.copy()
    alpha = np.zeros((H, W), np.float32)
    alpha[hole] = 1
    # Timber posts and a slim top rail, in linear light
    rgb = srgb_to_lin(rgb_s)
    shade = np.ones((H, W), np.float32)
    item_masks = {}
    RAIL = (TOP, TOP + 16)
    for n, item in enumerate(RUNS):
        x0, x1 = RUNS[item]
        run_x = band(x0, x1, xs)
        # Welded mesh, 50 × 100 mm (17 × 34 px), galvanised: thin silver wires with a lit side
        mesh_y = band(RAIL[1], BOTTOM - 4, ys) * run_x
        fx = np.abs(((xs - x0) / 17.0) - np.round((xs - x0) / 17.0)) * 17.0
        fy = np.abs(((ys - RAIL[1]) / 34.0) - np.round((ys - RAIL[1]) / 34.0)) * 34.0
        wire = np.maximum(1 - smoothstep(0.35, 1.1, fx), 1 - smoothstep(0.35, 1.1, fy)) * mesh_y * 0.92
        steel = srgb_to_lin(np.array([0.74, 0.75, 0.74], np.float32))
        glint = 1 + 0.25 * (np.sin(ys * 0.21 + xs * 0.05) > 0.6)
        wire_rgb = steel[None, None, :] * (row_light[:, None] * glint)[..., None]
        rgb = rgb * (1 - wire[..., None]) + wire_rgb * wire[..., None]
        # its faint shadow on the gravel
        rgb *= (1 - 0.12 * np.roll(np.roll(wire, 2, 0), 2, 1))[..., None]
        alpha = np.maximum(alpha, wire)
        # Top rail
        m = band(*RAIL, ys) * run_x
        wood = timber(np.full((H, W), 1.06, np.float32), xs, ys, 3 + n) * row_light[:, None, None]
        edge = 1 + 0.18 * band(RAIL[0], RAIL[0] + 2, ys) - 0.3 * band(RAIL[1] - 2, RAIL[1], ys)
        rgb = rgb * (1 - m[..., None]) + (wood * edge[..., None]) * m[..., None]
        alpha = np.maximum(alpha, m)
        # Posts
        for px in POSTS[item]:
            pm = band(px, px + POST_W, xs) * band(POST_TOP, BOTTOM, ys)
            u = (xs - px) / POST_W
            face = 1.05 - 0.22 * smoothstep(0.62, 0.8, u) + 0.1 * band(px, px + 2, xs) + 0.2 * band(POST_TOP, POST_TOP + 5, ys)
            wood = timber(np.full((H, W), 1.0, np.float32), ys, xs, px) * (face * row_light[:, None])[..., None]
            rgb = rgb * (1 - pm[..., None]) + wood * pm[..., None]
            alpha = np.maximum(alpha, pm)
        timber_m = np.maximum(np.maximum(wire, m), posts_mask(item))
        item_masks[item] = timber_m * run_x
    soil = 1 - 0.25 * smoothstep(BOTTOM - 20, BOTTOM, ys) * (alpha > 0)
    out = lin_to_srgb(rgb * soil[..., None])
    light = row_light[:, None] * soil
    # outside the design the photo stays as it is
    return out, alpha, item_masks, light


DESIGNS = {
    'chevron': (chevron, 'Drawn in code (scripts/fenceDesigns.py): V boards at 45° between square posts, capping and bottom rails, in the photo\'s cedar and light'),
    'diamond': (diamond, 'Drawn in code (scripts/fenceDesigns.py): tight vertical boards with crossed diagonal battens, three diamonds a panel, between square posts'),
    'peaked-herringbone': (peaked_herringbone, 'Drawn in code (scripts/fenceDesigns.py): narrow herringbone columns, each cut to a point, boards rising to a ridge down the middle'),
    'peaked-diamond': (peaked_diamond, 'Drawn in code (scripts/fenceDesigns.py): pale vertical boards with dark crossed battens in tall diamonds, the top cut along the battens into points'),
    'two-tone-chevron': (two_tone_chevron, 'Drawn in code (scripts/fenceDesigns.py): V boards pointing down, alternating dark and light timber, between square posts under a capping rail'),
    'wired': (wired, 'Drawn in code (scripts/fenceDesigns.py): the pickets taken away (the garden rebuilt from their gaps), timber posts, a top rail and 50 × 100 mm welded mesh'),
}

wanted = sys.argv[1:] or list(DESIGNS)
# from above the peaked designs' points down to the soil
RECT_TOP = 880
RECT = {'x': 0, 'y': RECT_TOP, 'w': W, 'h': BOTTOM + 3 - RECT_TOP}
version = format(int(datetime.now(timezone.utc).timestamp()), 'x')
entries = {}
light_entries = {}
# The base fence's baked light (neutral, scenes:light) at the pickets: its median level and reflection
intrinsics = json.load(open(os.path.join(ROOT, 'scenes/intrinsics.json')))['fencing']
SHADING_SCALE = intrinsics['shadingScale']
base_shading = srgb_to_lin(load_rgb(os.path.join(PUB, intrinsics['shading'].lstrip('/')))) / SHADING_SCALE
base_reflection = srgb_to_lin(load_rgb(os.path.join(PUB, intrinsics['reflection'].lstrip('/'))))
FENCE_SHADING = float(np.median((base_shading @ np.array([0.2126, 0.7152, 0.0722], np.float32))[solid]))
FENCE_REFLECTION = float(np.median(base_reflection[..., 1][solid]))
for design in wanted:
    draw, prompt = DESIGNS[design]
    out, alpha, item_masks, light = draw()
    key = f'fence--{design}'
    d = os.path.join(PUB, 'scenes/fencing/styles', key)
    os.makedirs(d, exist_ok=True)
    y0, y1 = RECT['y'], RECT['y'] + RECT['h']
    rgba = np.dstack([out[y0:y1], alpha[y0:y1]])
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(d, 'patch.webp'), quality=92, method=6)
    # Its light, as the bake would store it (scenes/intrinsics.json): grey, the base fence's own
    # level × the light the design was drawn in; the base fence's reflection
    a8 = (np.clip(alpha[y0:y1], 0, 1) * 255 + 0.5).astype(np.uint8)
    shading = np.clip(FENCE_SHADING * light[y0:y1] * SHADING_SCALE, 0, 1)
    sh8 = (lin_to_srgb(shading) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(np.dstack([sh8, sh8, sh8, a8]), 'RGBA').save(os.path.join(d, 'shading.png'))
    rf8 = np.full(a8.shape, int(round(float(lin_to_srgb(np.float32(FENCE_REFLECTION))) * 255)), np.uint8)
    Image.fromarray(np.dstack([rf8, rf8, rf8, a8]), 'RGBA').save(os.path.join(d, 'reflection.png'))
    light_entries[key] = {'reflection': f'/scenes/fencing/styles/{key}/reflection.png', 'shading': f'/scenes/fencing/styles/{key}/shading.png'}
    items = {}
    for item, m in item_masks.items():
        name = f'{item}.part0.png'
        Image.fromarray((np.clip(m, 0, 1) * 255 + 0.5).astype(np.uint8), 'L').save(os.path.join(d, name))
        items[item] = {
            'parts': [{'mask': f'/scenes/fencing/styles/{key}/{name}', 'plane': baked[item]['parts'][0]['plane']}],
            'occluder': None,
            'confidence': 1,
            'edited': False,
            'bakedAt': datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        }
    entries[key] = {
        'rect': RECT,
        'patch': f'/scenes/fencing/styles/{key}/patch.webp?v={version}',
        'provider': 'code',
        'prompt': prompt,
        'createdAt': datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
        'items': items,
    }
    print(f'{key}: drawn')

cache = os.path.join(ROOT, 'node_modules/.cache')
os.makedirs(cache, exist_ok=True)
json.dump({'styles': entries, 'light': light_entries}, open(os.path.join(cache, 'fence-designs.json'), 'w'))
