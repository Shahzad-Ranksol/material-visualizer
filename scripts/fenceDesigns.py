"""
npm run fences:draw — draws the fencing app's designs from the client's Styles.pdf (Herringbone,
Wired, Geometric slat; the fourth, Picket, is the photo itself) onto the client's picket-fence
photo, in code: no image AI. The fence faces the camera square on, so a design is drawn flat over
each run's area, its boards, rails, posts and slats cut from the photo's own pickets (their real
cedar, grain and knots) and lit by the photo's light on them. Wired and Geometric slat are seen
through: the pickets are taken away and the garden behind them rebuilt from what shows through
their gaps (its real texture, never a smear), so only the plants that are there show.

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
# Square posts, 30 px (about 9 cm), standing a little above the fence's top
POST_W = 30
POST_TOP = 950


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

# The photo's cedar: the pickets' median colour and brightness
solid = pickets > 0.95
CEDAR = np.median(photo_lin[solid], axis=0)
lum = photo_lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
med = np.median(lum[solid])

# The photo's grain on the pickets: the luminance left after a slight blur, its spread (sRGB)
_ph_l = photo @ np.array([0.2126, 0.7152, 0.0722], np.float32)
_det = _ph_l - (np.roll(_ph_l, 1, 0) + np.roll(_ph_l, -1, 0) + np.roll(_ph_l, 1, 1) + np.roll(_ph_l, -1, 1) + 4 * _ph_l) / 8
PHOTO_NOISE = float(np.median(np.abs(_det[solid])) * 1.4826)

ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def band(lo, hi, x, aa=0.75):
    """1 inside [lo, hi), anti-aliased over about a pixel."""
    return smoothstep(lo - aa, lo + aa, x) * (1 - smoothstep(hi - aa, hi + aa, x))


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


def gate_anchor(item):
    """Patterns are laid out from the gate: the end of each run by the path."""
    x0, x1 = RUNS[item]
    return x1 if item == 'left-fence' else x0


def post(cv, px, top=POST_TOP, bottom=BOTTOM, key=7):
    """A square post in front: lit face, a lit cap edge, the side the camera sees, its shadow."""
    m = band(px, px + POST_W, xs) * band(top, bottom, ys)
    frac = (xs - px) / POST_W
    cv.paint(m, wood(np.ones((H, W), np.float32), ys, frac, px + key), shape(frac) * (1.04 + 0.22 * band(top, top + 5, ys)))
    side = post_side(px)
    if side:
        sm = band(side[0], side[1], xs, 0.5) * band(top + 2, bottom, ys)
        cv.paint(sm, wood(np.full((H, W), 0.95, np.float32), ys, (xs - side[0]) / max(side[1] - side[0], 1), px + 11), 0.62)


def rail(cv, lo, hi, x_mask, tone=1.0, key=0, cast=7):
    """A horizontal board: lit along its top, shaded along its bottom, a shadow below it."""
    m = band(lo, hi, ys) * x_mask
    frac = (ys - lo) / (hi - lo)
    relief = (1 + 0.2 * band(lo, lo + 2, ys) - 0.35 * band(hi - 2, hi, ys)) * shape(1 - frac)
    cv.paint(m, wood(np.full((H, W), tone, np.float32), xs, frac, lo + key), relief)
    if cast:
        cv.shadow(1 - 0.4 * x_mask * band(hi, hi + cast, ys) * (1 - (ys - hi) / cast).clip(0, 1))


def coverage(cv, item):
    """What a design painted over one run (its posts' side faces included)."""
    x0, x1 = RUNS[item]
    return np.clip(cv.acc, 0, 1) * band(x0 - 6, x1 + 6, xs)


# The gate posts, either side of the path, and the far ends at the photo's edges
GATE_POST = {'left-fence': 728, 'right-fence': 898}
END_POST = {'left-fence': 0, 'right-fence': W - POST_W}


def herringbone():
    """The client's style 2 (Styles.pdf): columns of diagonal boards, each column's the other way
    to its neighbours' (a herringbone across the run), in mixed cedar tones from blond to dark with
    the odd charred black board, in a slim black steel frame. One colourway: it takes no finish."""
    cv = Canvas()
    CW = 190  # a column, about 55 cm
    BOARD = 24
    pitch = BOARD * np.sqrt(2)
    STEEL = 9
    lum3 = np.array([0.2126, 0.7152, 0.0722], np.float32)
    # the reference's own board colours (measured on it) and their shares: blond, honey, cedar
    # red, brown and charred black
    palette = srgb_to_lin(np.array([[227, 170, 111], [200, 120, 55], [150, 76, 30], [90, 54, 25], [40, 34, 28]], np.float32) / 255)
    odds = np.array([0.16, 0.22, 0.3, 0.19, 0.13])
    sils = {}
    for n, item in enumerate(RUNS):
        anchor = gate_anchor(item)
        c = np.floor((xs - anchor) / CW)
        dirn = np.where(np.mod(c, 2) == 0, -1.0, 1.0)
        u = ys + dirn * (xs - anchor)
        index = np.floor(u / pitch)
        f = u / pitch - index
        key = (c * 97 + index + 1000 * n).astype(np.int64)
        table = np.random.default_rng(61 + n).choice(len(palette), 4096, p=odds)
        colour = palette[table[np.mod(key, 4096)]]
        along = np.where(dirn > 0, (xs - ys) / np.sqrt(2), (xs + ys) / np.sqrt(2))
        # each board its colour, with the picket strip's real grain (its brightness about its mean)
        grain_l = wood(np.ones((H, W), np.float32), along, f, key) @ lum3
        board = colour * (grain_l / float(CEDAR @ lum3))[..., None]
        m = run_band(item) * band(TOP, BOTTOM, ys)
        cx = (xs - anchor) - CW * np.round((xs - anchor) / CW)
        relief = (1 - 0.55 * (1 - smoothstep(0, 0.05, f))) * shape(f) * (1 - 0.5 * band(-1.2, 1.2, cx))
        cv.paint(m, board, relief)
        # the steel frame: top, foot and the end by the gate, a lit top edge
        x0, x1 = RUNS[item]
        gate = band(x1 - STEEL, x1 + 0.5, xs) if item == 'left-fence' else band(x0 - 0.5, x0 + STEEL, xs)
        steel = np.broadcast_to(np.array([0.03, 0.031, 0.033], np.float32), (H, W, 3))
        for lo, hi in ((TOP, TOP + STEEL), (BOTTOM - STEEL, BOTTOM)):
            fm = band(lo, hi, ys) * run_band(item)
            cv.paint(fm, steel, 1 + 1.6 * band(lo, lo + 2, ys))
        cv.shadow(1 - 0.35 * run_band(item) * band(TOP + STEEL, TOP + STEEL + 5, ys))
        cv.paint(gate * band(TOP, BOTTOM, ys), steel, 1.25)
        sils[item] = m
    return cv, sils


def wired():
    """The client's style 3: a timber frame (capping and bottom rails, posts at the gate and the
    far end) filled with square welded mesh; the garden behind it shows through."""
    cv = Canvas()
    RAIL_T = (TOP, TOP + 18)
    RAIL_B = (BOTTOM - 16, BOTTOM)
    GRID = 26  # a 10 cm square
    sils = {}
    steel = np.broadcast_to(srgb_to_lin(np.array([0.78, 0.79, 0.79], np.float32)), (H, W, 3))
    for n, item in enumerate(RUNS):
        run_x = run_band(item)
        anchor = gate_anchor(item)
        inner = run_x * band(RAIL_T[1] - 2, RAIL_B[0] + 2, ys)
        fx = np.abs((xs - anchor) - GRID * np.round((xs - anchor) / GRID))
        fy = np.abs((ys - RAIL_T[1]) - GRID * np.round((ys - RAIL_T[1]) / GRID))
        vert = (1 - smoothstep(0.5, 1.4, fx)) * inner
        horiz = (1 - smoothstep(0.5, 1.4, fy)) * inner
        # the horizontal wires in front of the vertical ones, each with a lit upper side
        cv.paint(vert, steel, 0.95 + 0.25 * (xs - anchor - GRID * np.round((xs - anchor) / GRID) < 0))
        cv.paint(horiz, steel, 1.0 + 0.3 * ((ys - RAIL_T[1]) - GRID * np.round((ys - RAIL_T[1]) / GRID) < 0))
        rail(cv, *RAIL_T, run_x, 1.06, n)
        rail(cv, *RAIL_B, run_x, 0.95, n, cast=0)
        post(cv, GATE_POST[item])
        post(cv, END_POST[item])
        sils[item] = coverage(cv, item)
    return cv, sils


def slat():
    """The client's style 4: a timber frame on feet, filled with slats: a triangle of horizontal
    slats in the middle, its sides two diagonal slats; diagonal slats either side of it, parallel
    to its far side; horizontal slats again in the two lower corners. The garden shows between."""
    cv = Canvas()
    CAP = (TOP, TOP + 20)
    RAIL = (1236, 1254)
    t, bt = CAP[1], RAIL[0]
    S = 2.2  # the diagonals' slope
    k = np.sqrt(1 + S * S)
    SLAT, PITCH = 12, 31  # diagonal slats and their spacing, across them
    HS, HP = 11, 25  # horizontal slats and their spacing
    Pc = PITCH * k / S
    sils = {}
    for n, item in enumerate(RUNS):
        run_x = run_band(item)
        g, e = GATE_POST[item], END_POST[item]
        a, b = (e + POST_W, g) if item == 'left-fence' else (g + POST_W, e)
        xc = (a + b) / 2
        d = (ys - t) / S
        rows = band(t - 1, bt + 1, ys)
        inside = band(a - 1, b + 1, xs) * rows
        aa = 0.75
        tri = smoothstep(-aa, aa, d - np.abs(xs - xc))
        lc = smoothstep(-aa, aa, a + d - xs)
        rc = smoothstep(-aa, aa, xs - (b - d))
        flat = np.clip(tri + lc + rc, 0, 1) * inside
        hy = np.mod(ys - t - 7, HP)
        hm = band(0, HS, hy) * flat
        cv.paint(hm, wood(np.ones((H, W), np.float32), xs, hy / HS, np.floor((ys - t) / HP) + 50 * n), shape(1 - hy / HS))
        # diagonals: "\" on the left, "/" on the right, parallel to the corner lines
        lz = smoothstep(-aa, aa, xs - (a + d)) * smoothstep(-aa, aa, (xc - d) - xs) * inside
        rz = smoothstep(-aa, aa, (xc + d) - xs) * 0 + smoothstep(-aa, aa, xs - (xc + d)) * smoothstep(-aa, aa, (b - d) - xs) * inside
        for zone, cpos, key in ((lz, xs - d - a, 300), (rz, b - (xs + d), 400)):
            dist = (cpos - Pc * np.round(cpos / Pc)) * S / k
            sm = (1 - smoothstep(SLAT / 2 - aa, SLAT / 2 + aa, np.abs(dist))) * zone
            frac = 0.5 + dist / SLAT
            cv.paint(sm, wood(np.ones((H, W), np.float32), ys * 1.1, frac, np.round(cpos / Pc) + key + 50 * n), shape(frac))
        # the triangle's two sides and the corner lines, slats laid over the ends of the others
        for line, key in ((xs - (xc - d), 500), ((xc + d) - xs, 600), (xs - (a + d), 700), ((b - d) - xs, 800)):
            dist = line * S / k
            sm = (1 - smoothstep(SLAT / 2 - aa, SLAT / 2 + aa, np.abs(dist))) * inside
            frac = 0.5 + dist / SLAT
            cv.shadow(1 - 0.3 * band(SLAT / 2, SLAT / 2 + 4, np.abs(dist)) * inside)
            cv.paint(sm, wood(np.full((H, W), 1.02, np.float32), ys * 1.1, frac, key + 50 * n), shape(frac) * 1.04)
        # the frame: a capping rail, a bottom rail, posts at both ends to the ground, a foot between
        rail(cv, *CAP, run_x, 1.06, n)
        rail(cv, *RAIL, run_x, 0.95, n, cast=5)
        post(cv, g, POST_TOP)
        post(cv, e, POST_TOP)
        fm = band(xc - 18, xc + 18, xs) * band(RAIL[1], BOTTOM, ys)
        cv.paint(fm, wood(np.full((H, W), 0.9, np.float32), ys, (xs - xc + 18) / 36, 900 + n), shape((xs - xc + 18) / 36) * 0.9)
        sils[item] = coverage(cv, item)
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


_garden = None


def garden_behind():
    """The photo with the pickets taken away: the garden that is really behind them (the gravel bed,
    its grasses and plants, the hedge's and agaves' feet), as seen through their gaps. Its colour
    is filled in from the gaps around (a blur of the known pixels only), and its texture is the
    gaps' own: small real patches of the same garden, taken from gaps near by at the same height
    and similar colour, overlapped with smooth windows. So a see-through design shows only the
    plants that are there, never a smear or an invented meadow."""
    global _garden
    if _garden is not None:
        return _garden
    hole = np.zeros((H, W), bool)
    for item in RUNS:
        m = masks[item] > 0.02
        hole |= np.maximum.reduce([np.roll(m, d, axis=1) for d in (-1, 0, 1)])
    hole[:TOP - 4] = False
    # …and what the gaps show that is the old fence, not the garden: its dark back board along the
    # foot, and a gap in deep shadow all the way down (it reads as a stray post behind a mesh)
    for item, (x0, x1) in RUNS.items():
        hole[1236:BOTTOM, x0:x1] = True
        gaps = ~hole[TOP + 40:1240, x0:x1]
        mean = (lum[TOP + 40:1240, x0:x1] * gaps).sum(0) / np.maximum(gaps.sum(0), 1)
        dark = (gaps.sum(0) > 100) & (mean < 0.12)
        dark = dark | np.roll(dark, 1) | np.roll(dark, -1)
        hole[TOP + 30:BOTTOM, x0:x1] |= dark[None, :]
    # from well above the fence (the hedge, the agaves: texture for what is behind it) to the soil
    y0, y1 = TOP - 110, BOTTOM + 8
    crop = photo[y0:y1]
    hh = y1 - y0
    known = (~hole[y0:y1]).astype(np.float32)

    def known_blur(img, sigma):
        return blur(img * known[..., None], sigma) / np.maximum(blur(known, sigma)[..., None], 1e-3)

    # colour from the nearest known garden: as close as there is any (never nothing, which is black)
    fill = known_blur(crop, 60)
    for sigma in (24, 9):
        w = np.clip(blur(known, sigma) / 0.3, 0, 1)[..., None]  # how much is known near by: blend, no edge
        fill = known_blur(crop, sigma) * w + fill * (1 - w)
    # along the foot the ground carries on as it is just above (the old board's dark is no garden),
    # in the fence's shade, deeper toward the soil line
    foot = 1236 - y0
    above = (crop * known[..., None])[1150 - y0:1225 - y0].sum(0)
    seen = known[1150 - y0:1225 - y0].sum(0)
    ground = blur(above[None], 30)[0] / np.maximum(blur(seen[None, :, None], 30)[0], 1e-3)
    fill[foot:] = ground[None] * np.linspace(0.85, 0.5, hh - foot)[:, None, None]
    detail = (crop - known_blur(crop, 5)) * known[..., None]
    regime = known_blur(crop, 9)
    # the gaps are about 7 px wide: patches narrow and tall, which suits grass blades and gravel
    PW, PH = 4, 32
    win = np.outer(np.sin(np.pi * (np.arange(PH) + 0.5) / PH), np.sin(np.pi * (np.arange(PW) + 0.5) / PW)).astype(np.float32)
    holes = np.pad(np.cumsum(np.cumsum(1 - known, 0), 1), ((1, 0), (1, 0)))
    # The whole garden behind each run is rebuilt, its real gaps too: they lend their texture and
    # colour, and nothing shows a seam between real and rebuilt
    box = np.zeros((H, W), bool)
    for x0, x1 in RUNS.values():
        box[TOP - 4:BOTTOM, x0:x1] = True
    region = box[y0:y1]
    has_hole = np.pad(np.cumsum(np.cumsum(region.astype(np.float32), 0), 1), ((1, 0), (1, 0)))

    def count(ii, y, x):
        return ii[y + PH, x + PW] - ii[y, x + PW] - ii[y + PH, x] + ii[y, x]

    rng = np.random.default_rng(11)
    acc = np.zeros_like(crop)
    for py in range(0, hh - PH + 1, PH // 2):
        for px in range(0, W - PW + 1, PW // 2):
            if count(has_hole, py, px) == 0:
                continue
            want = fill[py + PH // 2, px + PW // 2]
            best, cost = None, 1e9
            for reach in (6, 40, 120):
                for _ in range(60):
                    sy = py + int(rng.integers(-reach, reach + 1))
                    sx = px + int(rng.integers(-90, 91))
                    if sy < 0 or sx < 0 or sy + PH > hh or sx + PW > W or count(holes, sy, sx) > 0:
                        continue
                    c = float(np.abs(regime[sy + PH // 2, sx + PW // 2] - want).sum())
                    if c < cost:
                        best, cost = (sy, sx), c
                if best is not None:
                    break
            if best is None:
                continue
            sy, sx = best
            acc[py:py + PH, px:px + PW] += detail[sy:sy + PH, sx:sx + PW] * win[..., None]
    out = photo.copy()
    out[y0:y1][region] = np.clip(fill + acc, 0, 1)[region]
    _garden = (out, box)
    return _garden


DESIGNS = {
    'herringbone': (lambda: render(*herringbone()), 'Drawn in code (scripts/fenceDesigns.py), the client\'s style 2: herringbone columns of mixed cedar and charred boards in a slim black steel frame'),
    'wired': (lambda: render(*wired(), garden=True), 'Drawn in code (scripts/fenceDesigns.py), the client\'s style 3: a timber frame of rails and posts filled with square welded mesh, the garden behind showing through'),
    'slat': (lambda: render(*slat(), garden=True), 'Drawn in code (scripts/fenceDesigns.py), the client\'s style 4: a timber frame on feet filled with diagonal and horizontal slats around a central triangle, the garden behind showing through'),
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
json.dump({'styles': entries, 'light': light_entries, 'designs': [f'fence--{d}' for d in DESIGNS]}, open(os.path.join(cache, 'fence-designs.json'), 'w'))
