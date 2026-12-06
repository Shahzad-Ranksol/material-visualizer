import { AppConfig } from './types';

// The fence's two runs, either side of the path
const FENCE = ['left-fence', 'right-fence'];

// Fencing: the design (the photo's picket, chevron, diamond lattice, peaked herringbone, peaked
// diamond, two-tone chevron or wired), then its colour
// (none for a wired fence), then how much fence, with its price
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
    // A wired fence is galvanised steel: no colour to choose
    { id: 'colour', title: 'Choose a colour', hint: 'Stains and paints for the boards, posts and rails.', finish: { itemIds: FENCE, label: 'Colour' }, skipIf: { style: 'fence', options: ['wired'] } },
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
    // (range $20–$45), the custom chevron, lattice and peaked designs $58–$80/ft (custom
    // horizontal and pattern work runs $50–$100), welded wire on wood posts about $16/ft ($8–$20).
    // 1000 m at about 12% less per metre. The client may adjust
    prices: {
      original: { '100m': 10500, '1000m': 92000 },
      chevron: { '100m': 22500, '1000m': 198000 },
      diamond: { '100m': 19000, '1000m': 167000 },
      // bespoke designs, cut and assembled on site: the top of the range
      'peaked-herringbone': { '100m': 26500, '1000m': 233000 },
      'peaked-diamond': { '100m': 21500, '1000m': 189000 },
      'two-tone-chevron': { '100m': 24500, '1000m': 215000 },
      wired: { '100m': 5200, '1000m': 45000 },
    },
  },
};
