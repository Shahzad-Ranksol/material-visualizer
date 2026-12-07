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

# The photo's grain on the pickets: the luminance left after a slight blur, its spread (sRGB)
_ph_l = photo @ np.array([0.2126, 0.7152, 0.0722], np.float32)
_det = _ph_l - (np.roll(_ph_l, 1, 0) + np.roll(_ph_l, -1, 0) + np.roll(_ph_l, 1, 1) + np.roll(_ph_l, -1, 1) + 4 * _ph_l) / 8
PHOTO_NOISE = float(np.median(np.abs(_det[solid])) * 1.4826)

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


# Real boards: the client's own pickets. Each picket below the rail, as photographed, is cut out as
# a strip (its wood, grain, knots and colour, the scene's light divided out) and its shape across
# (lit left edge, shaded right edge, averaged over every picket) kept apart as relief. A design's
# boards, rails, posts and battens are cut from these strips, laid along the board at photo scale
STRIP_TOP, STRIP_BOTTOM = 1022, 1284
STRIP_W = 24
_strips = None


def strips():
    """(strips N × length × STRIP_W × 3 linear albedo, relief profile STRIP_W) from the photo's pickets."""
    global _strips
    if _strips is None:
        cols = (pickets[STRIP_TOP:STRIP_BOTTOM] > 0.97).mean(0) > 0.97
        runs, x = [], 0
        while x < W:
            if cols[x]:
                s = x
                while x < W and cols[x]:
                    x += 1
                if x - s >= 18:
                    runs.append((s, x))
            x += 1
        field = scene_light()[STRIP_TOP:STRIP_BOTTOM]
        out, profiles = [], []
        lum3 = np.array([0.2126, 0.7152, 0.0722], np.float32)
        for a, b in runs:
            s = photo_lin[STRIP_TOP:STRIP_BOTTOM, a:b] / field[:, a:b, None]
            # what light is left along the picket (a plant's shadow across it, the ground's
            # darkening at its foot) out: its brightness along its length, smoothed, divided away
            along = (s @ lum3).mean(1)
            k = np.exp(-0.5 * (np.arange(-30, 31) / 12.0) ** 2)
            k /= k.sum()
            smooth = np.convolve(np.pad(along, 30, mode='edge'), k, mode='valid')
            s = s / (smooth / smooth.mean())[:, None, None]
            u = np.linspace(0, b - a - 1, STRIP_W)
            s = np.stack([np.stack([np.interp(u, np.arange(b - a), s[r, :, c]) for c in range(3)], -1) for r in range(s.shape[0])])
            out.append(s)
            profiles.append((s @ np.array([0.2126, 0.7152, 0.0722], np.float32)).mean(0))
        prof = np.mean([p / p.mean() for p in profiles], 0).astype(np.float32)
        arr = np.stack(out).astype(np.float32) / prof[None, None, :, None]
        # pickets differ from one another in light as well as wood (one in a plant's shade): of
        # each strip's difference from the others, a third stays
        means = (arr @ lum3).mean(axis=(1, 2))
        arr *= ((1 + (means / means.mean() - 1) / 3) / (means / means.mean()))[:, None, None, None]
        # each strip's own colour kept; their overall level the pickets' median (the photo's cedar)
        arr *= CEDAR / np.median(arr.reshape(-1, 3), axis=0)
        _strips = (arr, prof)
    return _strips


def wood(scale, along, frac, key):
    """Linear albedo of a board cut from a picket strip: `key` picks the strip (and where along it
    the cut starts), `along` is px along the board, `frac` 0–1 across it. Strips are mirrored end
    to end, so a board longer than a picket runs on without a seam."""
    arr, _ = strips()
    n, length = arr.shape[0], arr.shape[1]
    k = np.mod(np.asarray(key).astype(np.int64) * 7 + 3, n)
    t = np.mod(along + np.mod(np.asarray(key).astype(np.int64) * 61, 2 * length), 2 * length)
    i = np.where(t < length, t, 2 * length - 1 - t).astype(np.int64).clip(0, length - 1)
    j = (np.clip(frac, 0, 1) * (STRIP_W - 1) + 0.5).astype(np.int64)
    k, i, j = np.broadcast_arrays(k, i, j)
    return arr[k, i, j] * np.asarray(scale, np.float32)[..., None]


def shape(frac):
    """A board's relief across it (the pickets' own): lit left edge, shaded right edge."""
    _, prof = strips()
    return np.interp(np.clip(frac, 0, 1) * (STRIP_W - 1), np.arange(STRIP_W), prof).astype(np.float32)


def board_tone(index, seed):
    rng = np.random.default_rng(seed)
    tones = 1 + 0.05 * rng.standard_normal(4096)
    return tones[np.mod(index.astype(np.int64), 4096)]


def run_band(item):
    """A run's extent across, carried past the photo's edge so the edge itself is solid."""
    x0, x1 = RUNS[item]
    return band(x0 - (30 if x0 <= 0 else 0), x1 + (30 if x1 >= W else 0), xs)


class Canvas:
    """A design is painted piece by piece, each over what is behind it. Each piece brings its
    albedo (the timber's colour and grain: what a new finish replaces) and its relief (the light
    its shape gets: gaps between boards, a board's rounded edges, a post's shaded side: what stays
    under any finish). Coverage is accumulated, so two pieces meeting edge to edge (a rail on a
    panel) are solid where they meet, not each half there. Cast shadows (a rail's on the boards
    below it) fall on what is already painted; a piece painted later, in front, is out of them."""

    def __init__(self):
        self.rgb = np.zeros((H, W, 3), np.float32)
        self.rel = np.zeros((H, W), np.float32)
        self.acc = np.zeros((H, W), np.float32)
        self.cast = np.ones((H, W), np.float32)

    def paint(self, m, albedo, relief=1.0):
        m3 = m[..., None]
        self.rgb = self.rgb * (1 - m3) + albedo * m3
        self.rel = self.rel * (1 - m) + relief * m
        self.acc = self.acc * (1 - m) + m
        self.cast = self.cast * (1 - m) + m

    def shadow(self, s):
        self.cast *= s

    def result(self):
        a = np.maximum(self.acc, 1e-4)
        return self.rgb / a[..., None], self.rel / a * self.cast


# The camera stands on the path's axis, about a fence's width back: a post off to one side shows a
# sliver of its side facing the axis (the part standing proud of the boards), wider further out
CAMERA_X = 800
FOCAL = 1700


def post_side(px):
    """(x0, x1) of the side face a post shows, toward the camera's axis, or None."""
    proud = POST_W * 0.55  # how far a 90 mm post stands in front of the boards, in px
    if px + POST_W < CAMERA_X:
        w = proud * (CAMERA_X - (px + POST_W)) / FOCAL
        return (px + POST_W, px + POST_W + w) if w > 0.6 else None
    w = proud * (px - CAMERA_X) / FOCAL
    return (px - w, px) if w > 0.6 else None


def frame(cv, item):
    """Posts, capping rail, bottom rail and gravel board over a design; shadows under the rails."""
    run_x = run_band(item)
    # Rails: horizontal boards; lit along the top, in shadow along the bottom
    for (lo, hi), tone in ((TOP_RAIL, 1.06), (BOTTOM_RAIL, 0.98), ((BOTTOM_RAIL[1], BOTTOM), 0.85)):
        m = band(lo, hi, ys) * run_x
        frac = (ys - lo) / (hi - lo)
        relief = (1 + 0.2 * band(lo, lo + 2, ys) - 0.35 * band(hi - 2, hi, ys)) * shape(1 - frac)
        cv.paint(m, wood(np.full((H, W), tone, np.float32), xs, frac, lo), relief)
        # its shadow on what is below it
        cv.shadow(1 - 0.4 * run_x * band(hi, hi + 7, ys) * (1 - (ys - hi) / 7).clip(0, 1))
    # Posts, in front: a post-sized board, lit face, shaded side toward the camera's axis, a cap
    for px in POSTS[item]:
        m = band(px, px + POST_W, xs) * band(POST_TOP, BOTTOM, ys)
        frac = (xs - px) / POST_W
        relief = shape(frac) * (1.04 + 0.22 * band(POST_TOP, POST_TOP + 5, ys))
        cv.paint(m, wood(np.ones((H, W), np.float32), ys, frac, px + 7), relief)
        side = post_side(px)
        if side:
            sm = band(side[0], side[1], xs, 0.5) * band(POST_TOP + 2, BOTTOM, ys)
            cv.paint(sm, wood(np.full((H, W), 0.95, np.float32), ys, (xs - side[0]) / max(side[1] - side[0], 1), px + 11), 0.62)
    for px in POSTS[item]:
        # the post's shadow on the boards beside it, on the side away from the light (right)
        x0 = px + POST_W
        cv.shadow(1 - 0.3 * band(x0, x0 + 6, xs) * band(TOP_RAIL[1], BOTTOM, ys) * (1 - (xs - x0) / 6).clip(0, 1))


def gravel_board(cv, item, tone=0.85):
    """The board along the foot of a run, horizontal, a lit top edge."""
    lo, hi = BOTTOM_RAIL[1], BOTTOM
    m = band(lo, hi, ys) * run_band(item)
    frac = (ys - lo) / (hi - lo)
    relief = (1 + 0.18 * band(lo, lo + 2, ys) - 0.3 * band(hi - 2, hi, ys)) * shape(1 - frac)
    cv.paint(m, wood(np.full((H, W), tone, np.float32), xs, frac, lo), relief)
    cv.shadow(1 - 0.35 * m.max() * band(lo - 5, lo, ys) * run_band(item) * ((ys - lo + 5) / 5).clip(0, 1))


def framed_silhouette(item):
    """A framed design's outline: the run from the capping rail's top to the soil, and its posts."""
    sil = run_band(item) * band(TOP, BOTTOM, ys)
    for px in POSTS[item]:
        sil = np.maximum(sil, band(px, px + POST_W, xs) * band(POST_TOP, BOTTOM, ys))
        side = post_side(px)
        if side:
            sil = np.maximum(sil, band(side[0], side[1], xs, 0.5) * band(POST_TOP + 2, BOTTOM, ys))
    return sil


def gate_anchor(item):
    """Patterns are laid out from the gate: the end of each run by the path."""
    x0, x1 = RUNS[item]
    return x1 if item == 'left-fence' else x0


def panel_centre(item, a, b):
    """Where a panel's V meets: its middle, or for the panel cut by the photo's edge, where the
    middle of a full panel from its post would be."""
    if b - a > 300:
        return (a + b) / 2
    return b - 279 if item == 'left-fence' else a + 279


def chevron():
    cv = Canvas()
    BOARD = 30
    pitch = BOARD * np.sqrt(2)
    sils = {}
    for n, item in enumerate(RUNS):
        area = band(TOP_RAIL[1], BOTTOM_RAIL[0], ys)
        for (a, b) in panels(item):
            xc = panel_centre(item, a, b)
            m = band(a - (30 if a <= 0 else 0), b + (30 if b >= W else 0), xs) * area
            # Λ boards: y + |x − xc| constant along a board; the halves meet down the middle
            u = ys + np.abs(xs - xc)
            index = np.floor(u / pitch)
            f = u / pitch - index
            side = np.where(xs < xc, 0, 1)
            key = index * 2 + side + 1000 * n
            along = np.where(xs < xc, (xs + ys) / np.sqrt(2), (ys - xs) / np.sqrt(2))
            # each board's lower edge stands proud of the next: a shadow line, then a lit edge
            relief = (1 - 0.55 * (1 - smoothstep(0.0, 0.06, f))) * shape(f) * (1 - 0.5 * band(xc - 1, xc + 1, xs))
            cv.paint(m, wood(board_tone(key, 11 + n), along, f, key), relief)
        frame(cv, item)
        sils[item] = framed_silhouette(item)
    return cv, sils


def diamond():
    cv = Canvas()
    BOARD = 31
    BATTEN = 16
    y0, y1 = TOP_RAIL[1], BOTTOM_RAIL[0]
    sils = {}
    for n, item in enumerate(RUNS):
        area = band(y0, y1, ys)
        for (a, b) in panels(item):
            m = band(a - (30 if a <= 0 else 0), b + (30 if b >= W else 0), xs) * area
            # Tight vertical boards
            index = np.floor((xs - a) / BOARD)
            f = (xs - a) / BOARD - index
            key = index + a
            cv.paint(m, wood(board_tone(key, 21 + n), ys, f, key), (1 - 0.5 * (1 - smoothstep(0.0, 0.05, f))) * shape(f))
            # Diamond battens over them: three diamonds across a full panel, as tall as it; the
            # panel cut by the photo's edge keeps the same spacing from its post
            width = 558 / 3
            anchor = b if (item == 'left-fence' and a == RUNS[item][0]) else a
            s = (xs - anchor) / (width / 2)
            r = (ys - y0) / ((y1 - y0) / 2)
            grad = np.hypot(2 / width, 2 / (y1 - y0))
            for sign, lift in ((-1, 0.93), (1, 1.0)):  # one family laid over the other
                g = s + sign * r
                dsig = (g - 2 * np.round(g / 2)) / grad  # px from the nearest batten's centre line
                d = np.abs(dsig)
                gs = (xs - 3 - anchor) / (width / 2) + sign * (ys - 3 - y0) / ((y1 - y0) / 2)
                ds = np.abs(gs - 2 * np.round(gs / 2)) / grad
                cv.shadow(1 - 0.45 * m * (1 - smoothstep(BATTEN / 2 - 1, BATTEN / 2 + 2.5, ds)))
                bm = m * (1 - smoothstep(BATTEN / 2 - 0.75, BATTEN / 2 + 0.75, d))
                frac = 0.5 + sign * dsig / BATTEN
                along = (ys * 0.6 - sign * xs * 0.8)
                cv.paint(bm, wood(np.full((H, W), 0.88 * lift, np.float32), along, frac, 500 + sign), shape(frac) * (1 + 0.12 * (1 - smoothstep(0, 2, BATTEN / 2 - d))))
        frame(cv, item)
        sils[item] = framed_silhouette(item)
    return cv, sils


def two_tone_chevron():
    """V boards pointing down to the middle of each panel, alternating dark and light timber,
    between square posts under a capping rail (the client's reference #11, the far panel)."""
    cv = Canvas()
    BOARD = 26
    pitch = BOARD * np.sqrt(2)
    sils = {}
    for n, item in enumerate(RUNS):
        area = band(TOP_RAIL[1], BOTTOM_RAIL[0], ys)
        for (a, b) in panels(item):
            xc = panel_centre(item, a, b)
            m = band(a - (30 if a <= 0 else 0), b + (30 if b >= W else 0), xs) * area
            u = ys - np.abs(xs - xc)
            index = np.floor(u / pitch)
            f = u / pitch - index
            side = np.where(xs < xc, 0, 1)
            along = np.where(xs < xc, (ys - xs) / np.sqrt(2), (xs + ys) / np.sqrt(2))
            key = index * 2 + side + 1000 * n
            two = np.where(np.mod(index, 2) == 0, 0.4, 1.1)
            relief = (1 - 0.5 * (1 - smoothstep(0.0, 0.06, f))) * shape(f) * (1 - 0.5 * band(xc - 1, xc + 1, xs))
            cv.paint(m, wood(board_tone(key, 51 + n) * two, along, f, key), relief)
        frame(cv, item)
        sils[item] = framed_silhouette(item)
    return cv, sils


def peaked_herringbone():
    """Narrow columns of herringbone, boards rising to a ridge down each column's middle, each
    column cut to a point (the client's reference #8): no posts or rails showing."""
    cv = Canvas()
    CW = 758 / 8  # column width: eight columns on the left run, about 28 cm each
    SHOULDER = 990  # where a column's sloping top meets its sides; the point is CW / 2 above
    BOARD = 22
    pitch = BOARD * np.sqrt(2)
    sils = {}
    for n, item in enumerate(RUNS):
        anchor = gate_anchor(item)
        c = np.floor((xs - anchor) / CW)
        dx = xs - (anchor + (c + 0.5) * CW)
        top = SHOULDER - (CW / 2 - np.abs(dx))
        m = run_band(item) * smoothstep(top - 0.75, top + 0.75, ys) * (1 - smoothstep(BOTTOM - 0.75, BOTTOM + 0.75, ys))
        u = ys + np.abs(dx)
        index = np.floor(u / pitch)
        f = u / pitch - index
        key = c * 64 + index * 2 + (dx >= 0) + 1000 * n
        along = np.where(dx < 0, (xs + ys) / np.sqrt(2), (ys - xs) / np.sqrt(2))
        albedo = wood(1 + 2 * (board_tone(key, 31 + n) - 1), along, f, key)
        line = 1 - 0.65 * (1 - smoothstep(0.0, 0.08, f))
        # each column folds along its ridge (lit left half, shaded right), a dark joint between columns
        fold = np.where(dx < 0, 1.08, 0.8)
        joint = 1 - 0.6 * band(CW / 2 - 1.5, CW / 2 + 1.5, np.abs(dx)) - 0.3 * band(-0.8, 0.8, dx)
        rim = 1 + 0.18 * band(top, top + 2.5, ys)
        cv.paint(m, albedo, line * shape(f) * fold * joint * rim)
        gravel_board(cv, item)
        sils[item] = m
    return cv, sils


def peaked_diamond():
    """Pale vertical boards with dark crossed battens making tall diamonds, the top cut along the
    battens into points (the client's reference #9): no posts showing."""
    cv = Canvas()
    D = 150  # one diamond's width, about 45 cm
    S = 1.3  # the battens' slope (tall diamonds)
    APEX = 905
    BAT = 16
    BOARD = 22
    k = np.sqrt(1 + S * S)
    sils = {}
    lum3 = np.array([0.2126, 0.7152, 0.0722], np.float32)
    for n, item in enumerate(RUNS):
        anchor = gate_anchor(item)
        d = np.abs((xs - anchor) - D * np.round((xs - anchor) / D))
        top = APEX + S * d - BAT / 2 * k
        m = run_band(item) * smoothstep(top - 0.75, top + 0.75, ys) * (1 - smoothstep(BOTTOM - 0.75, BOTTOM + 0.75, ys))
        # Boards: pale natural cedar (the photo's cedar with some of its orange taken out), upright
        index = np.floor((xs - anchor) / BOARD)
        f = (xs - anchor) / BOARD - index
        boards = wood(board_tone(index, 41 + n) * 1.25, ys, f, index + 1000 * n)
        cv.paint(m, boards * 0.7 + (boards @ lum3)[..., None] * 0.3, (1 - 0.45 * (1 - smoothstep(0.0, 0.06, f))) * shape(f))
        # Battens, one family laid over the other, dark stained, each with its shadow on the boards
        for sign, lift in ((1, 0.92), (-1, 1.0)):
            g = (ys - APEX) / S - sign * (xs - anchor)
            dsig = (g - D * np.round(g / D)) * S / k  # px from the nearest batten's centre line
            dist = np.abs(dsig)
            gs = (ys - 3 - APEX) / S - sign * (xs - 3 - anchor)
            ds = np.abs(gs - D * np.round(gs / D)) * S / k
            cv.shadow(1 - 0.45 * m * (1 - smoothstep(BAT / 2 - 1, BAT / 2 + 2.5, ds)))
            bm = m * (1 - smoothstep(BAT / 2 - 0.75, BAT / 2 + 0.75, dist))
            frac = 0.5 + sign * dsig / BAT
            bat = wood(np.full((H, W), 0.28 * lift, np.float32), ys * 0.6 + sign * xs * 0.8, frac, 700 + sign)
            bat = bat * 0.7 + (bat @ lum3)[..., None] * 0.3  # the boards' hue
            cv.paint(bm, bat, shape(frac) * (1 + 0.25 * (1 - smoothstep(0, 2, BAT / 2 - dist))))
        gravel_board(cv, item, 0.32)
        sils[item] = m
    return cv, sils


_field = None


def scene_light():
    """The light falling on the fence, from the photo's own pickets: their brightness over a wide
    neighbourhood (a blur of the picket pixels only), relative to their median. It carries the
    sun and shade across the boundary as well as down it (lit tops, darker toward the soil); above
    the pickets (the peaked designs' points) as at their tops."""
    global _field
    if _field is None:
        y0, y1 = TOP - 10, BOTTOM + 10
        sm = solid[y0:y1].astype(np.float32)
        num = blur(lum[y0:y1] * sm, 45)
        den = blur(sm, 45)
        wide = blur(lum[y0:y1] * sm, 80) / np.maximum(blur(sm, 80), 1e-4)
        local = np.where(den > 0.05, num / np.maximum(den, 1e-4), wide)
        field = np.ones((H, W), np.float32)
        # three quarters of it: the pickets' own board-to-board differences still average in
        field[y0:y1] = np.clip(1 + 0.75 * (local / med - 1), 0.55, 1.45)
        field[:y0] = field[y0]
        field[y1:] = field[y1 - 1]
        _field = field
    return _field


def photo_finish(out, alpha):
    """The photo's own look on what was drawn: as soft as the photo (a fraction of a pixel's blur,
    within the drawn area only) and with its grain (luminance noise as strong as the pickets')."""
    a = alpha[..., None]
    soft = blur(out * a, 0.6) / np.maximum(blur(alpha, 0.6)[..., None], 1e-4)
    rng = np.random.default_rng(3)
    noise = rng.standard_normal((H, W)).astype(np.float32)
    tint = rng.standard_normal((H, W, 3)).astype(np.float32) * 0.3
    grain_px = (noise[..., None] + tint) * PHOTO_NOISE
    return np.clip(np.where(a > 0, soft + grain_px, out), 0, 1)


def render(cv, sils, garden=False):
    """A painted design lit by the scene: its albedo × the scene's light × its relief × the soil's
    darkening at its foot, finished like the photo. With `garden` the old pickets the design
    doesn't cover (between its points) are taken away, the garden behind them rebuilt."""
    albedo, relief = cv.result()
    soil = 1 - 0.3 * smoothstep(BOTTOM - 26, BOTTOM, ys)
    light = scene_light() * relief * soil
    alpha = np.zeros((H, W), np.float32)
    for m in sils.values():
        alpha = np.maximum(alpha, m)
    # …plus its sheen (the reflection the baked light records for it), so a recolour that takes it
    # off again finds the timber's own colour, not a darker one tinted by its absence
    out = photo_finish(lin_to_srgb(albedo * light[..., None] + FENCE_REFLECTION * light[..., None]), alpha)
    # Where it stands in the ground: a soft shadow on the soil and lawn in front of its foot (a
    # solid fence keeps more sky off them than the pickets did), so it sits in the picture
    foot = alpha[BOTTOM - 4]
    y = np.arange(BOTTOM, BOTTOM + CONTACT)
    ao = (0.32 * (1 - (y - BOTTOM) / CONTACT) ** 2)[:, None] * foot[None, :]
    out[BOTTOM:BOTTOM + CONTACT] = photo[BOTTOM:BOTTOM + CONTACT] * (1 - ao[..., None])
    alpha[BOTTOM:BOTTOM + CONTACT] = np.maximum(alpha[BOTTOM:BOTTOM + CONTACT], foot[None, :] * (ao > 0.003))
    if garden:
        bg, hole = garden_behind()
        a = alpha[..., None]
        out = out * a + bg * (1 - a)
        alpha = np.maximum(alpha, hole.astype(np.float32))
    return out, alpha, sils, light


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
        rail = wood(np.full((H, W), 1.06, np.float32), xs, (ys - RAIL[0]) / (RAIL[1] - RAIL[0]), 3 + n) * row_light[:, None, None]
        edge = 1 + 0.18 * band(RAIL[0], RAIL[0] + 2, ys) - 0.3 * band(RAIL[1] - 2, RAIL[1], ys)
        rgb = rgb * (1 - m[..., None]) + (rail * edge[..., None]) * m[..., None]
        alpha = np.maximum(alpha, m)
        # Posts
        for px in POSTS[item]:
            pm = band(px, px + POST_W, xs) * band(POST_TOP, BOTTOM, ys)
            u = (xs - px) / POST_W
            face = 1.05 - 0.22 * smoothstep(0.62, 0.8, u) + 0.1 * band(px, px + 2, xs) + 0.2 * band(POST_TOP, POST_TOP + 5, ys)
            post = wood(np.full((H, W), 1.0, np.float32), ys, (xs - px) / POST_W, px + 7) * (face * row_light[:, None])[..., None]
            rgb = rgb * (1 - pm[..., None]) + post * pm[..., None]
            alpha = np.maximum(alpha, pm)
        timber_m = np.maximum(np.maximum(wire, m), posts_mask(item))
        item_masks[item] = timber_m * run_x
    soil = 1 - 0.25 * smoothstep(BOTTOM - 20, BOTTOM, ys) * (alpha > 0)
    out = lin_to_srgb(rgb * soil[..., None])
    light = row_light[:, None] * soil
    # outside the design the photo stays as it is
    return out, alpha, item_masks, light


DESIGNS = {
    'chevron': (lambda: render(*chevron()), 'Drawn in code (scripts/fenceDesigns.py): V boards at 45° between square posts, capping and bottom rails, in the photo\'s cedar and light'),
    'diamond': (lambda: render(*diamond()), 'Drawn in code (scripts/fenceDesigns.py): tight vertical boards with crossed diagonal battens, three diamonds a panel, between square posts'),
    'peaked-herringbone': (lambda: render(*peaked_herringbone(), garden=True), 'Drawn in code (scripts/fenceDesigns.py): narrow herringbone columns, each cut to a point, boards rising to a ridge down the middle'),
    'peaked-diamond': (lambda: render(*peaked_diamond(), garden=True), 'Drawn in code (scripts/fenceDesigns.py): pale vertical boards with dark crossed battens in tall diamonds, the top cut along the battens into points'),
    'two-tone-chevron': (lambda: render(*two_tone_chevron()), 'Drawn in code (scripts/fenceDesigns.py): V boards pointing down, alternating dark and light timber, between square posts under a capping rail'),
    'wired': (wired, 'Drawn in code (scripts/fenceDesigns.py): the pickets taken away (the garden rebuilt from their gaps), timber posts, a top rail and 50 × 100 mm welded mesh'),
}

wanted = sys.argv[1:] or list(DESIGNS)
# from above the peaked designs' points down to the soil
RECT_TOP = 880
# …and the contact shadow below it
CONTACT = 14
RECT = {'x': 0, 'y': RECT_TOP, 'w': W, 'h': BOTTOM + CONTACT + 2 - RECT_TOP}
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
    # (over the fence itself: not the garden rebuilt behind it or its shadow on the ground, which
    # no finish repaints)
    fence = np.maximum.reduce([np.clip(m, 0, 1) for m in item_masks.values()])
    a8 = (fence[y0:y1] * 255 + 0.5).astype(np.uint8)
    shading = np.clip(FENCE_SHADING * light[y0:y1] * SHADING_SCALE, 0, 1)
    sh8 = (lin_to_srgb(shading) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(np.dstack([sh8, sh8, sh8, a8]), 'RGBA').save(os.path.join(d, 'shading.png'))
    # its sheen follows the same light: brighter on lit edges, none in a gap's shadow, so a dark
    # finish still shows the boards
    rf8 = (lin_to_srgb(np.clip(FENCE_REFLECTION * light[y0:y1], 0, 1)) * 255 + 0.5).astype(np.uint8)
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
