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
    'fencing-slat': {'refs': os.path.join(REFS, 'slat'), 'items': ('fence',), 'shown': ('fen-white',)},
    'fencing-mesh': {'refs': os.path.join(REFS, 'mesh'), 'items': ('mesh-posts',), 'shown': ('fen-black',)},
    'fencing-trellis': {'refs': os.path.join(REFS, 'trellis'), 'items': ('fence',), 'shown': ('fen-cedar',)},
    'fencing-rustic': {'refs': os.path.join(REFS, 'rustic'), 'items': ('fence',), 'shown': ('fen-cedar',)},
}
STYLES_INDEX = 'scenes/fencingStyles.json'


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
    pics = {shown: base}
    for combo, im in src.items():
        if combo == shown:
            continue
        A = shift_onto(im, base)
        print(f'{scene_id} {"+".join(combo)}: shift {A[0, 2]:+.2f} {A[1, 2]:+.2f} px, scale {np.hypot(A[0, 0], A[1, 0]):.4f}')
        pics[combo] = cv2.warpAffine(im, A, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)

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
