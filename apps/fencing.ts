import { AppConfig } from './types';

// The front garden fence's two runs, either side of the path
const FENCE = ['left-fence', 'right-fence'];

// Fencing, seven scenes. The front garden: the design (the photo's picket, herringbone, wired,
// geometric slat or diamond lattice), then its colour (Cedar, Black or White; none for the
// herringbone, which comes in one colourway). The back garden's privacy fence: its posts' colour,
// then its boards' (only those the client pictured with those posts). Then how much fence, with
// its price. Each scene only shows the steps for its own items
export const FENCING_APP: AppConfig = {
  id: 'fencing',
  brand: 'Hollin',
  product: 'Fencing',
  noun: 'fence',
  hero: {
    title: 'Design your new fence',
    blurb: 'Choose a fence design and its colour and see it on a real home as you go, then pick a length to see the price. Download your design or ask us for a quote.',
    badges: ['Free site survey', 'No obligation', 'Takes a minute'],
    cta: 'Start designing',
  },
  sceneIds: ['fencing', 'fencing-garden', 'fencing-slat', 'fencing-mesh', 'fencing-trellis', 'fencing-rustic', 'fencing-patio'],
  // The front page offers two: the front garden's picket, or a privacy fence for the back, whose
  // six designs (each its own scene, pictured by the client) are picked in the next step
  sceneChoice: {
    title: 'Choose your fence',
    hint: 'A picket-style fence for the front garden, or a privacy fence for the back.',
    groups: [
      {
        id: 'privacy',
        title: 'Privacy fence',
        sceneIds: ['fencing-garden', 'fencing-slat', 'fencing-mesh', 'fencing-trellis', 'fencing-rustic', 'fencing-patio'],
        step: { id: 'fence-style', title: 'Pick your fence', hint: 'Six privacy fences for the back garden. Tap one to see it.' },
      },
    ],
  },
  steps: [
    { id: 'design', title: 'Pick your fence', hint: 'Tap a design to see it along the whole boundary.', style: 'fence' },
    // The herringbone comes in one colourway: no colour to choose
    { id: 'colour', title: 'Choose a colour', hint: 'Stains and paints for the boards, posts and rails.', finish: { itemIds: FENCE, label: 'Colour', exclude: ['fen-espresso'] }, skipIf: { style: 'fence', options: ['herringbone'] } },
    // The privacy fence: no cedar posts
    { id: 'posts', title: 'Choose your posts', hint: 'The posts and the frame around each panel.', finish: { itemIds: ['posts'], label: 'Posts', exclude: ['fen-cedar'], noun: 'posts' } },
    { id: 'boards', title: 'Choose your boards', hint: 'Horizontal boards between the posts.', finish: { itemIds: ['boards'], label: 'Boards', noun: 'boards' } },
    // The back garden's other designs: the whole fence in one colour; the mesh fence's posts (its
    // mesh panels are black in every picture)
    { id: 'fence-colour', title: 'Choose a colour', hint: 'One colour for the whole fence.', finish: { itemIds: ['fence'], label: 'Colour' } },
    { id: 'mesh-posts', title: 'Choose your posts', hint: 'Timber posts between black mesh panels.', finish: { itemIds: ['mesh-posts'], label: 'Posts', noun: 'posts' } },
    { id: 'length', title: 'How much fence?', hint: 'Prices include posts, fixings and fitting.', length: true },
  ],
  transition: 'wipe',
  pricing: {
    styleGroup: 'fence',
    currency: 'USD',
    locale: 'en-US',
    lengths: [
      { id: '100m', label: '100 m', metres: 100 },
      { id: '1000m', label: '1000 m', metres: 1000 },
    ],
    // Installed prices in US dollars, US market 2026 (posts, concrete, hardware, labour; ex. old
    // fence removal), from per-linear-foot rates (1 m = 3.28 ft): a cedar picket about $32/ft
    // (range $20–$45); the mixed-timber herringbone in its steel frame about $75/ft and the
    // geometric slat about $62/ft (custom horizontal and pattern work runs $50–$100); a timber-framed
    // welded wire fence about $22/ft ($15–$30); the diamond lattice, a solid cedar board fence with a
    // cross-braced overlay, about $45/ft ($35–$60); the privacy fence, horizontal boards between
    // powder-coated posts, about $55/ft ($40–$75); the back garden's other designs: framed vertical slats
// about $50/ft ($35–$65), welded mesh panels between timber posts about $28/ft ($20–$40), square
// trellis panels about $45/ft ($35–$60), rustic round-top poles about $38/ft ($28–$50); the patio's spaced horizontal cedar screen about $60/ft
// ($45–$80). 1000 m at about 12% less per metre. The client may adjust
    prices: {
      original: { '100m': 10500, '1000m': 92000 },
      herringbone: { '100m': 24500, '1000m': 215000 },
      wired: { '100m': 7200, '1000m': 63000 },
      slat: { '100m': 20500, '1000m': 180000 },
      lattice: { '100m': 14800, '1000m': 130000 },
      'fencing-garden': { '100m': 18000, '1000m': 158000 },
      'fencing-slat': { '100m': 16400, '1000m': 144000 },
      'fencing-mesh': { '100m': 9200, '1000m': 81000 },
      'fencing-trellis': { '100m': 14800, '1000m': 130000 },
      'fencing-rustic': { '100m': 12500, '1000m': 110000 },
      'fencing-patio': { '100m': 19700, '1000m': 173000 },
    },
  },
};
