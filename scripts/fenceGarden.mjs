import fs from 'node:fs';

// npm run fences:garden, second half: merges the privacy-fence scene's baked items, made by
// scripts/fenceGarden.py from the client's pictures, into scenes/baked.json (the other scenes stay
// as they are)
const made = JSON.parse(fs.readFileSync('node_modules/.cache/fence-garden.json', 'utf8'));
const path = 'scenes/baked.json';
const all = JSON.parse(fs.readFileSync(path, 'utf8'));
fs.writeFileSync(path, JSON.stringify({ ...all, ...made }, null, 2) + '\n');
console.log(`merged ${Object.keys(made).join(', ')} into ${path}`);
