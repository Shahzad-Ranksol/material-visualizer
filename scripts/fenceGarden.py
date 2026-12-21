"""npm run fences:garden — the fencing app's second scene, the client's privacy fence.

Also the client's four other designs for the same garden (Style 2–5: vertical slats, mesh panels
between timber posts, a square trellis, rustic poles), each in Cedar, Espresso, Black and White,
one item per scene, indexed in scenes/fencingStyles.json. `npm run fences:garden -- <scene> …`
re-makes only those scenes.

The client sent the same back garden ten times, each with its horizontal-board privacy fence in
another combination of post colour (their folders "Brown Post", "Black Post", "White Post") and
board colour (Cedar, Black, Espresso, White): every combination they have a picture of, kept in
tests/fixtures/garden-refs/<posts>+<boards>.jpg (Brown Post is Espresso; their file names were the
generator's titles, so each was matched by eye; Black posts come with Cedar and Black boards only). The
pictures share one frame within a pixel, so each is the scene as it is in that combination, shown
whole: no patch, no recolouring. Here each is aligned onto the first (Espresso posts, Cedar
boards: the scene's photo) with its sub-pixel shift, saved as
public/scenes/fencing-garden/pictures/<posts>+<boards>.jpg (the photo's own combination is
photo.jpg), and the two items' masks are found where the pictures differ: the boards where
pictures with the same posts differ, the posts where pictures with the same boards do. The masks
give hover and scenes/qa.ts; the picture itself is never rendered over. Writes the scene's entry
in scenes/baked.json and the combinations in scenes/fencingGarden.json, which scenes/scenes.ts
reads (scripts/fenceGarden.mjs merges the baked entry). No AI is run; re-run when the client sends a
picture.
"""
import datetime
import glob
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REFS = os.path.join(ROOT, 'tests/fixtures/garden-refs')

# The back garden's fences. The privacy fence: posts and boards, pictured in combinations
# (<posts>+<boards>.jpg). The client's four other designs of the same garden (their "Style 2"–"Style
# 5"), each one item pictured whole in each colour (<colour>.jpg in their own folder; their "Light
# Brown" / "Brown" on the slats and the mesh's posts is Cedar, their "Brown" / "Dark Brown" otherwise
# Espresso). `shown` is the scene's photo: the picture the client marked as the main one.
SCENES = {
    'fencing-garden': {'refs': REFS, 'items': ('posts', 'boards'), 'shown': ('fen-espresso', 'fen-cedar'), 'index': 'scenes/fencingGarden.json'},
    'fencing-slat': {'refs': os.path.join(REFS, 'slat'), 'items': ('fence',), 'shown': ('fen-white',), 'back': 'slats'},
    'fencing-mesh': {'refs': os.path.join(REFS, 'mesh'), 'items': ('mesh-posts',), 'shown': ('fen-black',)},
    'fencing-trellis': {'refs': os.path.join(REFS, 'trellis'), 'items': ('fence',), 'shown': ('fen-cedar',), 'back': 'recolour'},
    'fencing-rustic': {'refs': os.path.join(REFS, 'rustic'), 'items': ('fence',), 'shown': ('fen-cedar',)},
    # The client's sixth design, a patio's horizontal screen, sent in Cedar only: its other colours
    # are made here (make_colour)
    'fencing-patio': {'refs': os.path.join(REFS, 'patio'), 'items': ('fence',), 'shown': ('fen-cedar',), 'make': ('fen-espresso', 'fen-black', 'fen-white')},
}
STYLES_INDEX = 'scenes/fencingStyles.json'

# The back run of fence across the garden, by the house (photo px), which the client's pictures
# left as it was: in every Vertical slat picture still the old horizontal cedar boards with black
# posts, in the Square trellis's Black one the trellis still in cedar. Fixed here (fix_back) so
# the whole fence is the chosen design in the chosen colour; the front run (the item's mask) and
# the plants before the back run stay the client's pixels.
BACK = {'x': (846, 1198), 'y': (234, 346), 'top': 244, 'posts': (858, 965, 1060)}


def load(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255


def shift_onto(src, dst):
    """The sub-pixel similarity taking `src` onto `dst` (SIFT on the whole frame, RANSAC)."""
    gray = lambda a: cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    sift = cv2.SIFT_create(5000)
    k1, d1 = sift.detectAndCompute(gray(src), None)
    k0, d0 = sift.detectAndCompute(gray(dst), None)
    good = [a for a, b in cv2.BFMatcher().knnMatch(d1, d0, k=2) if a.distance < 0.7 * b.distance]
    cv2.setRNGSeed(1)
    A, _ = cv2.estimateAffinePartial2D(np.float32([k1[a.queryIdx].pt for a in good]), np.float32([k0[a.trainIdx].pt for a in good]), ransacReprojThreshold=2)
    return A


def save_jpg(im, path):
    Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=90, optimize=True, progressive=True)


def differ(pics, threshold, sigma):
    """Where any two of these pictures differ clearly. The generator redrew the garden a little in
    each picture (leaves, gravel: moderate, fine-grained differences), while the fence changes
    colour outright, so a smoothed difference well above the garden's picks out the fence."""
    blur = [cv2.GaussianBlur(p, (0, 0), sigma) for p in pics]
    d = np.zeros(pics[0].shape[:2], np.float32)
    for i in range(len(blur)):
        for j in range(i + 1, len(blur)):
            d = np.maximum(d, np.abs(blur[i] - blur[j]).max(2))
    return d > threshold


def clean(mask, close=9, min_area=400):
    """Holes closed, specks dropped: the fence's own shapes, not the generator's noise around them."""
    m = cv2.morphologyEx(mask.astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((close, close), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats((m > 127).astype(np.uint8), 8)
    keep = np.zeros(n, bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= min_area
    return keep[lab]


def hsv(im):
    return cv2.cvtColor((np.clip(im, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)


def front_colour(im, front):
    """The front run's own colour where it is as far off as the back run (its right end)."""
    x0, y0 = 1100, 250
    region = front[y0:340, x0:1198]
    px = im[y0:340, x0:1198][region]
    lum = px.mean(1)
    return np.median(px[(lum > np.percentile(lum, 35)) & (lum < np.percentile(lum, 90))], 0)


def back_shading(im, wood):
    """The old back run's light, smoothed (sun to the right, shade under the trees), around 1."""
    lum = im.mean(2)
    w = cv2.GaussianBlur(wood.astype(np.float32), (0, 0), 6)
    l = cv2.GaussianBlur(lum * wood, (0, 0), 6) / np.maximum(w, 1e-3)
    return np.clip(l / np.median(lum[wood]), 0.75, 1.25)


def soft(mask):
    return cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 0.6)[..., None]


def fix_back(kind, combo, im, front):
    """The back run in the scene's design and this picture's colour (see BACK)."""
    (x0, x1), (y0, y1) = BACK['x'], BACK['y']
    h, w = im.shape[:2]
    box = np.zeros((h, w), bool)
    box[y0 - (kind == 'recolour') * 14:y1, x0:x1] = True  # the trellis's post tops stand higher
    # The front run stays the client's pixels; for the trellis the back run is part of the item's
    # mask (it differs between colours there), and the front run is black, not cedar, anyway
    keep = box if kind == 'recolour' else box & ~front
    c = hsv(im)
    H, S, V = c[..., 0] * 2, c[..., 1] / 255, c[..., 2] / 255
    yy, xx = np.mgrid[0:h, 0:w]
    # Cedar wood: orange-brown, not the yellow-green leaves before it, not the maple above the run
    wood = keep & (H >= 8) & (H <= 36) & (S > 0.28) & (V > 0.18) & (yy >= BACK['top'] - (kind == 'recolour') * 22)
    if kind == 'recolour':
        # The trellis's lit post tops and top edge: paler and yellower cedar
        wood |= keep & (H >= 8) & (H <= 42) & (S > 0.2) & (V > 0.3) & (yy >= 222) & (yy < 300)
    target = front_colour(im, front)
    if kind == 'recolour':
        if combo[0] == 'fen-cedar' or combo[0] == 'fen-espresso' or combo[0] == 'fen-white':
            return im  # drawn in its colour already
        lum = im.mean(2)
        # The trellis's bars are a pixel or two wide: closed, never opened
        m = cv2.morphologyEx(wood.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)).astype(bool) & keep
        new = target[None, None, :] * (lum / np.median(lum[m]))[..., None]
        a = soft(m)
        return np.clip(im * (1 - a) + np.clip(new, 0, 1) * a, 0, 1)
    # Vertical slats: the old boards and posts become a top rail, posts with caps, slats below
    post_px = np.zeros((h, w), bool)
    for px in BACK['posts']:
        post_px |= keep & (np.abs(xx - px) <= 4) & (yy >= BACK['top'] - 7) & ((V < 0.32) & (S < 0.5) | (S < 0.15) & (V > 0.5) & (yy < BACK['top'] - 2))
    m = clean(wood | post_px, close=3, min_area=200)
    shade = back_shading(im, wood)
    base = target[None, None, :] * shade[..., None]
    structure = np.full((h, w), 1.0, np.float32)
    slat_gap = ((xx - x0) % 4 == 3) & (yy > BACK['top'] + 5)
    # The gaps between slats read as shadow lines: fainter on a light paint, as on its front run
    structure[slat_gap] = 0.55 + 0.3 * float(target.mean())
    rail = (yy >= BACK['top']) & (yy <= BACK['top'] + 4)
    structure[rail] = 1.06
    structure[yy == BACK['top'] + 5] = 0.7  # the rail's shadow on the slats
    is_post = np.zeros((h, w), bool)
    for px in BACK['posts']:
        is_post |= np.abs(xx - px) <= 3
    structure[is_post] = 0.92
    structure[is_post & ((xx - np.array(BACK['posts'])[np.argmin(np.abs(xx[..., None] - np.array(BACK['posts'])), -1)]) == 3)] = 0.75
    cap = is_post & (yy >= BACK['top'] - 7) & (yy <= BACK['top'] - 6)
    structure[cap] = 1.25
    new = np.clip(base * structure[..., None], 0, 1)
    # Light paint loses less to the multiply: keep white white
    a = soft(m)
    return np.clip(im * (1 - a) + new * a, 0, 1)


# The patio screen (photo px): its two runs' boards (kept by colour inside), each post and its
# copper cap (taken whole)
PATIO_BOARDS = [
    [(0, 279), (185, 329), (207, 339), (330, 376), (346, 381), (415, 400), (424, 402), (465, 409), (490, 413), (490, 626), (0, 842)],
    [(488, 423), (1000, 423), (1000, 614), (488, 614)],
]
PATIO_POSTS = [
    [(185, 305), (208, 305), (208, 766), (185, 766)], [(330, 360), (347, 360), (347, 692), (330, 692)],
    [(415, 391), (425, 391), (425, 641), (415, 641)], [(465, 407), (471, 407), (471, 626), (465, 626)],
    [(477, 412), (490, 412), (490, 618), (477, 618)], [(645, 418), (665, 418), (665, 614), (645, 614)],
    [(820, 418), (839, 418), (839, 614), (820, 614)],
]
PATIO_CAPS = [
    [(118, 289), (196, 290), (223, 300), (210, 312), (118, 312)], [(290, 347), (340, 348), (357, 353), (347, 366), (290, 365)],
    [(384, 381), (425, 382), (431, 386), (425, 393), (384, 393)], [(441, 400), (468, 400), (471, 403), (468, 409), (441, 409)],
    [(470, 409), (490, 409), (490, 415), (470, 415)], [(640, 409), (670, 409), (668, 420), (642, 420)],
    [(814, 408), (846, 408), (844, 420), (816, 420)],
]
# Each colour as the client drew it on their other designs in daylight (median lit fence, Vertical
# slat and Square trellis averaged), and Cedar's luminance there: a board as bright as the client's
# cedar becomes exactly that colour, a darker or brighter one in proportion
CLIENT_COLOUR = {'fen-espresso': (0.396, 0.286, 0.224), 'fen-black': (0.234, 0.226, 0.218), 'fen-white': (0.936, 0.908, 0.892)}
CLIENT_CEDAR_LUM = 0.60
EVENING = np.array([1.04, 1.0, 0.94])  # the patio's warm evening light


def poly_mask(polys, h, w):
    m = np.zeros((h, w), np.uint8)
    for p in polys:
        cv2.fillPoly(m, [np.int32(p)], 1)
    return m.astype(bool)


def make_colour(im, colour):
    """The patio screen in another of the client's colours: each pixel of its boards, posts and caps
    the colour at the brightness the cedar has there (grain, gaps and light kept); everything else,
    the grasses before it included, the client's own pixels."""
    h, w = im.shape[:2]
    c = hsv(im)
    H, S, V = c[..., 0] * 2, c[..., 1] / 255, c[..., 2] / 255
    lum = im.mean(2)
    # Cedar boards and the dark board edges between them, not the trees seen through the gaps nor
    # the grey bench; on the back run the grasses before it (much darker than the boards) stay
    boards = poly_mask(PATIO_BOARDS, h, w) & (H <= 45) & (S > 0.22) & (V > 0.06)
    back = poly_mask(PATIO_BOARDS[1:], h, w)
    local = cv2.GaussianBlur(np.where(boards, lum, 0).astype(np.float32), (0, 0), 8) / np.maximum(cv2.GaussianBlur(boards.astype(np.float32), (0, 0), 8), 1e-3)
    boards &= ~(back & (lum < 0.55 * local))
    caps = poly_mask(PATIO_CAPS, h, w)
    posts = poly_mask(PATIO_POSTS, h, w) & ~((H > 60) & (H < 170) & (S > 0.25))
    # The back run's posts stand behind tall dry grass: drawn afresh below, the grass over them
    posts &= ~back
    ratio = np.zeros((h, w), np.float32)
    ratio[boards] = lum[boards] / CLIENT_CEDAR_LUM
    board_light = np.median(ratio[boards])
    # The posts and caps are painted dark and copper: their own variation, at the boards' light
    for part in (posts, caps):
        ratio[part] = lum[part] / np.median(lum[part]) * board_light
    fence = boards | posts | caps
    # The back run's light keeps its colour where it differs from the run's own average (the house
    # lamp's warm glow at its right end), half strength; elsewhere the evening light
    bb = boards & back
    wsum = cv2.GaussianBlur(bb.astype(np.float32), (0, 0), 14)[..., None]
    local_rgb = cv2.GaussianBlur(np.where(bb[..., None], im, 0).astype(np.float32), (0, 0), 14) / np.maximum(wsum, 1e-3)
    rel = local_rgb / np.median(im[bb], 0)
    rel = rel / np.maximum(rel.mean(2, keepdims=True), 1e-3)
    tint = np.where((back[..., None]) & (wsum > 0.05), EVENING * np.clip(rel, 0.8, 1.25) ** 0.5, EVENING)
    new = np.clip(np.array(CLIENT_COLOUR[colour])[None, None, :] * tint * ratio[..., None], 0, 1)
    a = soft(fence)
    out = np.clip(im * (1 - a) + new * a, 0, 1)
    back_light = np.median(ratio[boards & back])
    for (x0, y0), _, (x1, y1), _ in PATIO_POSTS[-2:]:
        sub = lum[y0:y1, x0:x1]
        # The bare post's level per column (its darkest pixels: its side shading kept) and the
        # grass's: a pixel's grass share is how far it stands above the post towards the grass
        bare = np.percentile(sub, 12, axis=0)[None, :]
        grass = np.percentile(sub, 97)
        alpha = np.clip((sub - bare) / max(grass - float(bare.mean()), 1e-3) * 1.3, 0, 1)[..., None]
        profile = np.clip(bare / np.median(bare), 0.7, 1.2)[..., None]
        post = np.array(CLIENT_COLOUR[colour])[None, None, :] * tint[y0:y1, x0:x1] * back_light * profile
        out[y0:y1, x0:x1] = np.clip(im[y0:y1, x0:x1] * alpha + post * (1 - alpha), 0, 1)
    return out


def masks(scene_id, pics):
    """Each item's mask: where the pictures differ in that item's colour only."""
    if scene_id == 'fencing-garden':
        # The boards: where pictures with the same posts differ; the posts: where pictures with the
        # same boards differ, and not the boards
        by = lambda i, v: [p for c, p in pics.items() if c[i] == v]
        boards = clean(differ(by(0, 'fen-espresso'), 0.3, 2.5) | differ(by(0, 'fen-white'), 0.3, 2.5), close=7, min_area=2000)
        near_boards = cv2.dilate(boards.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
        posts = clean((differ(by(1, 'fen-cedar'), 0.4, 1.5) | differ(by(1, 'fen-black'), 0.4, 1.5)) & ~near_boards, close=5, min_area=150)
        return {'posts': posts, 'boards': boards}
    # One item in four colours: wherever the pictures differ (the mesh panels stay black in all
    # four, so for the mesh fence that is its posts)
    (item,) = SCENES[scene_id]['items']
    return {item: clean(differ(list(pics.values()), 0.3, 2.0), close=5, min_area=300)}


def build(scene_id):
    cfg = SCENES[scene_id]
    shown, items_ids = cfg['shown'], cfg['items']
    out = os.path.join(ROOT, 'public/scenes', scene_id)
    os.makedirs(os.path.join(out, 'pictures'), exist_ok=True)
    for f in glob.glob(os.path.join(out, 'pictures', '*.jpg')):
        os.remove(f)
    src = {tuple(os.path.basename(f)[:-4].split('+')): load(f) for f in sorted(glob.glob(os.path.join(cfg['refs'], '*.jpg')))}
    base = src[shown]
    h, w = base.shape[:2]
    for colour in cfg.get('make', ()):
        src[(colour,)] = make_colour(base, colour)
    pics = {shown: base}
    for combo, im in src.items():
        if combo == shown:
            continue
        if combo[0] in cfg.get('make', ()):
            pics[combo] = im  # made on the photo itself: already aligned
            continue
        A = shift_onto(im, base)
        print(f'{scene_id} {"+".join(combo)}: shift {A[0, 2]:+.2f} {A[1, 2]:+.2f} px, scale {np.hypot(A[0, 0], A[1, 0]):.4f}')
        pics[combo] = cv2.warpAffine(im, A, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
    if 'back' in cfg:
        (item,) = items_ids
        front = masks(scene_id, pics)[item]
        pics = {combo: fix_back(cfg['back'], combo, im, front) for combo, im in pics.items()}
        base = pics[shown]

    save_jpg(base, os.path.join(out, 'photo.jpg'))
    # The card on the front page and the scene step: the fence across the middle of the picture
    thumb = Image.fromarray((base * 255).astype(np.uint8)).crop((0, int(h * 0.12), w, int(h * 0.12) + int(w * 0.75))).resize((640, 480), Image.LANCZOS)
    thumb.save(os.path.join(out, 'thumb.jpg'), quality=86)
    files = {}
    for combo, im in pics.items():
        key = '+'.join(combo)
        if combo == shown:
            files[key] = f'/scenes/{scene_id}/photo.jpg'
            continue
        save_jpg(im, os.path.join(out, 'pictures', f'{key}.jpg'))
        files[key] = f'/scenes/{scene_id}/pictures/{key}.jpg'

    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    items = {}
    for item, mask in masks(scene_id, pics).items():
        Image.fromarray(mask.astype(np.uint8) * 255, 'L').save(os.path.join(out, f'{item}.part0.png'), optimize=True)
        ys, xs = np.where(mask)
        print(f'{scene_id}/{item}: {mask.sum()} px, x {xs.min()}–{xs.max()}, y {ys.min()}–{ys.max()}')
        # The plane only places a texture, which this scene never renders: its bounding box
        corners = [(xs.min(), ys.min()), (xs.max(), ys.min()), (xs.max(), ys.max()), (xs.min(), ys.max())]
        plane = {'homographyFallback': {'corners': [{'xPct': round(x / w * 100, 4), 'yPct': round(y / h * 100, 4)} for x, y in corners], 'heightMm': 1800}}
        items[item] = {'parts': [{'mask': f'/scenes/{scene_id}/{item}.part0.png', 'plane': plane}], 'occluder': None, 'confidence': 1, 'edited': False, 'bakedAt': now}
    print(scene_id, 'wrote', len(files), 'pictures')
    baked = {'width': w, 'height': h, 'analysisVersion': 'client-pictures@1', 'items': items}
    return baked, {'items': list(items_ids), 'shown': dict(zip(items_ids, shown)), 'files': files}


def main():
    # `npm run fences:garden [-- scene …]`: every back-garden fence, or the ones named
    ids = sys.argv[1:] or list(SCENES)
    baked = {}
    styles_path = os.path.join(ROOT, STYLES_INDEX)
    styles = json.load(open(styles_path)) if os.path.exists(styles_path) else {}
    for scene_id in ids:
        baked[scene_id], index = build(scene_id)
        if 'index' in SCENES[scene_id]:
            with open(os.path.join(ROOT, SCENES[scene_id]['index']), 'w') as f:
                f.write(json.dumps(index, indent=2) + '\n')
        else:
            styles[scene_id] = index
    with open(styles_path, 'w') as f:
        f.write(json.dumps({k: styles[k] for k in SCENES if k in styles}, indent=2) + '\n')
    # scenes/baked.json is merged by scripts/fenceGarden.mjs (JSON written by Node, as everywhere)
    cache = os.path.join(ROOT, 'node_modules/.cache')
    os.makedirs(cache, exist_ok=True)
    with open(os.path.join(cache, 'fence-garden.json'), 'w') as f:
        json.dump(baked, f)


if __name__ == '__main__':
    main()
