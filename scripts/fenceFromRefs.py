"""npm run fences:refs — the fencing app's designs, from the client's own pictures of them.

The client sent each design as a picture of this same house (tests/fixtures/fence-refs/, from
their Styles.pdf folder): the photo's own Picket in Black and White (`original`: its Cedar is the
photo), Herringbone in its one colourway, Wired and Geometric slat each in Cedar, Black and White. They are the photo's own frame at 1254 px (registered against the house
above the fence: scale 1600/1254, within a pixel), so each is used as drawn: its fence band —
from just above the old pickets' tops to just under the new fence's foot, the full width — is
laid over the photo. That brings the client's fence as they designed it: the wider opening, the
fence standing on the grass, the garden seen through it, and no picket left over anywhere.

Each picture is scaled up (Lanczos) and sharpened a little towards the photo's crispness. At
the band's top and bottom it is blended into the photo, and across the grass under the fence it
is brought to the photo's own lawn colour (the client's pictures regenerated the lawn a little
yellower), so the seam can't be seen.

Writes, per design, public/scenes/fencing/styles/fence--<id>/patch.webp (its Cedar picture, the
design as it is first shown) and patch.<material>.webp for each other colour (`variants`: the
picture is shown as drawn in that colour, never recoloured), each item's mask (where the design's
timber or steel is, from the Black and White pictures: hover and scenes/qa.ts), and the entries
for scenes/styles.baked.json to node_modules/.cache/fence-designs.json, which
scripts/fenceDesigns.mjs merges in. Deterministic; re-run after the photo or a reference changes.
"""
import hashlib
import json
import os
import datetime

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')
REFS = os.path.join(ROOT, 'tests/fixtures/fence-refs')
SCENE = os.path.join(PUB, 'scenes/fencing')
W = H = 1600

# design → {material: reference}; the first is the design as first shown (its patch)
DESIGNS = {
    # The photo's own picket (no style: its Cedar is the photo itself), in the client's pictures of
    # it in Black and White — their style 1, the photo with only the pickets' colour changed
    'original': {
        'label': "the client's style 1: the photo's own picket fence in another colour",
        'refs': {'fen-black': 'picket-black', 'fen-white': 'picket-white'},
    },
    'herringbone': {
        'label': "the client's style 2: herringbone boards in mixed cedar and charred tones in a black steel frame",
        'refs': {'fen-cedar': 'herringbone'},
    },
    'wired': {
        'label': "the client's style 3: a timber frame with square welded mesh, the garden behind showing through",
        'refs': {'fen-cedar': 'wired-cedar', 'fen-black': 'wired-black', 'fen-white': 'wired-white'},
    },
    'lattice': {
        'label': "the client's style 5: a solid board fence behind a dark cross-braced lattice, with posts at the path",
        'refs': {'fen-cedar': 'lattice-cedar', 'fen-black': 'lattice-black', 'fen-white': 'lattice-white'},
        # Each colour is its own picture (Cedar a different drawing of the lattice from Black and
        # White), each registered on the house on its own, and each solid run inside its frame
        'register': True,
        'frame': True,
    },
    'slat': {
        'label': "the client's style 4: geometric slats — a central triangle, diagonals either side — in a frame on feet",
        'refs': {'fen-cedar': 'slat-cedar', 'fen-black': 'slat-black', 'fen-white': 'slat-white'},
    },
}
ITEMS = {'left-fence': (0, 800), 'right-fence': (800, W)}

# The band each picture replaces: the old pickets' domes start at row 969 and every new fence
# stands at or above them; the band starts above the domes (blended in over TOP_FADE rows)
TOP, TOP_FADE = 944, 22
# …and ends under the fence's foot: the lawn colour is matched over LAWN rows below the foot,
# then the picture blends into the photo over BOTTOM_FADE rows
LAWN, BOTTOM_FADE = 16, 18


def load(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255


def house_fit(im):
    """The similarity taking a picture onto the photo, fitted on the house above the fence (SIFT,
    RANSAC): for pictures whose frame is a few pixels off the photo's own 1254 px frame."""
    gray = lambda a: cv2.cvtColor((a * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
    sift = cv2.SIFT_create(6000)
    above = lambda a, rows: np.where(np.arange(a.shape[0])[:, None] < rows, 255, 0).astype(np.uint8) * np.ones((1, a.shape[1]), np.uint8)
    k1, d1 = sift.detectAndCompute(gray(im), above(im, int(im.shape[0] * 700 / 1254)))
    k0, d0 = sift.detectAndCompute(gray(photo), above(photo, 900))
    good = [a for a, b in cv2.BFMatcher().knnMatch(d1, d0, k=2) if a.distance < 0.75 * b.distance]
    cv2.setRNGSeed(1)  # RANSAC: the same fit on every run
    src = np.float32([k1[a.queryIdx].pt for a in good])
    dst = np.float32([k0[a.trainIdx].pt for a in good])
    A, _ = cv2.estimateAffinePartial2D(src, dst, ransacReprojThreshold=2, maxIters=20000)
    return A


def ref(name, register=False):
    src = load(os.path.join(REFS, name + '.jpg'))
    if register:
        im = cv2.warpAffine(src, house_fit(src), (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
    else:
        im = cv2.resize(src, (W, H), interpolation=cv2.INTER_LANCZOS4)
    # A light unsharp mask: the client's 1254 px pictures, scaled up, are softer than the photo
    return np.clip(im + 0.55 * (im - cv2.GaussianBlur(im, (0, 0), 1.1)), 0, 1)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


photo = load(os.path.join(SCENE, 'photo.jpg'))
old = np.zeros((H, W), bool)
for item in ITEMS:
    old |= np.asarray(Image.open(os.path.join(SCENE, f'{item}.part0.png')).convert('L')) > 127
old_foot = np.where(old.any(0), H - 1 - np.argmax(old[::-1], 0), 0)


def frame_mask(dark):
    """A solid design in a frame: each run is the rectangle inside its frame's outer edge (the rows
    and columns the dark frame runs all along)."""
    m = np.zeros((H, W), np.uint8)
    for x0, x1 in ITEMS.values():
        run = dark[:, x0:x1]
        rows = np.where(run.mean(1) > 0.6)[0]
        # (below the band's blend, where the hedge's dark foot can be)
        rows = rows[(rows > TOP + TOP_FADE + 18) & (rows < 1360)]
        cols = np.where(dark[rows[0]:rows[-1] + 1].mean(0) > 0.6)[0]
        cols = cols[(cols >= x0) & (cols < x1)]
        # A run reaching the picture's edge has no frame there
        c0 = cols[0] if x0 > 0 else 0
        c1 = cols[-1] if x1 < W else W - 1
        m[rows[0]:rows[-1] + 1, c0:c1 + 1] = 255
    return m > 127


def fence_mask(design, pics):
    """Where the design's timber (or steel) is, per colour: Black and White differ there and nowhere
    else. A solid design (`frame`) is each run inside its frame: the herringbone's black steel, the
    lattice's dark rails and posts (dark and not green, so a shaded lawn is no frame)."""
    if DESIGNS[design].get('frame'):
        lum = lambda a: a.mean(2)
        return {m: frame_mask((lum(pic) < 0.35) & (pic[..., 0] >= pic[..., 1] - 0.01)) for m, pic in pics.items()}
    if 'fen-black' not in pics:
        # The herringbone: solid panels in a black steel frame
        mask = frame_mask(pics['fen-cedar'].mean(2) < 0.25)
        return {m: mask for m in pics}
    band = np.zeros((H, W), bool)
    band[TOP + TOP_FADE:1360] = True
    m = (pics['fen-white'].mean(2) - pics['fen-black'].mean(2)) > 0.27
    mask = cv2.medianBlur((m & band).astype(np.uint8) * 255, 3) > 127
    return {m: mask for m in pics}


def patch(pic, mask):
    """The picture's band over the photo: blended in at the top, the lawn under the fence brought to
    the photo's colour, blended out below the foot. Returns the RGBA band (rows TOP..bottom)."""
    ys = np.arange(H, dtype=np.float32)[:, None]
    foot = np.where(mask.any(0), H - 1 - np.argmax(mask[::-1], 0), 0)
    # Under the opening (no fence) the old pickets' foot, so the picket left there goes too
    foot = np.maximum(foot, old_foot).astype(np.float32)
    foot = cv2.dilate(foot[None], np.ones((1, 31), np.float32))[0]
    foot = np.maximum(foot, 1290)
    # The lawn's colour under the fence: photo / picture, per column, from the rows below the band
    lo = int(foot.max()) + LAWN + BOTTOM_FADE
    gain = cv2.GaussianBlur(photo[lo:lo + 40].mean(0, keepdims=True), (0, 0), 25) / np.maximum(
        cv2.GaussianBlur(pic[lo:lo + 40].mean(0, keepdims=True), (0, 0), 25), 1e-3)
    gain = np.clip(gain[0], 0.6, 1.6)
    # …brought in from just under the foot, fully by LAWN rows below it
    w = smoothstep(foot + 2, foot + LAWN, ys)[..., None]
    out = pic * (1 - w + w * gain[None])
    alpha = smoothstep(TOP, TOP + TOP_FADE, ys) * (1 - smoothstep(foot + LAWN, foot + LAWN + BOTTOM_FADE, ys))
    bottom = int((foot + LAWN + BOTTOM_FADE).max()) + 1
    rgba = np.concatenate([out, np.broadcast_to(alpha, (H, W))[..., None]], 2)
    return rgba[TOP:bottom], bottom


def save_webp(rgba, path):
    Image.fromarray((np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(path, quality=94, method=6)


def version(path):
    return hashlib.sha1(open(path, 'rb').read()).hexdigest()[:8]


baked = json.load(open(os.path.join(ROOT, 'scenes/styles.baked.json')))['fencing']
base = json.load(open(os.path.join(ROOT, 'scenes/baked.json')))['fencing']
now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
entries = {}
for design, spec in DESIGNS.items():
    key = f'fence--{design}'
    d = os.path.join(SCENE, 'styles', key)
    os.makedirs(d, exist_ok=True)
    for f in os.listdir(d):
        os.remove(os.path.join(d, f))
    pics = {m: ref(name, spec.get('register', False)) for m, name in spec['refs'].items()}
    # The picket's Cedar is the photo (its entry's patch, never drawn: the photo already shows it)
    pics = {'fen-cedar': photo, **pics} if 'fen-cedar' not in pics else pics
    masks = fence_mask(design, pics)
    # Hover and scenes/qa.ts follow the design as first shown (its Cedar)
    mask = masks['fen-cedar']
    files, bottom = {}, 0
    for m, pic in pics.items():
        rgba, b = patch(pic, masks[m])
        bottom = max(bottom, b)
        name = 'patch.webp' if m == 'fen-cedar' else f'patch.{m}.webp'
        files[m] = (name, rgba)
    rect = {'x': 0, 'y': TOP, 'w': W, 'h': bottom - TOP}
    urls = {}
    for m, (name, rgba) in files.items():
        full = np.zeros((rect['h'], W, 4), np.float32)
        full[: rgba.shape[0]] = rgba
        p = os.path.join(d, name)
        save_webp(full, p)
        urls[m] = f'/scenes/fencing/styles/{key}/{name}?v={version(p)}'
    items = {}
    for item, (x0, x1) in ITEMS.items():
        m = np.zeros((H, W), np.uint8)
        m[:, x0:x1] = mask[:, x0:x1] * 255
        p = os.path.join(d, f'{item}.part0.png')
        Image.fromarray(m, 'L').save(p, optimize=True)
        print(f'{key} {item}: {int((m > 0).sum())} px, rows {np.where(m.any(1))[0][[0, -1]].tolist()}')
        plane = (baked.get(key) or base)['items'][item]['parts'][0]['plane']
        items[item] = {'parts': [{'mask': f'/scenes/fencing/styles/{key}/{item}.part0.png', 'plane': plane}], 'occluder': None,
                       'confidence': 1, 'edited': False, 'bakedAt': now}
    entry = {'rect': rect, 'patch': urls['fen-cedar'], 'provider': 'client',
             'prompt': f"The client's own picture (tests/fixtures/fence-refs, scripts/fenceFromRefs.py): {spec['label']}",
             'createdAt': now, 'items': items}
    variants = {m: u for m, u in urls.items() if m != 'fen-cedar'}
    if variants:
        entry['variants'] = variants
    entries[key] = entry

cache = os.path.join(ROOT, 'node_modules/.cache')
os.makedirs(cache, exist_ok=True)
json.dump({'styles': entries, 'light': {}, 'designs': list(entries)}, open(os.path.join(cache, 'fence-designs.json'), 'w'))
print('wrote', ', '.join(entries))
