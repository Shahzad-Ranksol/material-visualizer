import { Material, SurfaceGeometry, SurfaceKind } from '../types';
import type { ColourRange, KeepColour } from './recipeMask';

// The studio's preset scenes. Customers never upload a photo: each scene is a fixed photo (or
// render) whose items were cut out once, offline, in /dev/scenes and saved as masks + planes
// ("baked"), so the studio renders them instantly with no model in the browser.

export type SceneCategory = 'kitchen' | 'kitchen-modern' | 'kitchen-galley' | 'fencing' | 'fencing-garden' | 'fencing-slat' | 'fencing-mesh' | 'fencing-trellis' | 'fencing-rustic' | 'fencing-patio' | 'fencing-patio-vertical' | 'fencing-patio-wall' | 'fencing-patio-louvre' | 'fencing-farm-board' | 'fencing-farm-wire' | 'fencing-farm-rail' | 'fencing-farm-cross' | 'fencing-farm-vinyl' | 'fencing-farm-split' | 'fencing-farm-four' | 'media-wall' | 'cabinet' | 'wardrobe' | 'bathroom' | 'paint' | 'paint-bedroom' | 'paint-living' | 'paint-kitchen' | 'paint-bathroom';

// What an item physically is — which materials make sense on it
export type SurfaceRole = 'front' | 'worktop' | 'splashback' | 'panel' | 'fence' | 'wall' | 'floor' | 'vanity' | 'tile' | 'ceiling';

export interface PctPoint {
  xPct: number;
  yPct: number;
}

/**
 * How the bake tool cuts an item: one SAM cut of the SegFormer class `label` from each of
 * `anchors` (separate runs of cabinets, both sides of a room — a cut keeps only the region
 * connected to its anchor), merged with the `add` polygons, then kept inside `clip` and outside every `subtract`
 * polygon. With `polygonOnly` the item is just its `clip` polygon (flat fronts in a render are
 * exact quads).
 */
/**
 * One traced outline: its points, or with options — `snap: false` keeps it as traced (where two
 * items meet and snapping would pull them apart), `solid` takes it whole even with `intersectCut`
 * (a fence post the cut frays).
 */
export type Outline = PctPoint[] | { points: PctPoint[]; snap?: boolean; solid?: boolean };

/**
 * A `protectSoft` region with options: `local` (px) measures each pixel against the surface's
 * colour around it (a Gaussian of that sigma over the pixels that look like surface) instead of
 * the region's median: for a feathery object (pampas fronds) before a wall whose light varies.
 */
export interface SoftProtect {
  region: PctPoint[][];
  local?: number;
  low?: number;
  high?: number;
}

export interface BakeRecipe {
  label: string;
  anchors: PctPoint[];
  exclude?: PctPoint[];
  // Areas the cut misses that are plainly part of the item (a run SegFormer labels as wall)
  add?: PctPoint[][];
  clip?: PctPoint[];
  subtract?: Outline[];
  polygonOnly?: boolean;
  // Keep the cut's occluders even where `add` paints over them (a tree in front of a fence, a
  // pendant light before a panel). Off by default: SegFormer's stray labels on the item itself
  // would otherwise punch holes in it
  keepOccluders?: boolean;
  // …or keep them only inside these polygons (the plant before the wardrobe's edge)
  keepOccludersIn?: PctPoint[][];
  // The precise way for straight-edged furniture: the item traced as outlines (one per visible
  // run), each side snapped onto the photo's real edge (unless `snap` is false). The cuts from
  // `anchors` then only supply the planes, and `protect` clicks the objects standing in front
  outline?: Outline[];
  // Exact polygons of objects in front, not snapped (a pendant's dome)
  protectShapes?: PctPoint[][];
  // Thin objects too fine for a cut, by their colour against the surface's inside each region (softProtect)
  protectSoft?: (PctPoint[][] | SoftProtect)[];
  snap?: boolean;
  // Keep only what the anchors' cut also covers (the gaps between fence boards)
  intersectCut?: boolean;
  protect?: PctPoint[];
  // …and/or the pixels of one colour range inside a region (green leaves before beige wood)
  // Keep only the pixels of the item's own material inside the outline (fence boards, not the
  // garden through their gaps nor a tree before them); `solid` outlines are exempt
  keepColour?: KeepColour;
  protectColour?: Array<{ region: PctPoint[][]; hueMin?: number; hueMax?: number; minSat?: number; maxSat?: number; minValue?: number; maxValue?: number; blobs?: { minArea: number; maxArea: number; maxAspect: number; core?: { minSat: number; minShare: number } }; spread?: { radius: number; range: ColourRange }; trim?: number }>;
}

export interface SceneItem {
  id: string;
  label: string;
  kind: SurfaceKind;
  role: SurfaceRole;
  recipe: BakeRecipe;
}

export interface Scene {
  id: SceneCategory;
  // The material collection it offers (scenes.ts: the three kitchens share 'kitchen'); default its id
  collection?: SceneCategory;
  title: string;
  tagline: string;
  photo: string;
  thumbnail: string;
  credit: string;
  // A supplied render, or a free-licence photo standing in for one
  source: 'client' | 'unsplash';
  // The picture is never cut: its frame takes the photo's own shape at every screen size, as large
  // as the screen leaves room for (else the frame's shape is fixed and the photo covers it)
  whole?: boolean;
  items: SceneItem[];
  // A scene the client pictured in every combination it offers (the privacy fence's posts and
  // boards): each is shown as their picture, whole, never rendered over (scenes/scenePictures.ts)
  pictures?: ScenePictures;
}

/**
 * The client's pictures of a scene, one per combination of finishes on `items`: `files` by key
 * (each item's material in `items` order, joined by '+'), `shown` the photo's own combination.
 * A combination with no picture is never offered.
 */
export interface ScenePictures {
  items: string[];
  shown: Record<string, string>;
  files: Record<string, string>;
}

// One plane of a baked item: its mask (white on black PNG) and fitted geometry
export interface BakedPart {
  mask: string;
  plane: SurfaceGeometry | null;
}

export interface BakedItem {
  parts: BakedPart[];
  occluder: string | null;
  // Its mask while the item `beside` it has no finish (a wall under a bare ceiling: a soft edge)
  alone?: { beside: string; mask: string };
  confidence: number;
  // Edited by hand in the Area Editor after the automatic cut
  edited: boolean;
  bakedAt: string;
}

export interface BakedScene {
  width: number;
  height: number;
  analysisVersion: string;
  items: Record<string, BakedItem>;
}

export type BakedScenes = Partial<Record<SceneCategory, BakedScene>>;

// A catalogue material plus where it belongs in the studio
export interface StudioMaterial extends Material {
  // The scene collection it is shown in ('room' = shared wall/floor finishes)
  collection: SceneCategory | 'room';
  roles: SurfaceRole[];
  tag?: 'Bestseller' | 'New' | 'Trending';
  // A paint shade: its code ("HP0357") and colour family (the step's tabs)
  code?: string;
  family?: string;
  // The finish the picture already shows (the fencing photo's cedar, in which every fence design is
  // drawn): nothing is recoloured, so the timber and a wired fence's galvanised mesh stay as they are
  asDrawn?: boolean;
}

// A generated design style, as shipped: the patch drawn over the photo at `rect`, and the
// style's own baked items (their masks and planes follow the new shape)
export interface StyleBake {
  rect: { x: number; y: number; w: number; h: number };
  patch: string;
  // The design as drawn in other finishes (material id → patch at the same rect): the client's own
  // picture of it in that colour, shown as it is instead of recolouring `patch`
  variants?: Record<string, string>;
  provider: string;
  prompt: string;
  createdAt: string;
  items: Record<string, BakedItem>;
}

// scene → `${groupId}--${optionId}` → bake
export type StyleBakes = Partial<Record<SceneCategory, Record<string, StyleBake>>>;
