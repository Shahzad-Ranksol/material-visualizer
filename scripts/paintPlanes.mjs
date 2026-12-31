// npm run paint:planes — the paint rooms' walls as they stand in the room: each wall's four corners on
// the photo (px; top left, top right, bottom right, bottom left, carried on behind furniture and past
// the picture's edge along the room's own vanishing lines). A flat paint doesn't need them; a texture
// does, or it lies flat on the picture instead of running along the wall. Also names the ceiling as
// each wall's neighbour (`alone`: its soft-edged mask while the ceiling is bare, by paint:edges).
// Run after a bake of a paint room; idempotent.
import fs from 'node:fs';

const PLANES = {
  'paint-bedroom': {
    walls: [[70, 99.5], [777, 187.5], [777, 571], [70, 627]],
    'feature-wall': [[777, 187.5], [1445, -58], [1445, 727], [777, 571]],
  },
  'paint-living': {
    walls: [[0, -404], [621, 291], [621, 957], [0, 1344]],
    'feature-wall': [[621, 291], [1464, 291], [1464, 957], [621, 957]],
    'fireplace-wall': [[1464, 291], [2048, -250], [2048, 1258], [1464, 957]],
    fireplace: [[1464, 291], [2048, -250], [2048, 1258], [1464, 957]],
  },
  'paint-kitchen': {
    walls: [[463, 171], [1517, 171], [1517, 1210], [463, 1210]],
    'window-wall': [[0, 101], [463, 101], [463, 1290], [0, 1290]],
    'feature-wall': [[1517, 171], [2048, -446], [2048, 1621], [1517, 1210]],
  },
  'paint-bathroom': {
    walls: [[702, 331], [1300, 331], [1300, 1157], [702, 1157]],
    'feature-wall': [[1581, 85], [2048, -587], [2048, 1684], [1581, 1322]],
    pillar: [[1300, 85], [1581, 85], [1581, 1322], [1300, 1322]],
  },
};

const file = 'scenes/baked.json';
const baked = JSON.parse(fs.readFileSync(file, 'utf8'));
for (const [scene, walls] of Object.entries(PLANES)) {
  const { width: w, height: h, items } = baked[scene];
  // An occluder made by paint:edges for an item baked without one
  for (const [id, item] of Object.entries(items)) if (!item.occluder && fs.existsSync(`public/scenes/${scene}/${id}.occluder.png`)) item.occluder = `/scenes/${scene}/${id}.occluder.png`;
  for (const [id, corners] of Object.entries(walls)) {
    if (!items[id]) throw new Error(`${scene}/${id} is not baked`);
    for (const part of items[id].parts) part.plane = { homographyFallback: { corners: corners.map(([x, y]) => ({ xPct: +((x / w) * 100).toFixed(3), yPct: +((y / h) * 100).toFixed(3) })), heightMm: 2700 } };
    if (!items[id].alone && fs.existsSync(`public/scenes/${scene}/${id}.alone.png`)) items[id].alone = { beside: 'ceiling', mask: `/scenes/${scene}/${id}.alone.png` };
  }
}
fs.writeFileSync(file, JSON.stringify(baked, null, 2) + '\n');
console.log(Object.entries(PLANES).map(([s, w]) => `${s}: ${Object.keys(w).join(', ')}`).join('\n'));
