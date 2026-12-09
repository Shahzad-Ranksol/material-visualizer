import { BakeRecipe, SceneCategory } from './types';

// Design styles: whole-item redesigns (another fence type, another door style) generated once,
// offline, by an image AI inside the item's area (/dev/styles), curated, blended seamlessly and
// shipped as patches. Customers pick a style, then a finish for it, as for any item.

export interface StyleGroup {
  id: string;
  sceneId: SceneCategory;
  label: string;
  // The scene items the style replaces (their union is the area the AI may change)
  itemIds: string[];
  // 'outline': the AI may change the items' whole traced outlines, gaps included (a solid fence in
  // place of pickets), not just their baked masks
  region?: 'outline';
  // What the scene as photographed is called among the designs (default "As shown")
  baseLabel?: string;
}

export interface StyleOption {
  id: string;
  groupId: string;
  label: string;
  // What the AI is asked for. Every prompt also gets the shared instructions in
  // `generationPrompt`: same camera, same light, only inside the masked area, neutral finish
  prompt: string;
  // The new material, in place of the shared "light, neutral, unfinished" one — where the finish
  // must be told apart from what shows through the design (pickets before a beige shed wall)
  material?: string;
  // Per-item recipe changes for baking this style (a picket fence's gaps)
  recipeOverrides?: Record<string, Partial<BakeRecipe>>;
  // Its committed design was generated on an older photo of the scene and no longer fits (it
  // shows what used to stand in front): not offered until it is generated again in /dev/styles
  stale?: string;
}

/** The option every group starts with: the scene as photographed. */
export const ORIGINAL = 'original';

export const STYLE_GROUPS: StyleGroup[] = [
  { id: 'fence', sceneId: 'fencing', label: 'Fence style', itemIds: ['left-fence', 'right-fence'], region: 'outline', baseLabel: 'Picket' },
  { id: 'kitchen-doors', sceneId: 'kitchen', label: 'Door style', itemIds: ['wall-cabinets', 'tall-units', 'base-cabinets', 'island'] },
  { id: 'kitchen-worktop', sceneId: 'kitchen', label: 'Worktop', itemIds: ['worktop'] },
  { id: 'kitchen-splashback', sceneId: 'kitchen', label: 'Splashback', itemIds: ['splashback'] },
  { id: 'media-panel', sceneId: 'media-wall', label: 'Feature wall', itemIds: ['feature-panel'] },
  { id: 'wardrobe-doors', sceneId: 'wardrobe', label: 'Door style', itemIds: ['doors'] },
  { id: 'sideboard-fronts', sceneId: 'cabinet', label: 'Front style', itemIds: ['sideboard'] },
];

// A redesigned fence is keyed by its new material's colour, which the prompt asks to be light and
// neutral: pale wood in sun and shade, never strongly saturated. What shows through a design (the
// hedge, the agaves, the house's white wall, the gravel) is tuned out per design after generating
export const PALE_BOARDS = { hueMin: 10, hueMax: 55, minSat: 0.08, maxSat: 0.6, minValue: 0.25, maxHole: 40 };
const paleFence = { keepColour: PALE_BOARDS, intersectCut: false };
const fenceOverrides = { 'left-fence': paleFence, 'right-fence': paleFence };

export const STYLE_OPTIONS: StyleOption[] = [
  // Fencing: the client's styles (Styles.pdf, then the Diamond lattice): the photo's own picket
  // ("Picket"), then these four, taken from the client's own pictures of them, each colour as
  // photographed (npm run fences:refs)
  {
    id: 'herringbone',
    groupId: 'fence',
    label: 'Herringbone',
    prompt:
      'a solid fence of herringbone columns: diagonal boards in mixed cedar tones from blond to dark brown with the odd charred black board, each column the other way to its neighbours, in a slim black steel frame',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'wired',
    groupId: 'fence',
    label: 'Wired',
    prompt:
      'a timber-framed wire fence: a capping rail, a bottom rail and square posts at the ends, filled with square welded wire mesh; the garden behind shows through the mesh',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'slat',
    groupId: 'fence',
    label: 'Geometric slat',
    prompt:
      'a timber slat fence on feet: in each panel a central triangle of horizontal slats, diagonal slats either side of it and horizontal slats in the lower corners, inside a frame of capping rail, bottom rail and end posts; the garden behind shows between the slats',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'lattice',
    groupId: 'fence',
    label: 'Diamond lattice',
    prompt:
      'a solid fence of vertical boards behind a dark-stained cross-braced lattice of diagonal timbers forming diamonds, with a capping rail, a bottom rail and square posts at the path',
    recipeOverrides: fenceOverrides,
  },

  // Kitchen
  { id: 'slab', groupId: 'kitchen-doors', label: 'Slab', prompt: 'flat slab cabinet doors and drawer fronts with no frame or panel, thin shadow gaps between doors, keep the same handles' },
  { id: 'fluted', groupId: 'kitchen-doors', label: 'Fluted', prompt: 'cabinet doors with fine vertical fluted reeding across the whole front, drawer fronts plain, keep the same handles' },
  { id: 'thick-stone', groupId: 'kitchen-worktop', label: 'Thick stone', prompt: 'a 40 mm thick stone worktop with a square edge in place of the timber worktop', stale: 'made on the photo with the vases: shows the old surface where they stood' },
  { id: 'herringbone-tile', groupId: 'kitchen-splashback', label: 'Herringbone tile', prompt: 'a herringbone pattern of small rectangular tiles with thin grout lines', stale: 'made on the photo with the vases: shows the old surface where they stood' },
  { id: 'zellige', groupId: 'kitchen-splashback', label: 'Zellige', prompt: 'handmade square zellige tiles with uneven glaze and soft edges', stale: 'made on the photo with the vases: shows the old surface where they stood' },
  { id: 'full-slab', groupId: 'kitchen-splashback', label: 'Full-height slab', prompt: 'a single seamless stone slab splashback with no grout lines', stale: 'made on the photo with the vases: shows the old surface where they stood' },

  // Media wall
  { id: 'wide-slats', groupId: 'media-panel', label: 'Wide slats', prompt: 'wide 60 mm vertical timber slats with deep shadow gaps' },
  { id: 'stone-slab', groupId: 'media-panel', label: 'Stone slab', prompt: 'one large book-matched stone slab panel with a flush edge' },
  { id: 'panelled', groupId: 'media-panel', label: 'Panelled', prompt: 'a flat wall with a grid of shallow rectangular wall panelling mouldings' },

  // Wardrobe
  { id: 'slab', groupId: 'wardrobe-doors', label: 'Slab', prompt: 'flat slab wardrobe doors with no frame or panel, keep the two mirrors and the bar handles' },
  { id: 'shaker', groupId: 'wardrobe-doors', label: 'Shaker', prompt: 'shaker-style wardrobe doors with a recessed centre panel and simple frame, keep the two mirrors and the bar handles' },

  // Sideboard
  { id: 'fluted', groupId: 'sideboard-fronts', label: 'Fluted', prompt: 'fine vertical fluted reeding across all sideboard doors and drawer fronts, keep the open niche' },
  { id: 'cane', groupId: 'sideboard-fronts', label: 'Rattan cane', prompt: 'sideboard doors with woven rattan cane panels set in a slim frame, keep the open niche' },
];

/**
 * The full instruction sent with a photo and a mask. Styles are generated in a light, neutral,
 * unfinished material so the studio's finishes can then be applied on top under the room's light.
 */
export const generationPrompt = (option: StyleOption, group: StyleGroup): string =>
  [
    `Edit this photo: replace only the ${group.label.toLowerCase()} inside the masked area with ${option.prompt}.`,
    option.material ?? 'Make it a light, neutral, unfinished material (pale natural wood or matt off-white) — no strong colour.',
    'Keep the exact camera, perspective, scale and lighting of the photo; keep every shadow direction.',
    'Change nothing outside the masked area. Objects in front of the area (plants, lamps, vases, knobs on other items) must stay exactly as they are.',
    'Photorealistic, like a professional interior or architectural photograph.',
  ].join(' ');

export const groupsFor = (sceneId: string) => STYLE_GROUPS.filter((g) => g.sceneId === sceneId);
export const optionsFor = (groupId: string) => STYLE_OPTIONS.filter((o) => o.groupId === groupId);
export const groupOfItem = (sceneId: string, itemId: string) => STYLE_GROUPS.find((g) => g.sceneId === sceneId && g.itemIds.includes(itemId));
export const styleKey = (groupId: string, optionId: string) => `${groupId}--${optionId}`;
