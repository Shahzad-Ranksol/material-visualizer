"""npm run fences:garden — the fencing app's second scene, the client's privacy fence.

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

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENE_ID = 'fencing-garden'
OUT = os.path.join(ROOT, 'public/scenes', SCENE_ID)

REFS = os.path.join(ROOT, 'tests/fixtures/garden-refs')
SHOWN = ('fen-espresso', 'fen-cedar')  # the scene's photo
ITEMS = ('posts', 'boards')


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


def main():
    os.makedirs(os.path.join(OUT, 'pictures'), exist_ok=True)
    for f in glob.glob(os.path.join(OUT, 'pictures', '*.jpg')):
        os.remove(f)
    src = {tuple(os.path.basename(f)[:-4].split('+')): load(f) for f in sorted(glob.glob(os.path.join(REFS, '*.jpg')))}
    base = src[SHOWN]
    h, w = base.shape[:2]
    pics = {SHOWN: base}
    for combo, im in src.items():
        if combo == SHOWN:
            continue
        A = shift_onto(im, base)
        print(f'{"+".join(combo)}: shift {A[0, 2]:+.2f} {A[1, 2]:+.2f} px, scale {np.hypot(A[0, 0], A[1, 0]):.4f}')
        pics[combo] = cv2.warpAffine(im, A, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)

    save_jpg(base, os.path.join(OUT, 'photo.jpg'))
    # The card on the front page and the scene step: the fence across the middle of the picture
    thumb = Image.fromarray((base * 255).astype(np.uint8)).crop((0, int(h * 0.12), w, int(h * 0.12) + int(w * 0.75))).resize((640, 480), Image.LANCZOS)
    thumb.save(os.path.join(OUT, 'thumb.jpg'), quality=86)
    files = {}
    for combo, im in pics.items():
        key = '+'.join(combo)
        if combo == SHOWN:
            files[key] = f'/scenes/{SCENE_ID}/photo.jpg'
            continue
        save_jpg(im, os.path.join(OUT, 'pictures', f'{key}.jpg'))
        files[key] = f'/scenes/{SCENE_ID}/pictures/{key}.jpg'

    # The boards: where pictures with the same posts differ; the posts: where pictures with the same
    # boards differ, and not the boards
    by = lambda i, v: [p for c, p in pics.items() if c[i] == v]
    boards = clean(differ(by(0, 'fen-espresso'), 0.3, 2.5) | differ(by(0, 'fen-white'), 0.3, 2.5), close=7, min_area=2000)
    near_boards = cv2.dilate(boards.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
    posts = clean((differ(by(1, 'fen-cedar'), 0.4, 1.5) | differ(by(1, 'fen-black'), 0.4, 1.5)) & ~near_boards, close=5, min_area=150)

    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
    items = {}
    for item, mask in (('posts', posts), ('boards', boards)):
        Image.fromarray(mask.astype(np.uint8) * 255, 'L').save(os.path.join(OUT, f'{item}.part0.png'), optimize=True)
        ys, xs = np.where(mask)
        print(f'{item}: {mask.sum()} px, x {xs.min()}–{xs.max()}, y {ys.min()}–{ys.max()}')
        # The plane only places a texture, which this scene never renders: its bounding box
        corners = [(xs.min(), ys.min()), (xs.max(), ys.min()), (xs.max(), ys.max()), (xs.min(), ys.max())]
        plane = {'homographyFallback': {'corners': [{'xPct': round(x / w * 100, 4), 'yPct': round(y / h * 100, 4)} for x, y in corners], 'heightMm': 1800}}
        items[item] = {'parts': [{'mask': f'/scenes/{SCENE_ID}/{item}.part0.png', 'plane': plane}], 'occluder': None, 'confidence': 1, 'edited': False, 'bakedAt': now}

    # scenes/baked.json is merged by scripts/fenceGarden.mjs (JSON written by Node, as everywhere)
    cache = os.path.join(ROOT, 'node_modules/.cache')
    os.makedirs(cache, exist_ok=True)
    with open(os.path.join(cache, 'fence-garden.json'), 'w') as f:
        json.dump({SCENE_ID: {'width': w, 'height': h, 'analysisVersion': 'client-pictures@1', 'items': items}}, f)
    with open(os.path.join(ROOT, 'scenes/fencingGarden.json'), 'w') as f:
        f.write(json.dumps({'items': list(ITEMS), 'shown': dict(zip(ITEMS, SHOWN)), 'files': files}, indent=2) + '\n')
    print('wrote', len(files), 'pictures')


if __name__ == '__main__':
    main()
