import fs from 'node:fs';

// npm run fences:refs, second half: merges the designs scripts/fenceFromRefs.py made from the
// client's pictures into scenes/styles.baked.json (the fencing scene's entries; the other scenes
// stay as they are). Fence designs no longer made are dropped, and so is any fence design's baked
// light in scenes/intrinsics.json: they are shown as drawn in every colour, never rendered over
const cache = 'node_modules/.cache/fence-designs.json';
const path = 'scenes/styles.baked.json';
const { styles: made, light, designs } = JSON.parse(fs.readFileSync(cache, 'utf8'));
const keep = (entries = {}, ids) => Object.fromEntries(Object.entries(entries).filter(([key]) => !key.startsWith('fence--') || ids.includes(key)));
const all = JSON.parse(fs.readFileSync(path, 'utf8'));
all.fencing = { ...keep(all.fencing, designs), ...made };
fs.writeFileSync(path, JSON.stringify(all, null, 2) + '\n');
console.log(`merged ${Object.keys(made).join(', ')} into ${path}`);
const lightPath = 'scenes/intrinsics.json';
const index = JSON.parse(fs.readFileSync(lightPath, 'utf8'));
index.fencing.styles = { ...keep(index.fencing.styles, Object.keys(light)), ...light };
fs.writeFileSync(lightPath, JSON.stringify(index, null, 2) + '\n');
console.log(`updated ${lightPath}`);
