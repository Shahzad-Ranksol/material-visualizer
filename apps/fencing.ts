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
    currency: 'GBP',
    locale: 'en-GB',
    lengths: [
      { id: '100m', label: '100 m', metres: 100 },
      { id: '1000m', label: '1000 m', metres: 1000 },
    ],
    // Installed prices, UK market 2026 (posts, fixings, fitting; ex. old fence removal): softwood
    // picket at the plain end of the £60–£150/m range for garden fencing, the bespoke chevron and
    // diamond-lattice designs at its top, garden mesh on timber posts above farm stock fencing
    // (£7–£10/m). 1000 m at about 12% less per metre. The client may adjust
    prices: {
      original: { '100m': 6500, '1000m': 57000 },
      chevron: { '100m': 15000, '1000m': 132000 },
      diamond: { '100m': 12500, '1000m': 110000 },
      // bespoke designs, cut and assembled on site: the top of the range
      'peaked-herringbone': { '100m': 17500, '1000m': 155000 },
      'peaked-diamond': { '100m': 14500, '1000m': 128000 },
      'two-tone-chevron': { '100m': 16000, '1000m': 140000 },
      wired: { '100m': 2800, '1000m': 24000 },
    },
  },
};
