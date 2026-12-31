import { ColourRange } from './recipeMask';

// Accuracy checks for the baked items (tests/unit/bakedAccuracy.test.ts, scripts/sceneQa.ts),
// keyed `scene/item` for the scene's own bake and `scene/group--option/item` for a style's bake.
// Points are photo pixels, checked against where the item actually paints (its parts × (1 −
// occluder)), on the photo the customer sees (the composed photo for a style):
// - `include`: must be painted (alpha ≥ 0.5) — the item itself, its rails, caps and posts
// - `exclude`: must not be painted (alpha ≤ 0.1) — what is behind or in front of it
// - `foreign`: colours that are never the item; at most `maxForeign` of its painted pixels may be
//   one of them (a fence painted over the garden through its gaps, or over a tree)

export interface ItemQa {
  include?: Array<[number, number]>;
  exclude?: Array<[number, number]>;
  foreign?: ColourRange[];
  maxForeign?: number;
  // A known, explained shortfall: the check is expected to fail until it is fixed (and fails
  // the suite once it passes, so the note gets removed)
  knownIssue?: string;
}

// Garden and foliage: green in sun or shade, and near-black shadow deep in the leaves
const FOLIAGE: ColourRange[] = [{ hueMin: 65, hueMax: 170, minSat: 0.25, minValue: 0.1 }, { maxValue: 0.08 }];

// The picket fence (1600 × 1600 photo): between the pickets' rounded tops the hedge and, on the
// right, the neighbour's cedar fence stand above the rail; through the gaps the hedge, agaves and
// gravel, and near the ground the dark shadow behind the boards; the path through the gate gap
const LEFT_EXCLUDE: Array<[number, number]> = [[51, 990], [158, 990], [86, 1150], [158, 1150], [230, 1150], [86, 1240], [740, 960]];
const RIGHT_EXCLUDE: Array<[number, number]> = [[1132, 990], [1516, 990], [1400, 955], [1551, 990], [830, 1150], [880, 1200]];

export const SCENE_QA: Record<string, ItemQa> = {
  // The paint rooms. Bedroom: the wall under the far globe and behind the big lamp's neck, beside the
  // window and between the stool and the panel; never the lamps, the curtain, the skirting, the shelf
  'paint-bedroom/walls': { include: [[400, 300], [75, 300], [100, 595], [600, 400], [310, 400], [600, 250]], exclude: [[190, 400], [712, 260], [495, 500], [560, 505], [640, 480], [350, 612], [175, 590], [30, 250]] },
  'paint-bedroom/feature-wall': { include: [[1000, 300], [847, 484], [1217, 545], [1350, 650], [1220, 690], [800, 400]], exclude: [[833, 455], [1243, 500], [1000, 500], [1245, 590], [1160, 650], [1300, 740], [1240, 700]] },
  // The panel between its brown shapes; never them, the TV, its sound bar or the glass lamp
  'paint-bedroom/media-wall': { include: [[12, 60], [48, 150], [60, 130], [45, 260], [58, 320], [50, 420], [68, 440], [5, 575]], exclude: [[5, 25], [28, 70], [34, 160], [59, 220], [10, 280], [28, 260], [43, 320], [67, 380], [15, 430], [58, 494], [20, 510], [50, 560], [90, 300]] },
  'paint-bedroom/ceiling': { include: [[400, 60], [1000, 40], [640, 140], [711, 120], [718, 120]], exclude: [[715, 52], [197, 92], [473, 133], [1200, 120], [300, 200], [714, 120]] },
  // Living room: the wall inside the floor lamp's arm, among and beside the dried flowers, round the
  // mirror, between the arches; the pendants' edges; never frames, doors, sconces, cushions, sofa
  'paint-living/walls': { include: [[440, 600], [50, 900]], exclude: [[25, 170], [22, 330], [465, 410], [200, 600], [520, 500], [1950, 600]] },
  'paint-living/fireplace-wall': { include: [[1766, 711], [1470, 480], [1500, 330], [1660, 520], [1760, 647], [1735, 650], [1950, 600], [1644, 800], [1507, 366], [1496, 405], [1530, 320], [1624, 330], [1758, 400], [1780, 369], [1899, 383], [1476, 760], [1487, 540]], exclude: [[1996, 704], [1774, 700], [1826, 480], [1560, 700], [1690, 600], [1690, 685], [1900, 730], [1515, 370], [1577, 300], [1770, 392], [1910, 430], [2004, 712], [1482, 760], [1482, 850], [440, 600]] },
  // Its shelf to the rounded end, the surround's inner jamb and both feet; never the opening, the fire, the hearth, the candle
  'paint-living/fireplace': { include: [[1620, 719], [1638, 730], [1900, 725], [2040, 735], [1660, 800], [1730, 1000], [1670, 1040], [1800, 850], [2000, 1000], [1965, 1190], [2040, 1240]], exclude: [[1800, 900], [1920, 1000], [1770, 1000], [1940, 1100], [1800, 1100], [1960, 1230], [2004, 712], [1644, 850], [1625, 760], [1690, 700]] },
  'paint-living/feature-wall': { include: [[900, 480], [1445, 575], [1250, 350], [825, 317], [900, 760], [660, 500], [1190, 700], [928, 520], [956, 487], [986, 467], [1183, 895], [706, 380], [1246, 418], [649, 525]], exclude: [[714, 372], [966, 373], [990, 425], [1238, 424], [630, 500], [653, 500], [640, 560], [770, 600], [1330, 600], [1044, 700], [840, 365], [1115, 415], [842, 310], [641, 500], [680, 850], [760, 900], [890, 830], [1400, 630], [1320, 900], [1451, 890], [1204, 912], [1200, 948], [1177, 865], [913, 830], [913, 870], [900, 806], [660, 800], [870, 808]] },
  'paint-living/ceiling': { include: [[700, 100], [1200, 100], [920, 289], [845, 100], [838, 100], [1112, 100], [1120, 100]], exclude: [[1012, 260], [870, 262], [1146, 262], [1014, 100], [841, 100], [1116, 200], [300, 300], [841, 120], [896, 120]] },
  // The pier behind the clear bottle; never the tube, the boards, the vases, the tall unit's worn side
  'paint-kitchen/walls': { include: [[1000, 300], [900, 850], [625, 390], [1240, 440], [1100, 800], [470, 300]], exclude: [[520, 400], [580, 400], [1170, 900], [578, 920], [580, 800], [1290, 450], [1275, 850], [700, 600], [775, 900], [740, 440]] },
  'paint-kitchen/window-wall': { include: [[60, 400], [350, 300], [350, 700], [440, 400], [400, 900], [420, 1060]], exclude: [[200, 500], [354, 900], [250, 1300], [420, 975], [430, 1130], [700, 1010]] },
  'paint-kitchen/feature-wall': { include: [[1700, 500], [1700, 1000], [2020, 800], [1640, 1250]], exclude: [[1900, 700], [1812, 700], [1450, 900], [1700, 1400]] },
  'paint-kitchen/ceiling': { include: [[900, 80], [400, 60], [1550, 80]], exclude: [[150, 100], [900, 250], [1700, 200]] },
  // What shows in the mirrors is painted too; their frames, the downlights and the tap never
  'paint-bathroom/walls': { include: [[850, 500], [1280, 500], [900, 1100], [1800, 600], [760, 720]], exclude: [[1160, 884], [1126, 960], [1050, 700], [900, 980], [1120, 1140], [1262, 950], [800, 1010], [1850, 600]] },
  'paint-bathroom/feature-wall': { include: [[1950, 400], [1610, 600], [1960, 1000], [1950, 1510]], exclude: [[1850, 600], [1700, 600], [1799, 984], [1690, 1000], [1797, 1130], [1870, 1190], [1900, 1300]] },
  'paint-bathroom/pillar': { include: [[1450, 500], [1308, 700], [1400, 1250], [1700, 500]], exclude: [[1600, 1130], [1800, 600], [1530, 960], [1400, 1060], [1450, 1335]] },
  'paint-bathroom/ceiling': { include: [[900, 200], [1050, 520], [1800, 250], [1500, 40]], exclude: [[699, 34], [1162, 145], [1141, 230], [1120, 306], [1057, 453], [1814, 146], [1125, 545], [600, 250]] },
  // The boards, their rounded tops and pale rims, the top rail between them, the feet by the soil
  'fencing/left-fence': {
    include: [[33, 1100], [68, 1150], [140, 1060], [740, 1150], [35, 978], [35, 975], [51, 1006], [51, 1012], [285, 1290]],
    exclude: LEFT_EXCLUDE,
    foreign: FOLIAGE,
    maxForeign: 0.005,
  },
  'fencing/right-fence': {
    include: [[913, 1150], [1150, 1100], [1530, 1100], [1534, 975], [1132, 1008], [1516, 1008], [1185, 1290]],
    exclude: RIGHT_EXCLUDE,
    foreign: FOLIAGE,
    maxForeign: 0.005,
  },
  // The client's designs, from their own pictures (scripts/fenceFromRefs.py): the fence, never the
  // path through the (wider) opening, the garden above or the lawn below. Herringbone is solid
  // inside its steel frame
  'fencing/fence--herringbone/left-fence': { include: [[300, 1100], [600, 1250], [50, 1000], [680, 1150]], exclude: [[300, 950], [800, 1150], [300, 1340], [710, 1150]] },
  'fencing/fence--herringbone/right-fence': { include: [[1300, 1100], [930, 1200], [1550, 1290]], exclude: [[1300, 960], [870, 1150], [1300, 1340]] },
  // Wired and Geometric slat: the frame and the slats are the fence; the garden seen through them,
  // and the mesh (galvanised in every colour), are not (rails, the posts at the opening; a mesh
  // square's middle; the opening beside the posts)
  'fencing/fence--wired/left-fence': { include: [[300, 1000], [300, 1305], [657, 1100]], exclude: [[313, 1100], [790, 1150], [300, 950], [300, 1345], [700, 1100]] },
  'fencing/fence--wired/right-fence': { include: [[1300, 1000], [1300, 1305], [940, 1100]], exclude: [[1300, 1100], [860, 1150], [1300, 950], [1300, 1345], [900, 1100]] },
  'fencing/fence--slat/left-fence': { include: [[300, 1003], [673, 1100]], exclude: [[790, 1150], [300, 950], [300, 1345], [720, 1100]] },
  'fencing/fence--slat/right-fence': { include: [[1300, 1003], [935, 1100]], exclude: [[860, 1150], [1300, 950], [1300, 1345], [890, 1100]] },
  // The diamond lattice: each solid run inside its rails and posts, not the hedge above, the lawn below or the path
  'fencing/fence--lattice/left-fence': { include: [[300, 1150], [650, 1250], [50, 1050], [670, 1100]], exclude: [[300, 950], [300, 1340], [790, 1150], [700, 1150]] },
  'fencing/fence--lattice/right-fence': { include: [[1300, 1150], [930, 1250], [1550, 1280], [915, 1100]], exclude: [[1300, 960], [870, 1150], [1300, 1340], [890, 1100]] },
  // The privacy fence (from where the client's pictures differ): the boards, and the posts with their
  // frame, each without the other; not the planting above, the paving or the gravel in front
  'fencing-garden/boards': { include: [[200, 700], [500, 650], [720, 600], [950, 450], [1150, 350]], exclude: [[300, 250], [600, 1100], [1000, 800], [100, 1050], [700, 1200], [330, 700], [648, 600]] },
  'fencing-garden/posts': { include: [[330, 700], [648, 600], [780, 600], [330, 500]], exclude: [[300, 250], [600, 1100], [1000, 800], [200, 700], [500, 650]] },
  // The back garden's other designs (npm run fences:garden): the fence, not the garden, path or house;
  // the slats' back run by the house (fix_back) is part of it
  'fencing-slat/fence': { include: [[1000, 262], [1100, 252], [300, 700], [600, 560], [900, 420], [1100, 340]], exclude: [[330, 250], [600, 1100], [1000, 800], [700, 1200]] },
  // The mesh fence's posts only: its black mesh panels are the same in every picture
  'fencing-mesh/mesh-posts': { include: [[320, 520], [600, 500], [810, 450], [957, 450]], exclude: [[450, 550], [700, 450], [330, 250], [600, 1100], [1000, 800]] },
  'fencing-trellis/fence': { include: [[250, 700], [700, 460], [1000, 330]], exclude: [[330, 250], [600, 1100], [1000, 800], [700, 1200]] },
  'fencing-rustic/fence': { include: [[300, 700], [800, 420]], exclude: [[330, 250], [600, 1100], [1000, 800], [700, 1200]] },
  // The patio screen: both runs, a post and a cap; not the trees, the house, the bench or the paving
  'fencing-patio/fence': { include: [[100, 500], [250, 600], [600, 470], [900, 450], [196, 500], [205, 302]], exclude: [[300, 250], [700, 900], [1100, 500], [400, 760], [1000, 700]] },
  // Kitchen: warm cream paint in shadow is painted (it used to pass for brass and stay cream), the
  // brass knobs are not
  'kitchen/island': { include: [[600, 839], [900, 839], [1050, 815], [1052, 825], [1048, 835], [1055, 805], [1087, 650], [1087, 810], [383, 591], [250, 839], [1070, 839]], exclude: [[391, 590], [413, 590], [653, 590], [916, 590]] },
  // …and the cornice's lit top lip, and the white edges at the worktop's two ends
  // (and the side panels' sloped feet, the left one's side to x 180) — not the wall above the cornice's corner return
  'kitchen/tall-units': { include: [[1170, 490], [150, 491], [179, 420], [60, 119], [1250, 119], [160, 489], [1190, 492], [1153, 395], [1155, 405], [1152, 485], [118, 678], [125, 680], [122, 690], [131, 696], [137, 696]], exclude: [[51, 231], [65, 231], [1264, 232], [1279, 232], [51, 491], [160, 121], [1172, 122]] },
  // The top lip; round the pendants' shades only the shades and fittings are kept (no cream rim)
  'kitchen/wall-cabinets': { include: [[440, 145], [450, 145], [300, 129], [445, 240], [912, 200]], exclude: [[233, 372], [393, 372], [1083, 372], [1097, 372], [936, 372]] },
  // …and the mantel's lit ends and the right pilaster's side face, beside the wall cabinets and the tiles
  'kitchen/canopy': { include: [[539, 420], [791, 340], [793, 470], [600, 121], [552, 215], [555, 236], [530, 240], [780, 242], [461, 242], [464, 266], [467, 340], [468, 340], [467, 450], [468, 450], [468, 300], [865, 300], [865, 350], [861, 450]], exclude: [[866, 450], [488, 200], [488, 150], [843, 200], [843, 150], [808, 176], [470, 167], [819, 170], [868, 170], [464, 170], [513, 170]] },
  'kitchen/splashback': { include: [[460, 450], [300, 430]], exclude: [[467, 450], [468, 450]] },
  // The island's bevelled corner is the island's, not the floor's
  'kitchen/floor': { include: [[1092, 810], [600, 860]], exclude: [[1087, 810], [1087, 760], [250, 839], [1070, 839]] },
  // …and its lit end panel beside the right larder
  // The worktop runs into the range's sides (only the traced range is kept) and its front edge to
  // x 1192 at the right end; the range itself is not worktop
  // …and the island top's lit back edge (y 521–523) under the range and before the base cabinets
  'kitchen/worktop': { include: [[550, 490], [778, 490], [1190, 498], [600, 522], [700, 522], [900, 522]], exclude: [[600, 480], [650, 510], [600, 519], [1190, 490]] },
  'kitchen/base-cabinets': { include: [[1187, 600], [1190, 650]], exclude: [[188, 571], [188, 635], [265, 523], [1139, 524], [1141, 635], [1065, 523]] },
  // The door styles' base runs: the end stiles beside the larders and the rail under the worktop
  // (their style bakes once left these in the old cream; filled from the base fronts)
  'kitchen/kitchen-doors--slab/base-cabinets': { include: [[143, 600], [143, 520], [1188, 600], [1188, 540], [300, 504], [900, 504]] },
  'kitchen/kitchen-doors--fluted/base-cabinets': { include: [[143, 600], [143, 520], [1188, 600], [1188, 540], [300, 504], [900, 504]] },
  // Beside the right-hand pendant: the door styles' wall-cabinet occluders were a rough cut of the
  // lamp, wider than it, leaving the design's unpainted surface around it; now the base's clean one
  'kitchen/kitchen-doors--slab/wall-cabinets': { include: [[889, 178], [890, 180], [875, 240]] },
  'kitchen/kitchen-doors--fluted/wall-cabinets': { include: [[889, 178], [890, 180], [875, 240]] },
  // Modern kitchen: the plain wall behind the worktop is splashback (one protect click took it as an
  // object once), the pampas grass, tap, pan and vase before it are not; the induction hob is not worktop
  // The back wall's strip beside the window runs up to the ceiling; above it is ceiling, right of it
  // the window wall. Between the pampas fronds it is wall (the fronds themselves are kept)
  'kitchen-modern/splashback': { include: [[700, 520], [200, 500], [1000, 560], [1210, 160], [1210, 300], [1190, 480], [1186, 600]], exclude: [[400, 520], [334, 610], [945, 620], [1300, 560], [1210, 130], [1260, 300], [1196, 520]] },
  // Only the hob's glass is kept: its light rim and the worktop round it take the finish
  'kitchen-modern/worktop': { include: [[200, 690], [1400, 680], [700, 645], [766, 639], [880, 646], [992, 642]], exclude: [[880, 641], [945, 620], [800, 640]] },
  // The oak panel's dark side face beside the wall cabinets
  'kitchen-modern/end-panel': { include: [[249, 200], [252, 300]] },
  'kitchen-modern/base-cabinets': { include: [[880, 770], [430, 880], [1420, 900]] },
  // Galley: the hob, toaster and tap are not worktop; the fluted glass is not wall cabinet
  'kitchen-galley/worktop': { include: [[420, 1050], [1180, 900], [1200, 772], [650, 787], [580, 820], [400, 817], [350, 812], [600, 760]], exclude: [[680, 744], [533, 746], [1052, 712], [255, 810], [350, 800], [500, 770]] },
  // The floor meets the base run, the island and the waterfall with no seam of old floor between
  'kitchen-galley/floor': { include: [[655, 1100], [683, 1050], [1200, 1037], [1000, 970], [1580, 890], [1470, 866]], exclude: [[640, 1100], [1000, 960], [1470, 856], [1580, 878], [1520, 866]] },
  // The splashback ends at the end wall's corner and above the worktop's traced back edge; the
  // window frame left of it is neither
  'kitchen-galley/splashback': { include: [[500, 770], [700, 728]], exclude: [[745, 700], [290, 700], [600, 760], [350, 810]] },
  // …the end box over the hood down to its foot, its side strip and the shelf under the hood are
  // (its steel front is not); the long upright drawer handle and the island's and pantry's brass
  // stay; the island starts at its narrow end door; the doorway's white architrave is no pantry
  'kitchen-galley/wall-cabinets': { include: [[390, 300], [670, 570], [725, 600], [740, 600], [690, 646], [700, 390]], exclude: [[560, 330], [696, 605], [730, 400], [720, 385]] },
  'kitchen-galley/base-cabinets': { include: [[650, 900], [640, 1100]], exclude: [[684, 936], [655, 1100], [650, 784]] },
  'kitchen-galley/island': { include: [[918, 790], [980, 850]], exclude: [[1010, 792], [951, 766]] },
  'kitchen-galley/tall-units': { include: [[840, 700], [975, 600]], exclude: [[782, 700], [858, 720], [800, 571]] },
  // The door's foot and the right wall's skirting are not floor
  'wardrobe/floor': { include: [[1500, 950], [800, 1000]], exclude: [[110, 995], [150, 962], [1540, 895], [1500, 860]] },
  // The door casing's plinth block is not wall
  'cabinet/wall': { include: [[250, 500]], exclude: [[155, 840]] },
  // The objects in the niche are not sideboard (the candle's right half and lid, the gnome's hat,
  // the glasses' rims, the cable down to them); the niche around them is
  'cabinet/sideboard': { include: [[700, 380], [790, 470], [450, 450]], exclude: [[764, 406], [760, 420], [760, 383], [665, 451], [718, 541], [716, 521], [760, 505], [785, 520]] },
  // The parquet in the shadow under the sideboard is floor, its black frame is not
  'cabinet/floor': { include: [[700, 772], [700, 780], [700, 788], [500, 785]], exclude: [[700, 759], [700, 761], [700, 799], [700, 801], [700, 803], [700, 804]] },
};
