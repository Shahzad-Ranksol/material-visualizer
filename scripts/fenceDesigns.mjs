import fs from 'node:fs';

// npm run fences:draw, second half: merges the designs scripts/fenceDesigns.py drew into
// scenes/styles.baked.json (the fencing scene's entries; the other scenes stay as they are), and
// their baked light into scenes/intrinsics.json. Fence designs the script no longer draws are
// dropped from both
const cache = 'node_modules/.cache/fence-designs.json';
const path = 'scenes/styles.baked.json';
const { styles: drawn, light, designs } = JSON.parse(fs.readFileSync(cache, 'utf8'));
const current = (entries = {}) => Object.fromEntries(Object.entries(entries).filter(([key]) => !key.startsWith('fence--') || designs.includes(key)));
const all = JSON.parse(fs.readFileSync(path, 'utf8'));
all.fencing = { ...current(all.fencing), ...drawn };
fs.writeFileSync(path, JSON.stringify(all, null, 2) + '\n');
console.log(`merged ${Object.keys(drawn).join(', ')} into ${path}`);
// …and their baked light into the scene's intrinsics index
const lightPath = 'scenes/intrinsics.json';
const index = JSON.parse(fs.readFileSync(lightPath, 'utf8'));
index.fencing.styles = { ...current(index.fencing.styles), ...light };
fs.writeFileSync(lightPath, JSON.stringify(index, null, 2) + '\n');
console.log(`merged their light into ${lightPath}`);
