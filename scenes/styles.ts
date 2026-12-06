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
  // Fencing: in place of the photo's pickets ("Picket"), over the same length and height
  {
    id: 'chevron',
    groupId: 'fence',
    label: 'Chevron',
    prompt:
      'a solid modern chevron timber fence: each panel between slim square posts is made of diagonal boards meeting in a V (herringbone) down the middle of the panel, boards tight with thin shadow lines, a flat top rail level with the tops of the old pickets, no gaps to see through',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'diamond',
    groupId: 'fence',
    label: 'Diamond lattice',
    prompt:
      'a solid timber fence of tight vertical boards with a bold diamond lattice of crossed diagonal battens fixed over the boards, between square posts, a flat top rail level with the tops of the old pickets, no gaps to see through',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'peaked-herringbone',
    groupId: 'fence',
    label: 'Peaked herringbone',
    prompt:
      'a solid timber fence of narrow vertical columns, each column made of diagonal boards rising to a ridge down its middle (herringbone) and cut to a point at the top, so the fence top is a row of points, no posts showing, no gaps to see through',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'peaked-diamond',
    groupId: 'fence',
    label: 'Peaked diamond',
    prompt:
      'a solid fence of pale vertical cedar boards with dark stained diagonal battens crossing over them in tall diamonds, the top of the fence cut along the battens into a row of points, no gaps to see through',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'two-tone-chevron',
    groupId: 'fence',
    label: 'Two-tone chevron',
    prompt:
      'a solid chevron timber fence: in each panel between square posts diagonal boards meet in a V pointing down the middle of the panel, alternating dark and light timber boards, under a flat capping rail, no gaps to see through',
    recipeOverrides: fenceOverrides,
  },
  {
    id: 'wired',
    groupId: 'fence',
    label: 'Wired',
    prompt:
      'a post-and-wire fence: slim square timber posts about every 1.5 m with a thin timber top rail level with the tops of the old pickets, and galvanised welded wire mesh (a 5 by 10 cm grid of thin steel wire) stretched between the posts; the gravel garden, the plants and the path behind are clearly visible through the mesh',
    material: 'The posts and rail are pale natural timber; the wire is thin, silver-grey galvanised steel.',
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
