import { AppConfig } from './types';

// The fence's two runs, either side of the path
const FENCE = ['left-fence', 'right-fence'];

// Fencing: the design (the client's four, Styles.pdf: the photo's picket, herringbone, wired or
// geometric slat), then its colour (Cedar, Black or White; none for the herringbone, which comes in
// one colourway), then how much fence, with its price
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
  sceneIds: ['fencing'],
  steps: [
    { id: 'design', title: 'Pick your fence', hint: 'Tap a design to see it along the whole boundary.', style: 'fence' },
    // The herringbone comes in one colourway: no colour to choose
    { id: 'colour', title: 'Choose a colour', hint: 'Stains and paints for the boards, posts and rails.', finish: { itemIds: FENCE, label: 'Colour' }, skipIf: { style: 'fence', options: ['herringbone'] } },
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
    // cross-braced overlay, about $45/ft ($35–$60). 1000 m at about 12% less per metre. The client may adjust
    prices: {
      original: { '100m': 10500, '1000m': 92000 },
      herringbone: { '100m': 24500, '1000m': 215000 },
      wired: { '100m': 7200, '1000m': 63000 },
      slat: { '100m': 20500, '1000m': 180000 },
      lattice: { '100m': 14800, '1000m': 130000 },
    },
  },
};
