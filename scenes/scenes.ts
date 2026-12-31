import { Outline, PctPoint, Scene, SceneCategory } from './types';
import photos from './photos.json';
import garden from './fencingGarden.json';
import gardenStyles from './fencingStyles.json';
import { assetUrl } from './assetUrl';

// The five preset scenes and the items a customer can re-finish in each. Coordinates are
// fractions of the photo. Each item's `recipe` is what /dev/scenes runs to bake it.

const p = (xPct: number, yPct: number): PctPoint => ({ xPct, yPct });
const rect = (x0: number, y0: number, x1: number, y1: number): PctPoint[] => [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)];

// Pixel coordinates on a photo of the given size, for outlines traced on the photo itself
const px = (w: number, h: number) => (x: number, y: number): PctPoint => ({ xPct: x / w, yPct: y / h });
const W = px(1600, 1067); // wardrobe photo
const K = px(1344, 885); // the client's kitchen render
const U = px(1600, 1136); // the client's modern U-shaped kitchen render
const G = px(1600, 1280); // the client's galley kitchen render

// The kitchen island: its oak top (seen from slightly above) and its painted body
// (its back edge, the lit lip under the range and before the base cabinets, is at y 521: from y 524
// a 3 px strip of the old oak ran the island's length behind a new top)
const ISLAND_TOP = [K(300, 523.5), K(309, 521), K(1011, 521), K(1020, 523.5), K(1097, 548), K(1097, 560), K(231, 560), K(231, 548)];
// Traced exactly, not snapped: snapping pulled the right side onto the strong edge at x 1085 and
// left the 3 px highlight on the island's bevelled corner (x 1086–1088) out of the island, and in
// the floor beside it
const ISLAND_BODY = [K(242.5, 560), K(1089, 560), K(1089, 840), K(242.5, 840)];
const ISLAND_SHAPE = { points: ISLAND_BODY, snap: false };
// Its two feet stand 2 px lower than the plinth between them (to y 840, photo px)
const ISLAND_FEET = [
  { points: [K(243.5, 838), K(276, 838), K(276, 840.5), K(243.5, 840.5)], snap: false },
  { points: [K(1058, 838), K(1089, 838), K(1089, 840.5), K(1058, 840.5)], snap: false },
];

// The brass knobs and cup handles, by colour: saturated gold against cream paint, compact pieces
// only (the panel grooves' warm shadows share the hue but are long thin lines)
// (minArea: the smallest knob in that item, in px — larger drops more groove-corner specks)
// Brass knobs and cup handles: warm and saturated. A blob must have a saturated core (≥ 10% of
// its pixels at sat ≥ 0.55; the palest knob has 12%, the kitchen's knobs mostly 30–85%): warm
// cream paint in shadow reaches sat 0.3–0.45 at an inside corner, a bracket or the island's foot,
// and without the core test those patches were kept as "brass" and stayed unpainted
const brass = (region: PctPoint[][], minArea = 22) => ({
  region,
  hueMin: 15,
  hueMax: 60,
  minSat: 0.38,
  blobs: { minArea, maxArea: 700, maxAspect: 3, core: { minSat: 0.55, minShare: 0.1 } },
  // Each knob is then only its own brass (sat 0.15 above the paint around it, highlights inside it
  // filled), not grown: the cream paint in its shadow and a grown ring stayed cream around a
  // painted knob
  trim: 0.15,
});

// Wardrobe handles: a box around each aluminium bar (photo px, a pixel of margin), searched by colour
const box = (x0: number, y0: number, x1: number, y1: number): PctPoint[] => [W(x0 - 1, y0 - 1), W(x1 + 1, y0 - 1), W(x1 + 1, y1 + 1), W(x0 - 1, y1 + 1)];
const WARDROBE_HANDLES = [
  // Tall doors
  box(447.5, 480, 451.5, 588), box(468.5, 480, 473.5, 588), box(637, 480, 642, 588),
  box(944, 481, 948.5, 600), box(963, 481, 967.5, 600), box(1132.5, 481, 1137, 600),
  // Top boxes
  box(449, 115, 455, 168), box(609, 115, 616, 168), box(637, 115, 644, 168),
  box(939, 115, 944, 168), box(1100, 115, 1106, 168), box(1126, 115, 1133, 168),
  // Drawers
  ...[708.5, 762.5, 816.5].flatMap((y) => [box(489, y - 2.5, 600, y + 2.5), box(986, y - 2.5, 1097, y + 2.5)]),
];

// A small exact ellipse (photo px) — the right larder's sunlit knobs, too pale for the colour rule
const knob = (cx: number, cy: number, rx = 5, ry = 4.5): PctPoint[] =>
  Array.from({ length: 16 }, (_, k) => K(cx + rx * Math.cos((Math.PI * k) / 8), cy + ry * Math.sin((Math.PI * k) / 8)));

// The galley's downlights under its wall cabinets and the objects standing before its tall unit and
// in its island top (photo px, a pixel or two of margin): kept as the photo's own pixels
const gEllipse = (cx: number, cy: number, rx: number, ry: number): PctPoint[] =>
  Array.from({ length: 16 }, (_, k) => G(cx + rx * Math.cos((Math.PI * k) / 8), cy + ry * Math.sin((Math.PI * k) / 8)));
const GALLEY_DOWNLIGHTS = [gEllipse(477.5, 563, 15, 4.5), gEllipse(551, 593.5, 12, 4), gEllipse(596, 611.5, 10, 3.5), gEllipse(626, 623.5, 7, 3)];
// The end box's top: flat to x 697, then its rounded corner down the right side to y 467 (traced row
// by row against the wall behind; a square corner painted the wall and the ceiling's edge)
const GALLEY_END_BOX_TOP = [G(697, 381.5), G(705, 384), G(709, 390), G(712.5, 400), G(716.5, 410), G(720.5, 420), G(726, 435), G(732, 450), G(736, 467)];
// Where the splashback's tile meets the worktop, left to right (from x 310 the window frame's foot):
// a wavy line, traced at 5× from the shadow under the tile
const GALLEY_BACK_EDGE = [G(280, 815), G(300, 811), G(310, 810), G(320, 809), G(370, 801), G(390, 794), G(420, 788), G(460, 782.4), G(500, 776), G(520, 774), G(600, 755), G(700, 735)];
// The floor's back edge right of the island: under the skirting, the curtain's foot and the window
// wall's white skirting, traced column by column (a straight line painted over the curtain and skirting)
const GALLEY_FLOOR_BACK = [G(1331, 843.5), G(1360, 845.5), G(1400, 851), G(1430, 857), G(1448, 857.5), G(1470, 862), G(1487, 863), G(1495, 865.5), G(1520, 871), G(1550, 877), G(1565, 881), G(1580, 884), G(1600, 888.5)];
// The oak shelf under the cooker hood (the wall cabinets', not the splashback's) and its downlights
const GALLEY_HOOD_SHELF = [G(664, 642), G(700, 642), G(744, 659), G(744, 671), G(725, 671), G(700, 662), G(664, 651)];
const GALLEY_HOOD_LIGHTS = [gEllipse(699, 654, 6, 2.5), gEllipse(713, 659, 5, 2.5), gEllipse(723, 663, 4.5, 2.5), gEllipse(729, 666, 4, 2)];
const gBox = (x0: number, y0: number, x1: number, y1: number): PctPoint[] => [G(x0, y0), G(x1, y0), G(x1, y1), G(x0, y1)];
// The pantry's two bar handles and its four small knobs, each pixel-tight
const GALLEY_PANTRY_HANDLES = [
  gBox(855.6, 712.5, 859.6, 729.8), gBox(860.6, 712.5, 863.8, 729.8),
  gBox(815.5, 627.6, 817.8, 630.8), gBox(818.6, 627.6, 820.8, 630.8), gBox(856.4, 627.6, 858.6, 630.8), gBox(859.6, 627.6, 862.4, 630.8),
];
// A thin bar along a segment (photo px), `half` px either side: the island's far bar handles, seen
// edge-on, run into the door gaps as one colour and the colour rule can't single them out
const gBar = (x0: number, y0: number, x1: number, y1: number, half = 2): PctPoint[] => {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const [nx, ny] = [(-(y1 - y0) / len) * half, ((x1 - x0) / len) * half];
  return [G(x0 + nx, y0 + ny), G(x1 + nx, y1 + ny), G(x1 - nx, y1 - ny), G(x0 - nx, y0 - ny)];
};
const GALLEY_ISLAND_HANDLES = [gBar(917, 748.5, 923, 750.5), gBar(932, 744, 950, 751), gBar(927, 752, 932, 754), gBar(950, 750.5, 965, 756.5), gBar(939, 760, 963, 771.5)];
const GALLEY_BOWL = [G(993, 712), G(1040, 712), G(1039, 720), G(1035, 728), G(1028, 734), G(1026, 741), G(1004, 741), G(1003, 735), G(998, 728), G(994, 720)];
// The tap's swan neck where it crosses the tall unit (right of x 1048 it is before the window)
const GALLEY_TAP = [G(1018, 714), G(1019, 704), G(1023, 702), G(1023, 688), G(1025, 681), G(1030, 676), G(1036, 674), G(1049, 674), G(1049, 683), G(1037, 683), G(1033, 686), G(1031, 692), G(1031, 702), G(1030, 714)];
const GALLEY_SINK = [G(988, 750), G(1050, 750), G(1059, 758), G(1003, 758)];
// The toaster's wire handle and the twig in the vase on the splashback, kept by colour (softProtect)
const GALLEY_THIN = [[[G(532, 715), G(550, 715), G(550, 730), G(532, 730)]], [[G(683, 702), G(693, 675), G(703, 675), G(694, 702)]]];

// The two shades are one lamp: an ellipse fitted to the clean rows of both shades' bright right
// edges (75 rows, 0.5 px rms) — centre y 232.3, half-width 63.7, half-height 69.9 — at each shade's
// centre (rims measured x 424–553 and 779–908.5), sampled every row, then the rim's lower curve. Hand
// traces of the faint left edges were up to 7 px off at the shoulders, where the paint bit in
const shade = (cx: number, bottomY: number): PctPoint[] => {
  const [yc, a, b] = [232.3, 63.7, 69.9];
  const hw = (y: number) => a * Math.sqrt(Math.max(0, 1 - ((yc - y) / b) ** 2));
  const pts: PctPoint[] = [];
  for (let y = 164; y <= yc; y++) pts.push(K(cx + hw(y), y));
  for (let k = 0; k <= 16; k++) {
    const t = (Math.PI * k) / 16;
    pts.push(K(cx + a * Math.cos(t), yc + (bottomY - yc) * Math.sin(t)));
  }
  for (let y = Math.floor(yc); y >= 164; y--) pts.push(K(cx - hw(y), y));
  return pts;
};
const PENDANTS = [shade(488.4, 237.8), shade(843.8, 237.5)];
// The brass fittings above the shades and their cables, by colour against the cabinets round them
// (brass and the dark cable stand 70+ off the cream; the cornice mouldings round them, 30–50, stay paint)
// The range cooker, traced: its raised hob back (x 557.5–772.5 from y 476.5), the hob's lip sloping out
// between y 490 and 496, and the control panel (x 546.5–782.5) down to the island top's back edge. A box
// round it (x 547–782 from y 476) took the worktop either side of the hob back, left oak on a new top
const RANGE = { points: [K(557.5, 476.5), K(772.5, 476.5), K(773, 490), K(781, 494), K(782.5, 497), K(782.5, 521), K(546.5, 521), K(546.5, 497), K(549, 494), K(555, 490)], snap: false };
// The larders' tops where the cornice returns round the corner, traced (the top edge drops from y 119
// to y 129 over 20 px; flat at y 118.5 the paint ran up onto the wall there)
const LEFT_LARDER_TOP = [K(148, 118.5), K(152, 120.5), K(156, 122.5), K(160, 124.5), K(164, 126.5), K(168, 128.5)];
const RIGHT_LARDER_TOP = [K(1164, 129.5), K(1168, 128.5), K(1172, 125.5), K(1176, 124.5), K(1180, 122.5)];
const PENDANT_FITTINGS = [488.4, 843.8].map((cx) => ({ region: [[K(cx - 18, 118), K(cx + 18, 118), K(cx + 18, 166), K(cx - 18, 166)]], local: 5, low: 36, high: 70 }));

const C = px(1600, 1067); // sideboard photo
const F = px(1600, 1600); // fencing photo (the client's picket fence)
// The pickets' cedar in sun and shade (hue 18–34°, saturated): through the gaps the hedge and
// agaves are green (hue 38°+), the gravel and path pale and greyish, the shadow behind the boards
// near-black. Gaps are 4–8 px wide, so only the smallest dropped specks are refilled
export const PICKET_CEDAR = {
  maxHole: 3,
  hueMin: 14,
  hueMax: 36,
  minSat: 0.5,
  minValue: 0.14,
  maxValue: 0.95,
};
// Each picket's rounded top, traced from the bake: [left x, right x, top y] in photo px. A dome is
// the picket's width (and its pale rim, 1 px each side) under a half circle, down to the top rail;
// taken whole (`solid`), as the rim is too pale for the cedar window. Pickets cut by the photo's
// edge are completed off-picture (29 px wide) so their domes keep their shape
const LEFT_PICKETS: [number, number, number][] = [
  [-16, 13, 976], [18, 48, 973], [53, 84, 973], [89, 120, 973], [123, 156, 973], [161, 192, 973], [196, 228, 972], [234, 263, 973],
  [270, 299, 973], [305, 335, 973], [342, 370, 973], [379, 406, 973], [414, 442, 973], [450, 478, 973], [486, 514, 973], [522, 550, 973],
  [557, 585, 974], [591, 619, 974], [627, 654, 974], [662, 689, 974], [696, 723, 974], [730, 756, 974],
];
const RIGHT_PICKETS: [number, number, number][] = [
  [901, 926, 974], [932, 960, 974], [965, 992, 972], [1000, 1026, 974], [1034, 1061, 973], [1066, 1094, 973], [1102, 1129, 973],
  [1136, 1163, 973], [1171, 1199, 973], [1205, 1234, 973], [1241, 1268, 973], [1275, 1303, 972], [1311, 1338, 971], [1345, 1374, 971],
  [1381, 1409, 971], [1416, 1443, 971], [1450, 1478, 970], [1485, 1513, 970], [1519, 1548, 970], [1554, 1584, 970], [1587, 1616, 973],
];
// The top rail's lit edge (y 1001) and the rail itself, seen between the pickets down to y 1014
const RAIL_TOP = 1001;
const RAIL_BOTTOM = 1014;
const picketDomes = (pickets: [number, number, number][]): Outline[] =>
  pickets.map(([x0, x1, top]) => {
    const r = (x1 - x0) / 2 + 1;
    const cx = (x0 + x1) / 2;
    const cy = top - 1.5 + r;
    const clampX = (x: number) => Math.min(1600, Math.max(0, x));
    const arc = Array.from({ length: 13 }, (_, k) => {
      const a = Math.PI - (k / 12) * Math.PI;
      return F(clampX(cx + r * Math.cos(a)), cy - r * Math.sin(a));
    });
    return { points: [...arc, F(clampX(cx + r), RAIL_BOTTOM), F(clampX(cx - r), RAIL_BOTTOM)], solid: true, snap: false };
  });
const railStrip = (x0: number, x1: number): Outline => ({ points: [F(x0, RAIL_TOP), F(x1, RAIL_TOP), F(x1, RAIL_BOTTOM), F(x0, RAIL_BOTTOM)], solid: true, snap: false });
const M = px(1600, 1280); // media wall render
const MEDIA_TV = [M(316, 371), M(863, 371), M(863, 686), M(316, 686)];
const MEDIA_UNIT = [M(128, 853), M(1028, 853), M(1028, 970), M(128, 970)];

// A scene's pictures with their URLs hashed (scenes/assetUrl.ts)
const pictured = (p: { items: string[]; shown: Record<string, string>; files: Record<string, string> }) => ({ ...p, files: Object.fromEntries(Object.entries(p.files).map(([key, url]) => [key, assetUrl(url)])) });

// The client's four other fences for the same back garden (their "Style 2"–"Style 5"), each one
// item pictured whole in Cedar, Espresso, Black and White (npm run fences:garden)
const gardenFence = (id: keyof typeof gardenStyles, title: string, tagline: string, item: { id: string; label: string }): Scene => ({
  id,
  collection: 'fencing',
  title,
  tagline,
  ...files(id),
  whole: true,
  pictures: pictured(gardenStyles[id]),
  items: [{ ...item, kind: 'custom', role: 'fence', recipe: { label: 'fence', anchors: [], polygonOnly: true } }],
});

const files =(id: SceneCategory) => {
  const entry = photos.find((ph) => ph.id === id);
  return {
    photo: assetUrl(`/scenes/${id}/${(entry as { file?: string } | undefined)?.file ?? 'photo.jpg'}`),
    thumbnail: assetUrl(`/scenes/${id}/thumb.jpg`),
    credit: entry?.credit ?? '',
    source: (entry?.source ?? 'unsplash') as Scene['source'],
  };
};

// The paint app's two rooms. Walls are traced whole and what stands before them kept: straight-edged
// or curved things as traced (the windows, the door arches, the pictures, the mirror), the rest by
// SAM clicks, cords, stems and thin brass by their colour against the wall
const R = px(1445, 1088); // the client's retro bedroom
const L = px(2048, 1542); // the client's arched living room
type At = (x: number, y: number) => PctPoint;
const pts = (at: At, ...xy: number[][]) => xy.map(([x, y]) => at(x, y));
const oval = (at: At, cx: number, cy: number, rx: number, ry: number) =>
  Array.from({ length: 24 }, (_, k) => at(cx + rx * Math.cos((Math.PI * k) / 12), cy + ry * Math.sin((Math.PI * k) / 12)));
const strip = (at: At, x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
const traced = (points: PctPoint[]): Outline => ({ points, snap: false });

const BED_BACK_TOP = [[70, 99.5], [200, 114], [300, 128.5], [380, 139.5], [480, 153], [655, 174.5], [777, 187.5]];
const BED_SIDE_TOP = [[777, 187.5], [840, 161], [920, 132], [1000, 104], [1080, 75.5], [1160, 47], [1240, 17], [1286, 0]];
const BED_CORD = { region: [strip(R, 708, 58, 721, 214)], local: 6, low: 14, high: 45 };
const BED_PENDANT = [R(715, 250), R(715, 297)];

const LIV_BIG_WINDOW = pts(L, [54, 1200], [55, 600], [56, 400], [57, 250], [59, 180], [61, 128], [68, 96], [80, 66], [95, 42], [113, 19], [133, 0], [245, 0], [265, 12], [285, 29], [305, 51], [325, 78], [345, 111], [362, 146], [377, 186], [390, 232], [398, 280], [401, 330], [402, 600], [402, 1200]);
const LIV_SMALL_WINDOW = pts(L, [457, 1100], [457, 560], [459, 380], [461, 345], [465, 325], [471, 306], [480, 287], [491, 272], [505, 260], [520, 256], [535, 259], [550, 270], [565, 290], [578, 315], [588, 345], [595, 382], [598, 430], [599, 480], [599, 1100]);
// The two door arches and the mirror's rim follow the photo's own edge, a point every few px: a coarser
// outline left strips of bare wall along the curves
const LIV_FAR_DOOR = pts(L, [914, 1100], [914, 575], [916, 562], [919, 548], [924, 534.5], [930, 521], [938, 509], [948, 498], [958, 488.5], [970, 479.5], [983, 472], [996, 466], [1010, 462], [1025, 459.6], [1043, 458.8], [1052.2, 459.3], [1061.4, 460.5], [1070.4, 462.3], [1079.3, 464.6], [1088, 467.5], [1096.5, 470.9], [1104.7, 474.9], [1112.5, 479.6], [1120, 484.8], [1127.2, 490.3], [1133.9, 496.3], [1140.2, 502.8], [1145.9, 509.8], [1151, 517.2], [1155.5, 524.8], [1159.4, 532.8], [1162.8, 540.9], [1165.7, 549.2], [1168, 557.6], [1169.5, 566.1], [1170.6, 574.6], [1171.1, 583.1], [1171.3, 591.6], [1171.2, 600], [1172, 1100]);
const LIV_SIDE_DOOR = pts(L, [1491, 1100], [1491.5, 470], [1491.6, 465.1], [1491.9, 460.2], [1492.4, 455.4], [1492.8, 450.4], [1493.3, 445.3], [1493.9, 440.2], [1494.7, 434.9], [1495.7, 429.4], [1496.7, 423.7], [1497.8, 417.7], [1499.1, 411.3], [1500.6, 404.6], [1502.4, 397.5], [1504.5, 389.8], [1506.9, 381.5], [1509.8, 372.7], [1513.4, 363.4], [1517.6, 353.3], [1522.7, 342.5], [1528.9, 331.4], [1536.3, 319.5], [1545, 308.7], [1555, 301.4], [1565, 297.4], [1577, 295.8], [1590, 297.6], [1600, 302.6], [1608, 310.2], [1616, 321.3], [1622, 334.7], [1626.7, 346.9], [1630.2, 358.8], [1632.9, 369.9], [1634.7, 380.4], [1635.9, 390.2], [1636.8, 399.2], [1637.4, 407.4], [1637.7, 415], [1637.8, 422], [1637.8, 428.5], [1637.9, 434.5], [1637.9, 440.2], [1637.9, 445.6], [1637.9, 450.7], [1637.9, 455.7], [1637.9, 460.5], [1637.9, 465.3], [1637.8, 470], [1639, 1100]);
const LIV_MIRROR = pts(L, [1734.7, 508.3], [1734.8, 503.3], [1735.1, 498.3], [1735.5, 493.4], [1735.9, 488.5], [1736.5, 483.5], [1737.1, 478.5], [1737.6, 473.5], [1738.5, 468.5], [1739.5, 463.4], [1740.6, 458.3], [1741.7, 453.1], [1743, 447.7], [1744.5, 442.3], [1746.2, 436.9], [1748.1, 431.3], [1750.2, 425.6], [1752.5, 419.7], [1755, 413.7], [1757.9, 407.7], [1761.1, 401.6], [1764.7, 395.5], [1768.6, 389.2], [1773, 383.1], [1777.8, 377], [1783, 370.8], [1788.7, 364.9], [1795, 359.6], [1801.8, 354.7], [1809, 350.6], [1816.7, 347.6], [1824.6, 345.5], [1832.7, 344.5], [1840.9, 344.6], [1848.9, 345.7], [1856.9, 347.5], [1865, 352.5], [1873, 359], [1883, 369], [1893, 381], [1901, 393], [1909, 409], [1915, 426], [1920, 445], [1924, 470], [1926, 500], [1922, 540], [1912, 575], [1897, 605], [1878, 632], [1862, 648], [1845, 655], [1800, 650], [1782, 640], [1766, 624], [1752, 602], [1742, 580], [1736, 552], [1734, 528]);
const LIV_PENDANTS = [L(980, 265), L(1010, 225), L(1010, 285), L(780, 345), L(760, 385), L(1100, 385), L(1100, 432)];
// Dried flowers, brass and dark stems before the wall, by colour: saturated or dark, the wall neither
const flowers = (minSat: number, maxValue: number, ...xy: number[][]) => [{ region: [pts(L, ...xy)], minSat }, { region: [pts(L, ...xy)], maxValue }];
const LIV_CAPS = [strip(L, 831.5, 301, 852.5, 323), strip(L, 1105.5, 346, 1126.5, 369)];
const LIV_HOOK = { region: [strip(L, 868, 276, 906, 298)], maxValue: 0.5 };
const thin = (x0: number, y0: number, x1: number, y1: number) => ({ region: [strip(L, x0, y0, x1, y1)], local: 7, low: 16, high: 50 });

// The client's terracotta kitchen and bathroom (both 2048 × 1543)
const N = px(2048, 1543);
// Twigs, dried flowers and leaves before a wall, by their colour against the wall round each pixel
const sprig = (local: number, low: number, high: number, ...xy: number[][]) => ({ region: [pts(N, ...xy)], local, low, high });
// The kitchen's tall unit: its side runs back to the wall, blurred at the top
const TER_TALL = [[1516, 394], [1302, 394], [1297, 395], [1290, 400], [1283, 410], [1278, 425], [1276, 440], [1276, 470]];
// The bathroom's mirrors: the glass with its thin rim, and the right-hand one's deep dark side. What they
// reflect is painted too (outlines of the ceiling, the back wall and the column), or a blue room would
// keep a terracotta one in its mirrors
const BATH_MIRROR = pts(N, [1100, 437], [1080, 439.5], [1060, 446.5], [1040, 459], [1025, 476], [1015, 496], [1009.5, 516], [1007.5, 540], [1007.5, 765], [1011.5, 790], [1021.5, 812], [1037.5, 828.5], [1060, 840.5], [1085, 846], [1100, 846.5], [1160, 846.5], [1185, 842.5], [1207, 832.5], [1225, 815.5], [1237.5, 795], [1244, 775], [1245.5, 750], [1245.5, 540], [1242, 510], [1233.5, 490], [1220, 470], [1200, 453.5], [1180, 443], [1155, 437.5]);
const BATH_TALL_MIRROR = pts(N, [1773, 43.5], [1760, 45.5], [1745, 53.5], [1728, 69], [1712, 87], [1700, 103], [1688, 123], [1677, 146], [1665, 174], [1655, 204], [1647, 236], [1641, 271], [1637.5, 305], [1636, 340], [1636, 700], [1637.5, 745], [1642.5, 780], [1649.5, 805], [1659.5, 829], [1671.5, 848], [1685.5, 863], [1703, 873], [1750, 872], [1785, 861], [1815, 843], [1840, 816], [1857, 785], [1866, 745], [1871, 700], [1872, 400], [1871, 160], [1866, 120], [1855, 90], [1838, 68], [1810, 50], [1790, 45]);

export const SCENES: Scene[] = [
  {
    id: 'paint-bedroom',
    collection: 'paint',
    title: 'Retro bedroom',
    tagline: 'A warm retro bedroom with a vinyl corner',
    ...files('paint-bedroom'),
    items: [
      {
        id: 'walls',
        label: 'Back wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [traced(pts(R, ...BED_BACK_TOP, [777, 517.5], [725, 517.5], [700, 518], [590, 520.5], [545, 522.5], [520, 524], [460, 528], [460, 596.5], [400, 602], [300, 611], [225, 618], [155, 620], [82, 626], [80, 505], [71, 505]))],
          subtract: [traced(pts(R, [79, 211.5], [302, 229.5], [302, 569.5], [225, 573.5], [79, 583]))],
          protect: [...BED_PENDANT, R(470, 500), R(505, 500), R(740, 490), R(768, 490), R(557, 490), R(557, 515), R(640, 470), R(650, 505), R(175, 575), R(175, 620), R(60, 545), R(105, 540)],
          // The far lamp's reflection beside the panel
          protectShapes: [oval(R, 72, 457, 6.5, 8.5)],
          protectSoft: [BED_CORD],
        },
      },
      {
        id: 'feature-wall',
        label: 'Wall behind the bed',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [traced(pts(R, ...BED_SIDE_TOP, [1445, 0], [1445, 777.5], [1340, 749], [1250, 723.5], [1207, 711], [1208, 640], [1210.5, 560], [1210, 530], [1205, 508], [1195, 503.5], [1160, 499], [1100, 492.5], [1040, 486.5], [1000, 482], [960, 477], [890, 469.5], [868, 470], [858, 478], [850, 492], [841, 489.5], [836, 505], [829, 527], [800, 525], [780, 526], [777, 517.5]))],
          protect: [R(715, 250), R(772, 285), R(832, 455), R(832, 500), R(845, 497), R(1240, 490), R(1245, 520), R(1245, 580), R(1197, 610), R(1160, 635), R(1300, 650), R(1290, 632), R(1235, 690), R(812, 515), R(795, 530), R(1100, 520), R(900, 490)],
          // The big globe (its glowing edge as pale as the wall) and the glass table under its tray
          protectShapes: [oval(R, 1243.5, 502, 46.5, 41.5), pts(R, [1196, 621], [1226, 618.5], [1226, 652], [1196, 652])],
        },
      },
      {
        // The panel behind the TV: its wall is painted, its brown shapes stay (masks by `npm run paint:edges`)
        id: 'media-wall',
        label: 'Media wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [traced(pts(R, [0, 0], [14, 0], [38, 42], [71, 100], [71, 504], [38.5, 510.5], [24, 521], [9, 560], [26, 595.5], [0, 621]))],
        },
      },
      {
        id: 'ceiling',
        label: 'Ceiling',
        kind: 'ceiling',
        role: 'ceiling',
        recipe: {
          label: 'ceiling',
          anchors: [],
          outline: [traced(pts(R, [24, 0], [52, 60], ...BED_BACK_TOP, ...BED_SIDE_TOP.slice(1)))],
          // The downlights and the pendant's rose
          protectShapes: [oval(R, 197.5, 92, 13.5, 5), oval(R, 473, 133.5, 11, 4.2), oval(R, 689.5, 161, 9.5, 4), oval(R, 716, 51.5, 17, 8.5)],
          protectSoft: [BED_CORD],
        },
      },
    ],
  },
  {
    id: 'paint-living',
    collection: 'paint',
    title: 'Arched living room',
    tagline: 'Arched windows, a fireplace and warm plaster walls',
    ...files('paint-living'),
    items: [
      {
        id: 'walls',
        label: 'Window wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [
            // The window wall: left of the big window, between the two, and on to the corner
            traced(pts(L, [0, 0], [362, 0], [400, 40], [475, 120], [548, 200], [621, 291], [621, 880], [500, 880], [457, 984], [402, 1010], [402, 1160], [0, 1160])),
          ],
          subtract: [traced(LIV_BIG_WINDOW), traced(LIV_SMALL_WINDOW)],
          protect: [L(30, 170), L(465, 408), L(466, 480), L(432, 480), L(470, 515), L(615, 545), L(60, 1130), L(20, 1155), L(570, 850)],
          // The big sconce: the lit inside of its shade, its stem
          protectShapes: [
            pts(L, [0, 216], [40, 216], [68, 222], [69, 237], [50, 239], [38, 238], [8, 238], [0, 234]),
            pts(L, [20, 222], [37, 222], [38, 250], [38, 305], [42, 307], [42, 368], [37, 382], [25, 389.5], [12, 383], [5, 370], [5, 295], [6, 250], [8, 240]),
          ],
          protectColour: [
            { region: [strip(L, 418, 455, 460, 512)], maxValue: 0.5 },
          ],
        },
      },
      {
        id: 'feature-wall',
        label: 'Far wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [traced(pts(L, [621, 291], [1464, 291], [1464, 900], [1400, 957], [1100, 957], [1100, 800], [950, 806], [948, 781.5], [888, 803.5], [827, 782.5], [832, 797], [754, 796.5], [748, 777.5], [695, 800], [634, 786.5], [638, 806], [621, 809]))],
          subtract: [traced(LIV_FAR_DOOR), traced(pts(L, [679.5, 440.5], [865, 440.5], [865, 746], [679.5, 746])), traced(pts(L, [1236.5, 441], [1431.5, 441], [1431.5, 746], [1236.5, 746]))],
          protect: [...LIV_PENDANTS, L(640, 500), L(640, 550), L(1400, 620), L(1460, 640), L(1330, 830), L(1215, 870), L(1440, 840), L(1200, 940), L(1450, 890), L(1430, 915)],
          // The pendants' caps, one shade's pale tip, the sconce's arm, the candle's glass, the armchair's edge
          protectShapes: [...LIV_CAPS, pts(L, [983.5, 425], [990, 417], [1004, 412], [1020, 441.5], [1000, 437], [990, 432.5]), strip(L, 619, 541, 637, 546.5), strip(L, 1437, 875, 1465, 912), pts(L, [1193, 862], [1230, 840], [1232, 957], [1191, 957], [1191, 925], [1192.5, 895])],
          protectSoft: [thin(832, 291, 850, 303), thin(1108, 291, 1124, 347)],
          protectColour: [...flowers(0.5, 0.42, [1173, 850], [1194, 850], [1194, 957], [1173, 957]), ...flowers(0.65, 0.38, [1434, 575], [1465, 575], [1465, 640], [1434, 640]), LIV_HOOK],
        },
      },
      {
        // Its shelf and surround, painted with its wall until it has a colour of its own (masks by `npm run
        // paint:edges`); drawn before the wall, which shares the pixels along the shelf
        id: 'fireplace',
        label: 'Fireplace',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [traced(pts(L, [1616, 713.3], [1650, 713.6], [1700, 714.6], [1750, 715.6], [1800, 716.4], [1900, 717.4], [2000, 718.6], [2048, 719.2], [2048, 1254.5], [2000, 1229.5], [1957, 1207], [1953.5, 1200], [1763, 1077], [1702, 1074.5], [1699.5, 1072.5], [1675, 1060], [1649, 1046.3], [1649, 747.5], [1639, 743.2], [1633.5, 742], [1631, 735.5], [1626, 730], [1621, 727.3], [1616, 726.3], [1612, 722.5], [1611, 719], [1612.5, 715.3]))],
          subtract: [traced(pts(L, [1763, 1078], [1763, 900], [1765, 890.5], [1769, 883], [1775, 876.5], [1784, 872], [1795, 869.5], [1808, 868.8], [1820, 869.5], [1835, 872.5], [1852, 878], [1867, 883.5], [1884.3, 892.8], [1899.2, 901.8], [1914.2, 912.8], [1927, 924.7], [1936, 936.6], [1942.9, 949.4], [1947.4, 962.2], [1949, 975], [1949.7, 1000], [1951, 1050], [1952.5, 1100], [1953.2, 1150], [1953.5, 1201]))],
        },
      },
      {
        id: 'fireplace-wall',
        label: 'Fireplace wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [
            // The fireplace wall, down to the mantel; left of the door; the strip beside the fireplace
            traced(pts(L, [1464, 291], [1560, 202], [1778, 0], [2048, 0], [2048, 719], [1900, 717], [1700, 714], [1612, 713], [1612, 900], [1464, 900])),
            traced(pts(L, [1638, 744], [1649, 748], [1649, 990], [1638, 988])),
          ],
          subtract: [traced(LIV_SIDE_DOOR), traced(LIV_MIRROR)],
          protect: [L(1690, 685), L(1735, 690), L(1785, 690), L(1825, 665), L(1840, 700), L(1920, 690), L(2004, 710), L(1450, 640), L(1450, 890), L(1490, 893), L(1480, 905), L(1430, 850)],
          protectSoft: [thin(1473, 656, 1489, 895)],
          // The candle on the mantel
          protectShapes: [strip(L, 1993, 700, 2015.5, 721)],
          protectColour: [
            // (right of the bunch the wall stands in its own shadow, browner: a stricter rule there)
            ...flowers(0.5, 0.42, [1639, 510], [1738, 510], [1738, 552], [1715, 575], [1715, 640], [1700, 662], [1639, 645]),
            ...flowers(0.57, 0.4, [1715, 575], [1738, 552], [1745, 600], [1757, 625], [1757, 641], [1715, 638]),
            ...flowers(0.65, 0.38, [1462, 570], [1489, 570], [1489, 656], [1462, 656]),
          ],
        },
      },
      {
        id: 'ceiling',
        label: 'Ceiling',
        kind: 'ceiling',
        role: 'ceiling',
        recipe: {
          label: 'ceiling',
          anchors: [],
          outline: [traced(pts(L, [362, 0], [400, 40], [475, 120], [548, 200], [621, 291], [1464, 291], [1560, 202], [1778, 0]))],
          protect: LIV_PENDANTS.slice(0, 3),
          protectSoft: [thin(832, 0, 850, 291), thin(888, 0, 904, 236), thin(1006, 0, 1022, 186), thin(1108, 0, 1124, 232)],
          protectColour: [LIV_HOOK],
        },
      },
    ],
  },
  {
    id: 'paint-kitchen',
    collection: 'paint',
    title: 'Terracotta kitchen',
    tagline: 'A sunlit kitchen with warm plaster walls',
    ...files('paint-kitchen'),
    items: [
      {
        id: 'walls',
        label: 'Back wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          // Above the cabinets, and the strip between them and the worktop
          outline: [
            traced(pts(N, [463, 171], [700, 171.5], [900, 171.5], [1100, 173], [1300, 172.5], [1517, 170.5], ...TER_TALL, [463, 470])),
            traced(pts(N, [466, 743], [1278, 743], [1261, 814], [1258, 880], [1266, 949], [840, 948], [466, 953])),
          ],
          protect: [N(515, 400), N(580, 400), N(530, 455), N(588, 450), N(635, 450), N(692, 445), N(745, 440), N(500, 905), N(510, 940), N(575, 920), N(575, 800), N(755, 847), N(775, 900), N(790, 930), N(960, 975), N(960, 925), N(1045, 925), N(1130, 860), N(1190, 860), N(1130, 945), N(1170, 940), N(1210, 930), N(1207, 906)],
          protectSoft: [sprig(16, 22, 60, [505, 735], [668, 735], [668, 880], [505, 880])],
        },
      },
      {
        id: 'window-wall',
        label: 'Window wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          // The pier right of the window with its return, the window's own reveal, the near wall and the wall under the bench
          outline: [
            traced(pts(N, [186, 0], [210, 0], [291, 95], [295, 102], [408, 101], [463, 171], [463, 470], [440, 470], [440, 743], [466, 743], [466, 953], [416, 957], [279, 958], [279, 100])),
            traced(pts(N, [0, 0], [118, 0], [118.5, 1010], [330, 1010], [345, 1031], [437, 1031], [437, 1247], [395, 1287], [125, 1487], [62, 1543], [0, 1543])),
          ],
          // (the tube, the bottle and every twig are drawn by `npm run paint:edges`)
          protect: [N(425, 985), N(200, 1300), N(300, 1300), N(400, 1110), N(420, 1140), N(440, 1160), N(330, 1130)],
          protectSoft: [sprig(22, 26, 70, [50, 800], [118, 800], [118, 1010], [345, 1010], [365, 1060], [340, 1150], [130, 1150], [40, 1060]), sprig(14, 26, 70, [279, 905], [335, 905], [335, 958], [279, 958])],
        },
      },
      {
        id: 'feature-wall',
        label: 'Door wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          // Round the door, which stays as it is, with its frame
          outline: [traced(pts(N, [1517, 170.5], [1664, 0], [2048, 0], [2048, 1543], [1993, 1543], [1993, 188], [1805, 301], [1804.5, 1433], [1570, 1251], [1570, 394], [1516, 394]))],
        },
      },
      {
        id: 'ceiling',
        label: 'Ceiling',
        kind: 'ceiling',
        role: 'ceiling',
        recipe: {
          label: 'ceiling',
          anchors: [],
          outline: [traced(pts(N, [210, 0], [291, 95], [295, 102], [408, 101], [463, 171], [700, 171.5], [900, 171.5], [1100, 173], [1300, 172.5], [1517, 170.5], [1664, 0]))],
        },
      },
    ],
  },
  {
    id: 'paint-bathroom',
    collection: 'paint',
    title: 'Garden bathroom',
    tagline: 'Terracotta plaster, stone and a garden view',
    ...files('paint-bathroom'),
    items: [
      {
        id: 'walls',
        label: 'Back wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          // Above the shelf, under it, and its reflection in the tall mirror
          outline: [
            traced(pts(N, [702, 331], [1300, 331], [1300, 991], [702, 990])),
            traced(pts(N, [702, 1035], [1300, 1035], [1300, 1157], [702, 1157])),
            traced(pts(N, [1777.5, 331], [1829.5, 331], [1829.5, 700], [1824.5, 745], [1814.5, 780], [1803.5, 808], [1791, 830], [1777.5, 849])),
          ],
          subtract: [traced(BATH_MIRROR), traced(pts(N, [1045, 1035], [1054, 1035], [1054, 1079], [1062, 1076], [1180, 1075], [1187, 1079], [1187, 1035], [1196, 1035], [1196.5, 1157], [1046, 1157])), traced(pts(N, [1271, 1035], [1280, 1035], [1280, 1077], [1300, 1076], [1300, 1157], [1272, 1157]))],
          protect: [N(770, 960), N(818, 970), N(840, 970), N(820, 930), N(840, 930), N(900, 980), N(995, 970), N(993, 925), N(1125, 960), N(1125, 900), N(1161, 885), N(1262, 960), N(1290, 965), N(1290, 938)],
          protectShapes: [oval(N, 1161, 885, 11.5, 11.5), strip(N, 1115, 1035, 1128, 1053)],
          protectSoft: [sprig(18, 24, 60, [702, 700], [838, 700], [838, 860], [795, 892], [745, 892], [702, 860]), sprig(16, 24, 60, [1212, 850], [1299, 850], [1299, 922], [1212, 922])],
        },
      },
      {
        id: 'feature-wall',
        label: 'Basin wall',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          // Over the stone top, and what shows under it
          outline: [
            traced(pts(N, [1581, 85], [1640, 0], [2048, 0], [2048, 1273], [1975, 1249], [1907, 1236], [1837, 1226], [1766, 1218], [1766, 1098], [1700, 1072], [1581, 1058])),
            traced(pts(N, [1580, 1308], [1612, 1331], [1592, 1337], [1580, 1323])),
            traced(pts(N, [1818, 1470], [2048, 1470], [2048, 1543], [1831, 1543], [1828, 1505])),
          ],
          subtract: [traced(BATH_TALL_MIRROR)],
          protect: [N(1600, 1120), N(1700, 1090), N(1800, 1150), N(1870, 1180), N(1690, 1000), N(1660, 1030), N(1799, 985), N(1799, 1000), N(1595, 965)],
          protectSoft: [sprig(12, 26, 65, [1705, 890], [1915, 890], [1915, 1010], [1850, 1050], [1770, 1046], [1705, 1000])],
        },
      },
      {
        id: 'pillar',
        label: 'Column',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          // The concrete column, both its faces, down to the stone top and under it, and its reflection
          outline: [
            traced(pts(N, [1300, 125], [1317, 85], [1581, 85], [1581, 1062], [1500, 1062], [1462, 1066], [1455, 1045], [1349, 1042], [1349, 1135], [1581, 1308], [1581, 1322], [1317, 1322], [1300, 1304])),
            traced(pts(N, [1722, 86], [1776.5, 86], [1776.5, 851], [1763, 862], [1749, 868.5], [1705, 869.5], [1688, 859.5], [1675, 845.5], [1662, 825.5], [1652, 802], [1645, 778], [1641, 745], [1639.5, 700], [1639.5, 340], [1641, 305], [1644, 272], [1650, 237], [1658, 205], [1668, 175], [1680, 147], [1691, 124], [1703, 104], [1714, 90])),
          ],
          protect: [N(1540, 960), N(1500, 945), N(1570, 980), N(1530, 1025), N(1600, 1120), N(1442, 1043), N(1480, 1070)],
        },
      },
      {
        id: 'ceiling',
        label: 'Ceiling',
        kind: 'ceiling',
        role: 'ceiling',
        recipe: {
          label: 'ceiling',
          anchors: [],
          // …and its reflection in both mirrors
          outline: [
            traced(pts(N, [512, 0], [702, 328], [702, 331], [1300, 331], [1300, 125], [1317, 85], [1581, 85], [1640, 0])),
            traced(pts(N, [1100, 440], [1152, 440], [1152, 509], [1096, 509], [1094, 560], [1010, 560], [1010.5, 540], [1012.5, 517], [1018, 499], [1028, 480], [1042, 463], [1061, 450], [1081, 443])),
            traced(pts(N, [1777, 85], [1723, 85], [1731, 73], [1748, 57], [1762, 49.5], [1774, 47.5], [1786, 52], [1800, 64], [1812, 84], [1820, 108], [1826, 140], [1829, 180], [1829.5, 331], [1777.5, 331])),
          ],
          protectShapes: [oval(N, 699, 34, 22.5, 12), oval(N, 1163, 146, 20, 9.5), oval(N, 1142, 230, 17.5, 7), oval(N, 1121, 306, 15, 5.5), oval(N, 1815, 146.5, 15, 8), oval(N, 1057, 453.5, 6, 2.5), oval(N, 1048, 488, 6, 2.5)],
        },
      },
    ],
  },

  {
    id: 'kitchen',
    title: 'Classic with island',
    tagline: 'Painted shaker kitchen with an oak-topped island',
    ...files('kitchen'),
    items: [
      {
        id: 'wall-cabinets',
        label: 'Wall cabinets',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          outline: [
            { points: [K(164, 128.5), K(467, 128.5), K(467, 390), K(164, 390)], snap: false },
            { points: [K(867, 128.5), K(1168, 128.5), K(1168, 390), K(867, 390)], snap: false },
          ],
          protectShapes: PENDANTS,
          protectSoft: PENDANT_FITTINGS,
          protectColour: [brass([[K(160, 130), K(1170, 130), K(1170, 390), K(160, 390)]])],
        },
      },
      {
        id: 'tall-units',
        label: 'Tall larder units',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          outline: [
            // Where they meet the wall cabinets they stay as traced, overlapping them a little:
            // snapped, both sides would pull back to different edges and leave a sliver. The top
            // is the cornice's lit lip (y 118.5): from y 121 it stayed a light line on a dark paint
            { points: [K(0, 118.5), ...LEFT_LARDER_TOP, K(168, 390), K(180, 390), K(180, 486.5), K(140, 494.5), K(140, 700), K(0, 700)], snap: false },
            // (and the right larder's white front edge beside the worktop's end)
            { points: [K(1188.5, 486), K(1192.5, 486), K(1192.5, 494.5), K(1188.5, 494.5)], snap: false },
            { points: [K(1184, 118.5), K(1344, 118.5), K(1344, 700), K(1192, 700), K(1192, 494.5), K(1188.5, 493.5), K(1150, 487.5), K(1150, 390), K(1164, 390), ...RIGHT_LARDER_TOP], snap: false },
          ],
          // The larders' knobs are the smallest in the scene. The search stops short of the worktop
          // ends beside them and of the floor (their knobs are at y 231 and 491): oak is warm and
          // saturated, and a blob of shaded paint touching it (the bracket at the worktop's right
          // end, the plinth's corner) would pass for brass
          protectColour: [
            brass(
              [
                [K(0, 121), K(180, 121), K(180, 487), K(140, 487), K(140, 600), K(0, 600)],
                [K(1150, 121), K(1344, 121), K(1344, 600), K(1192, 600), K(1192, 487), K(1150, 487)],
              ],
              8
            ),
          ],
          // (measured: each brass knob ~8 × 7 px; a 10 × 9 px shape left a ring of the old cream round it)
          protectShapes: [knob(1265.3, 231.4, 3.7, 3.3), knob(1280.5, 231.8, 3.7, 3.3), knob(1265.1, 491.4, 3.7, 3.3), knob(1280.6, 491.4, 3.7, 3.3)],
        },
      },
      {
        id: 'canopy',
        label: 'Chimney canopy',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          // The panelled breast, its mantel and the two pilasters
          outline: [
            { points: [K(459, 120.5), K(876, 120.5), K(876, 270), K(459, 270)], snap: false },
            // The mantel, as traced: snapped, its lit ends (x 467–470, 861–867) and the row above
            // the tiles were left to nothing
            { points: [K(467, 268), K(867.5, 268), K(867.5, 320.5), K(467, 320.5)], snap: false },
            // The left pilaster as traced, its shaded side face (x 467–468) included: snapped, it
            // pulled in to x 469 and left that face to nothing above the tiles and to the
            // splashback below
            { points: [K(467, 320), K(540, 320), K(540, 492), K(467, 492)], snap: false },
            // The right pilaster: from its shaded left face (x 789.5, where the tile ends) to its lit
            // side face, x 867 beside the wall cabinets, x 862.5 beside the tiles (traced; snapped,
            // it stopped at x 860, and from x 795 a cream strip stayed between tile and paint)
            { points: [K(789.5, 320), K(867.5, 320), K(867.5, 390), K(862.5, 390), K(862.5, 492), K(789.5, 492)], snap: false },
          ],
          protectShapes: PENDANTS,
          protectSoft: PENDANT_FITTINGS,
        },
      },
      {
        id: 'base-cabinets',
        label: 'Base cabinets',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          // To the run's lit end panel at the right (x 1183–1191, beside the larder): snapped, the
          // outline stopped short of it
          outline: [{ points: [K(139.5, 502), K(1192, 502), K(1192, 700), K(139.5, 700)], snap: false }],
          // The range cooker, and the island in front
          subtract: [ISLAND_TOP, ISLAND_SHAPE, RANGE],
          protect: [K(400, 515), K(380, 512), K(425, 512), K(400, 527)],
          protectColour: [brass([[K(140, 502), K(1190, 502), K(1190, 700), K(140, 700)]])],
        },
      },
      {
        id: 'island',
        label: 'Island',
        kind: 'cabinet',
        role: 'front',
        recipe: { label: 'cabinet', anchors: [], outline: [ISLAND_SHAPE, ...ISLAND_FEET], protectColour: [brass([ISLAND_BODY])] },
      },
      {
        id: 'worktop',
        label: 'Worktops',
        kind: 'countertop',
        role: 'worktop',
        recipe: {
          label: 'countertop',
          anchors: [p(0.5, 0.6)],
          // (each run's top into the range's side, where the traced range is taken off)
          outline: [ISLAND_TOP, [K(137, 489), K(547, 489), K(547, 502), K(137, 502)], { points: [K(540, 489), K(562, 489), K(562, 502), K(540, 502)], snap: false }, [K(782, 489), K(1192, 489), K(1192, 502), K(782, 502)], { points: [K(768, 489), K(790, 489), K(790, 502), K(768, 502)], snap: false }],
          // The larders' white edges at its two ends: the bottom of the left one's side panel behind
          // its back edge, the right one's front edge past its top's end (x 1188.5; its own front
          // edge, rows 495–501, runs on to x 1192.5)
          subtract: [
            RANGE,
            { points: [K(130, 484), K(180, 484), K(180, 486.5), K(140, 494.5), K(130, 494.5)], snap: false },
            { points: [K(1150, 484), K(1200, 484), K(1200, 494.5), K(1188.5, 494.5), K(1188.5, 493.5), K(1150, 487.5)], snap: false },
            { points: [K(1191.5, 494.5), K(1200, 494.5), K(1200, 503), K(1191.5, 503)], snap: false },
          ],
          // The lemons in their bowl stand on it
          protect: [K(400, 515), K(380, 512), K(425, 512), K(400, 527)],
        },
      },
      {
        id: 'splashback',
        label: 'Splashback',
        kind: 'wall',
        role: 'splashback',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [
            // As traced: it meets the tall unit, the wall cabinets and the canopy's pilaster on
            // traced lines, and snapping took the pilaster's side face
            { points: [K(180, 390), K(467, 390), K(467, 489), K(180, 489)], snap: false },
            { points: [K(540, 320), K(789.5, 320), K(789.5, 489), K(540, 489)], snap: false },
            [K(867, 390), K(1150, 390), K(1150, 489), K(867, 489)],
          ],
          subtract: [RANGE],
          // The pan on the range
          protect: [K(617, 462)],
        },
      },
      {
        id: 'floor',
        label: 'Floor',
        kind: 'floor',
        role: 'floor',
        recipe: {
          label: 'floor',
          anchors: [p(0.08, 0.92), p(0.92, 0.92)],
          outline: [[K(0, 700), K(1344, 700), K(1344, 885), K(0, 885)]],
          subtract: [ISLAND_SHAPE, ...ISLAND_FEET],
        },
      },
    ],
  },
  {
    id: 'kitchen-modern',
    collection: 'kitchen',
    title: 'Modern U-shape',
    tagline: 'Handleless slab kitchen with oak accents',
    ...files('kitchen-modern'),
    items: [
      {
        id: 'wall-cabinets',
        label: 'Wall cabinets',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          outline: [
            [U(443, 116), U(1175, 116), U(1175, 375), U(443, 375)],
            // The side run on the left wall, under the sloping ceiling line
            { points: [U(254, 0), U(351, 0), U(443, 116), U(443, 472), U(254, 428)], snap: false },
          ],
        },
      },
      {
        id: 'base-cabinets',
        label: 'Base cabinets',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [U(880, 770), U(430, 880), U(1420, 900)],
          outline: [
            [U(514, 657), U(1244, 657), U(1244, 887), U(514, 887)],
            // Where the left run meets the main one (snapped, the main run's edge pulled in to 516)
            { points: [U(511, 659), U(518, 657), U(518, 887), U(511, 887)], snap: false },
            // The left run's white fronts, and the right run under the window, in perspective
            { points: [U(351, 707), U(514, 661), U(514, 887), U(351, 1118)], snap: false },
            { points: [U(1244, 658), U(1600, 746), U(1600, 1136), U(1585, 1136), U(1244, 888)], snap: false },
          ],
        },
      },
      {
        id: 'end-panel',
        label: 'Oak panels',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [U(185, 200), U(210, 900)],
          outline: [
            // To the panel's dark side face beside the wall cabinets (x 246–253): snapped, it
            // stopped at x 245
            { points: [U(121, 0), U(253.5, 0), U(253.5, 428), U(121, 428)], snap: false },
            [U(71, 704), U(351, 704), U(351, 1118), U(71, 1118)],
          ],
        },
      },
      {
        id: 'worktop',
        label: 'Worktops',
        kind: 'countertop',
        role: 'worktop',
        recipe: {
          label: 'countertop',
          anchors: [],
          outline: [
            // (down to the foot of the left run's dark front edge, y 708)
            { points: [U(71, 692), U(360, 636), U(1242, 636), U(1244, 657), U(514, 657), U(351, 708.5), U(71, 708.5)], snap: false },
            { points: [U(1244, 640), U(1600, 668), U(1600, 746), U(1244, 658)], snap: false },
          ],
          // The induction hob's black glass stays as it is: only the glass (a slanted quad, traced),
          // so its light rim and the old pale worktop round it take the new finish; a box round it
          // left a white frame round the hob on a dark top
          subtract: [{ points: [U(767.5, 636.3), U(983.5, 636.3), U(991, 644.6), U(765.5, 644.6), U(767.2, 641)], snap: false }],
          // What stands on it: utensils, the basket, the tap, jars, kettle, boards, pan, grinder, vase
          protect: [U(255, 640), U(290, 625), U(330, 625), U(295, 632), U(500, 618), U(527, 622), U(560, 615), U(650, 605), U(700, 600), U(950, 625), U(1075, 615), U(1115, 615), U(1320, 625)],
        },
      },
      {
        id: 'splashback',
        label: 'Splashback wall',
        kind: 'wall',
        role: 'splashback',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [
            // …and beside the window, the strip of back wall right of the wall cabinets up to the
            // ceiling (x 1175–1246.5, from y 140), as the left wall's strip is: stopped at the
            // shelf's height, it left a hard line of the old white wall above the new finish
            { points: [U(443, 474), U(1175, 474), U(1175, 140.5), U(1246.5, 140.5), U(1245, 375), U(1244, 637), U(443, 637)], snap: false },
            { points: [U(71, 0), U(121, 0), U(121, 428), U(254, 428), U(443, 472), U(443, 637), U(360, 637), U(71, 692)], snap: false },
          ],
          // What stands before it, clicked low on each object as for the worktop (a click higher up,
          // on a board or a jar against the wall, took the wall itself), plus the pampas grass and
          // the big vase's branches
          protect: [U(255, 640), U(290, 625), U(330, 625), U(295, 632), U(500, 618), U(527, 622), U(560, 615), U(650, 605), U(700, 600), U(950, 625), U(1075, 615), U(1115, 615), U(1320, 625), U(395, 545)],
          // The big vase's pampas fronds before the wall by the window, by colour against the wall
          // around them (its sun and the plant's shadows vary): a SAM cut took them as one blob
          // with the wall between them, which then stayed white round the plant on a new finish
          protectSoft: [{ region: [[U(1168, 330), U(1250, 330), U(1250, 640), U(1168, 640)]], local: 10, low: 14, high: 45 }],
        },
      },
      {
        id: 'floor',
        label: 'Floor',
        kind: 'floor',
        role: 'floor',
        recipe: {
          label: 'floor',
          anchors: [p(0.5, 0.92)],
          outline: [{ points: [U(0, 1120), U(71, 1118), U(351, 1118), U(514, 887), U(1244, 888), U(1585, 1136), U(0, 1136)], snap: false }],
        },
      },
    ],
  },
  {
    id: 'kitchen-galley',
    collection: 'kitchen',
    title: 'Galley with island',
    tagline: 'Oak galley kitchen with a marble waterfall island',
    ...files('kitchen-galley'),
    items: [
      {
        id: 'wall-cabinets',
        label: 'Wall cabinets',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          // The run's oak case, frames and end box (down to the hood: its niche left of the steel
          // front, and its sloped foot right of it); the fluted glass doors stay glass. Then the
          // end box's side strip beside the hood and the oak shelf with downlights under the hood
          outline: [
            { points: [G(328, 13), G(457, 13), G(652, 382), ...GALLEY_END_BOX_TOP, G(736, 617), G(706, 589), G(686, 587), G(686, 622), G(652, 622), G(652, 632), G(328, 540)], snap: false },
            { points: [G(736, 522), G(744, 530), G(744, 664), G(736, 660)], snap: false },
            { points: GALLEY_HOOD_SHELF, snap: false },
          ],
          // …and the downlights in its underside stay lit
          subtract: [{ points: [G(466, 52), G(648, 388), G(648, 612), G(466, 542)], snap: false }, ...[...GALLEY_DOWNLIGHTS, ...GALLEY_HOOD_LIGHTS].map((points) => ({ points, snap: false }))],
        },
      },
      {
        id: 'tall-units',
        label: 'Tall units',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          outline: [
            [G(902, 493), G(1047, 493), G(1047, 742), G(902, 742)],
            // (inside the doorway's white architrave)
            [G(784, 575), G(902, 575), G(902, 799), G(784, 799)],
          ],
          // The oven in the far run and the pantry's pale brass bar handles and knobs (too pale
          // for the colour rule); the bowl and the tap before the island's tall unit
          subtract: [
            [G(781, 682), G(814, 682), G(814, 745), G(781, 745)],
            ...[GALLEY_BOWL, GALLEY_TAP, ...GALLEY_PANTRY_HANDLES].map((points) => ({ points, snap: false })),
          ],
        },
      },
      {
        id: 'base-cabinets',
        label: 'Base cabinets',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          // From under the worktop's front edge down to the floor line (GALLEY_FLOOR_LINE)
          outline: [{ points: [G(571, 828), G(725, 757.4), G(725, 937.4), G(571, 1261.6)], snap: false }],
          protectColour: [
            brass([[G(571, 740), G(735, 740), G(735, 1280), G(571, 1280)]]),
            // The upright handle on the right-hand drawer is longer than a knob
            { ...brass([[G(664, 918), G(703, 918), G(703, 960), G(664, 960)]]), blobs: { minArea: 22, maxArea: 1500, maxAspect: 8, core: { minSat: 0.55, minShare: 0.1 } } },
          ],
        },
      },
      {
        id: 'island',
        label: 'Island',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          // From the narrow end door beside the tall unit
          outline: [{ points: [G(911, 739), G(927, 741), G(1035, 778), G(1035, 1026), G(927, 851), G(911, 825.5)], snap: false }],
          subtract: GALLEY_ISLAND_HANDLES.map((points) => ({ points, snap: false })),
          // Its oak is warmer than the other runs' (sat 0.45–0.5), so brass is only what is clearly
          // more saturated (0.6–0.8)
          protectColour: [{ ...brass([[G(905, 735), G(1040, 735), G(1040, 1025), G(905, 1025)]], 12), minSat: 0.58, blobs: { minArea: 12, maxArea: 700, maxAspect: 12, core: { minSat: 0.65, minShare: 0.1 } } }],
        },
      },
      {
        id: 'worktop',
        label: 'Worktops',
        kind: 'countertop',
        role: 'worktop',
        recipe: {
          label: 'countertop',
          // The tops and the two waterfall ends are separate planes
          anchors: [G(420, 1050), G(1180, 900), G(1200, 772), G(500, 805)],
          outline: [
            // The top: its back edge where the tile (and at the left end the window frame) meets
            // it, traced (GALLEY_BACK_EDGE), to the front arris, and down past the waterfall front's
            // snapped top so no row between them is left out
            { points: [G(262, 818.5), ...GALLEY_BACK_EDGE, G(750, 733), G(770, 732.5), G(770, 736), G(750, 736.5), G(727, 752.4), G(571, 819.4), G(262, 819)], snap: false },
            // The slab's front edge over the base run, a lit band 5–8 px tall
            { points: [G(571, 819.4), G(727, 752.4), G(727, 757), G(571, 828)], snap: false },
            [G(262, 817), G(571, 817), G(571, 1280), G(262, 1280)],
            { points: [G(927, 736), G(1368, 770), G(1368, 779), G(1035, 780)], snap: false },
            [G(1035, 778), G(1331, 778), G(1331, 1037), G(1035, 1037)],
          ],
          // The hob on the range and the island's sink stay as they are
          subtract: [[G(600, 736), G(765, 728), G(765, 754), G(600, 754)], { points: GALLEY_SINK, snap: false }],
          // The toaster, the copper vase, the tap and the bowl
          protect: [G(533, 746), G(688, 712), G(1052, 712), G(1014, 724)],
        },
      },
      {
        id: 'splashback',
        label: 'Splashback',
        kind: 'wall',
        role: 'splashback',
        recipe: {
          label: 'wall',
          anchors: [],
          // The tile ends at the corner with the end wall (x 715), and at the worktop on the
          // traced back edge (from x 310, left of which is the window frame)
          outline: [{ points: [G(310, 535), G(328, 540), G(652, 632), G(715, 654), G(715, 734.4), ...GALLEY_BACK_EDGE.filter((q) => q.xPct * 1600 >= 309.9).reverse()], snap: false }],
          // The cooker hood above the range, and the oak shelf under it
          subtract: [[G(652, 587), G(735, 587), G(735, 661), G(652, 640)], { points: GALLEY_HOOD_SHELF, snap: false }],
          protect: [G(533, 746), G(688, 712)],
          protectSoft: GALLEY_THIN,
        },
      },
      {
        id: 'floor',
        label: 'Floor',
        kind: 'floor',
        role: 'floor',
        recipe: {
          label: 'floor',
          anchors: [p(0.5, 0.9)],
          // It meets the base run and the range on one straight line (x = 671.5 + (1050 − y) × 0.475,
          // traced from the photo) and the island and its waterfall end at their feet, edge to edge
          // with those items' outlines so no seam of the old floor shows between them
          outline: [{ points: [G(571, 1280), G(571, 1261.6), G(781, 819.5), G(781, 800), G(902, 800), G(911, 825.5), G(927, 851), G(1035, 1026), G(1035, 1037), G(1331, 1037), ...GALLEY_FLOOR_BACK, G(1600, 1280)], snap: false }],
        },
      },
    ],
  },
  {
    id: 'fencing',
    title: 'Front garden fence',
    tagline: 'Front garden boundary in a timber picket fence',
    ...files('fencing'),
    // The client wants the whole house and fence on every screen: roof to lawn, never cut
    whole: true,
    items: [
      {
        id: 'left-fence',
        label: 'Left fence',
        kind: 'custom',
        role: 'fence',
        recipe: {
          label: 'fence',
          anchors: [],
          // From the left edge to the last picket before the path: the boards below the top rail
          // (their feet in the soil at y 1300; the two by the path stop a little higher), the rail,
          // and each picket's rounded top — nothing between the tops, where the hedge shows
          outline: [{ points: [F(0, RAIL_TOP), F(758, RAIL_TOP), F(758, 1292), F(700, 1298), F(0, 1301)], snap: false }, railStrip(0, 758), ...picketDomes(LEFT_PICKETS)],
          // The boards and their rails by their cedar colour: the hedge, agaves, gravel and the
          // shadow behind the boards through the gaps go
          keepColour: PICKET_CEDAR,
        },
      },
      {
        id: 'right-fence',
        label: 'Right fence',
        kind: 'custom',
        role: 'fence',
        recipe: {
          label: 'fence',
          anchors: [],
          // From the gate post beside the path to the right edge; between the tops the neighbour's
          // cedar fence shows, the pickets' own colour, so only the domes are taken up there
          outline: [{ points: [F(898, RAIL_TOP), F(1600, RAIL_TOP), F(1600, 1301), F(898, 1296)], snap: false }, railStrip(898, 1600), ...picketDomes(RIGHT_PICKETS)],
          keepColour: PICKET_CEDAR,
        },
      },
    ],
  },
  {
    // The client's privacy fence in a back garden: horizontal boards between posts, pictured by
    // the client in each post and board colour they offer (npm run fences:garden), each shown whole
    id: 'fencing-garden',
    collection: 'fencing',
    title: 'Privacy fence',
    tagline: 'Back garden privacy fence: horizontal boards between posts',
    ...files('fencing-garden'),
    whole: true,
    pictures: pictured(garden),
    // Masks from where the client's pictures differ (scripts/fenceGarden.py): hover and scenes/qa.ts
    items: [
      { id: 'posts', label: 'Posts', kind: 'custom', role: 'fence', recipe: { label: 'fence', anchors: [], polygonOnly: true } },
      { id: 'boards', label: 'Boards', kind: 'custom', role: 'fence', recipe: { label: 'fence', anchors: [], polygonOnly: true } },
    ],
  },
  gardenFence('fencing-slat', 'Vertical fence', 'Back garden fence: framed panels of close vertical slats', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-mesh', 'Mesh panel fence', 'Back garden fence: black mesh panels between square timber posts', { id: 'mesh-posts', label: 'Posts' }),
  gardenFence('fencing-trellis', 'Square fence', 'Back garden fence: open square trellis panels between posts', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-rustic', 'Rustic pole fence', 'Back garden fence: round-topped timber poles at staggered heights', { id: 'fence', label: 'Fence' }),
  // The patio fence's four designs (the client's Render-4), each pictured in all four colours
  gardenFence('fencing-patio', 'Horizontal screen', 'Patio fence: spaced horizontal boards between dark capped posts', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-patio-vertical', 'Vertical slat screen', 'Patio fence: tall vertical slats, close set', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-patio-wall', 'Solid board wall', 'Patio fence: a solid wall of horizontal boards under a cap', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-patio-louvre', 'Louvre screen', 'Patio fence: fine horizontal louvres between slim posts', { id: 'fence', label: 'Fence' }),
  // The farm fence's seven designs (the client's Render 3), each sent in one colour: the others made
  // from it (make_farm). The wire fence's colour is its posts'
  gardenFence('fencing-farm-board', 'Board-on-board fence', 'Farm fence: tall solid boards between posts', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-farm-wire', 'Wire fence', 'Farm fence: woven wire between round timber posts', { id: 'wire-posts', label: 'Posts' }),
  gardenFence('fencing-farm-rail', 'Two-rail fence', 'Farm fence: two sawn rails between square posts', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-farm-cross', 'Crossbuck fence', 'Farm fence: X-braced panels between posts', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-farm-vinyl', 'Three-rail fence', 'Farm fence: three smooth rails between capped posts', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-farm-split', 'Split rail fence', 'Farm fence: rough split rails through round posts', { id: 'fence', label: 'Fence' }),
  gardenFence('fencing-farm-four', 'Four-rail fence', 'Farm fence: four sawn rails between square posts', { id: 'fence', label: 'Fence' }),
  {
    id: 'media-wall',
    title: 'Media Wall',
    tagline: 'Slatted feature wall with a floating TV unit',
    ...files('media-wall'),
    items: [
      {
        id: 'feature-panel',
        label: 'Feature panel',
        kind: 'wall',
        role: 'panel',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [[M(503, 48), M(890, 48), M(890, 1145), M(503, 1145)]],
          subtract: [MEDIA_TV, MEDIA_UNIT],
          // The vases, books and glass coffee table in front; the chrome chandelier by its brightness
          protect: [M(810, 1070), M(790, 1050), M(855, 990), M(680, 1112), M(560, 1118), M(740, 1170)],
          protectColour: [{ region: [[M(503, 90), M(890, 90), M(890, 275), M(503, 275)]], minValue: 0.62 }],
        },
      },
      {
        id: 'side-panel',
        label: 'Tall side panel',
        kind: 'wall',
        role: 'panel',
        // The TV unit runs in front of it
        recipe: { label: 'wall', anchors: [], outline: [[M(1005, 48), M(1100, 48), M(1100, 1143), M(1005, 1143)]], subtract: [MEDIA_UNIT] },
      },
      {
        id: 'tv-unit',
        label: 'TV unit',
        kind: 'cabinet',
        role: 'front',
        recipe: { label: 'cabinet', anchors: [], outline: [MEDIA_UNIT], protect: [M(300, 1100), M(220, 1000)] },
      },
      {
        id: 'walls',
        label: 'Walls',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [],
          outline: [
            [M(145, 25), M(503, 25), M(503, 1145), M(145, 1145)],
            [M(1100, 25), M(1550, 25), M(1550, 1150), M(1100, 1150)],
          ],
          subtract: [MEDIA_TV, MEDIA_UNIT],
          // The armchair and its cushion, the diffuser and books on the unit
          protect: [M(300, 1100), M(220, 1000), M(222, 800), M(220, 845)],
        },
      },
    ],
  },
  {
    id: 'cabinet',
    title: 'Cabinets',
    tagline: 'A statement sideboard on oak herringbone',
    ...files('cabinet'),
    items: [
      {
        id: 'sideboard',
        label: 'Sideboard',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'cabinet',
          anchors: [],
          // The whole carcass, open niche included: a real re-spray changes its inside too
          outline: [[C(350, 326), C(1095, 326), C(1095, 756), C(350, 756)]],
          protect: [
            // On top: elephant, glass vases, lamp, gold vase, eggs
            C(505, 290), C(625, 270), C(730, 295), C(820, 300), C(930, 250), C(910, 305), C(960, 305), C(1025, 305),
            // In the niche: glasses, candle, little elephant, gnome
            C(690, 400), C(745, 400), C(668, 412), C(660, 500), C(678, 530), C(730, 525), C(770, 522),
            // …and the parts one click left out (SAM took the candle's label and left half only,
            // not the gnome's hat or the glasses' rims): the candle's dark right half and its lid,
            // the elephant's legs, the hat, both rims of the two glasses on the right
            C(764, 406), C(760, 420), C(760, 383), C(665, 420), C(665, 451), C(718, 541), C(716, 521), C(760, 505), C(785, 520),
          ],
          // The lamp's black cable down the back of the niche, and on down to the glasses
          protectColour: [
            { region: [[C(704, 337), C(752, 337), C(752, 535), C(704, 535)]], maxValue: 0.12 },
            // The gold band near the gnome's hat tip, which no click takes: saturated gold against
            // the niche's neutral grey
            { region: [[C(650, 438), C(685, 438), C(685, 470), C(650, 470)]], hueMin: 20, hueMax: 60, minSat: 0.4 },
          ],
        },
      },
      {
        id: 'floor',
        label: 'Floor',
        kind: 'floor',
        role: 'floor',
        recipe: {
          label: 'floor',
          anchors: [p(0.6, 0.85)],
          // Below the skirting and the door's threshold, under the sideboard too (its black frame stays)
          outline: [[C(100, 1067), C(160, 990), C(352, 800), C(352, 756), C(1095, 756), C(1095, 740), C(1600, 735), C(1600, 1067)]],
          // The black frame is neutral; the parquet in the deep shadow under the cabinet is as dark but
          // stays warm (hue 20–45°, sat 0.7+), so it is floor
          // …with its dark contact shadows a few px either side (too thin for the half-res baked light,
          // they would come out lit)
          protectColour: [
            { region: [[C(345, 750), C(1100, 750), C(1100, 810), C(345, 810)]], maxValue: 0.13, maxSat: 0.5, spread: { radius: 4, range: { maxValue: 0.1 } } },
          ],
        },
      },
      {
        id: 'wall',
        label: 'Walls',
        kind: 'wall',
        role: 'wall',
        recipe: {
          label: 'wall',
          anchors: [p(0.15, 0.25), p(0.55, 0.08)],
          // The side wall down to its skirting (above the door casing's plinth block), and the back wall above the sideboard
          outline: [
            [C(152, 0), C(400, 0), C(400, 326), C(350, 326), C(350, 706), C(160, 852), C(160, 824), C(152, 824)],
            [C(400, 0), C(1052, 0), C(1052, 328), C(400, 328)],
          ],
          // Everything standing on the sideboard
          protect: [C(505, 290), C(625, 270), C(730, 295), C(730, 180), C(820, 300), C(930, 250), C(910, 305), C(960, 305), C(1025, 305), C(940, 70), C(925, 140)],
        },
      },
    ],
  },
  {
    id: 'wardrobe',
    title: 'Wardrobe',
    tagline: 'Full-height fitted wardrobe with mirror doors',
    ...files('wardrobe'),
    items: [
      {
        id: 'doors',
        label: 'Wardrobe doors',
        kind: 'cabinet',
        role: 'front',
        recipe: {
          label: 'wardrobe',
          anchors: [p(0.45, 0.45)],
          // Top boxes, cornice strip and the main body (plinth inset 7 px on the left)
          outline: [
            [W(312, 76), W(1272, 76), W(1272, 208), W(312, 208)],
            [W(296, 208), W(1288, 208), W(1288, 218), W(296, 218)],
            [W(300, 218), W(1283, 218), W(1283, 882), W(307, 882), W(307, 849), W(300, 849)],
          ],
          // The two mirrors' glass keeps its reflection
          subtract: [
            [W(484, 236), W(604, 236), W(604, 665), W(484, 665)],
            [W(976, 236), W(1097, 236), W(1094, 666), W(973, 666)],
          ],
          // The palm in front of the right edge: its green leaves, by colour, where they cross the doors
          protectColour: [
            { region: [[W(1195, 500), W(1290, 500), W(1290, 890), W(1195, 890)]], hueMin: 50, hueMax: 170, minSat: 0.12 },
            // The bars themselves: grey aluminium (saturation ≤ 0.23) against oak (≥ 0.35), inside each bar's box
            { region: WARDROBE_HANDLES, maxSat: 0.28 },
          ],
        },
      },
      {
        id: 'floor',
        label: 'Floor',
        kind: 'floor',
        role: 'floor',
        recipe: {
          label: 'floor',
          anchors: [p(0.5, 0.9)],
          // From the door's foot and the skirtings to the wardrobe's plinth; the planter stands on it
          // (the door's foot runs from (31, 1067) to its frame; the right wall's skirting meets the floor
          // from behind the planter to (1600, 935))
          outline: [[W(31, 1067), W(212, 931), W(250, 925), W(300, 882), W(1283, 882), W(1283, 808), W(1325, 806), W(1600, 935), W(1600, 1067)]],
          protect: [W(1410, 860), W(1380, 830)],
        },
      },
    ],
  },
];

export const sceneById = (id: string | null | undefined): Scene | undefined => SCENES.find((s) => s.id === id);
