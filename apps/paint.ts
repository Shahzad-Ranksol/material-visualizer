import { AppConfig } from './types';

// Hollin Paints: each wall of a room and its ceiling, clicked on the picture, in any of the shades
// (scenes/paintShades.json). Everything else stays as photographed.
export const PAINT_APP: AppConfig = {
  id: 'paint',
  brand: 'Hollin',
  product: 'Paints',
  noun: 'paint',
  hero: {
    title: 'Paint your room',
    blurb: 'Click any wall or the ceiling of a real room and see it in the colour you pick. Then download your design or ask for a quote.',
    badges: ['Free colour visit', 'No obligation', 'Takes a minute'],
    cta: 'Start painting',
  },
  quoteForm: true,
  sceneIds: ['paint-bedroom', 'paint-living', 'paint-kitchen', 'paint-bathroom'],
  sceneChoice: { title: 'Choose your room', hint: 'Pick the room closest to yours, then try any colour on it.' },
  steps: [
    // Every wall and the ceiling on one step, each clicked on the picture (a room without one of them leaves it out)
    {
      id: 'paint',
      title: 'Click a wall to paint it',
      hint: 'Screens differ, so check a real sample before you buy.',
      finish: { itemIds: ['walls', 'feature-wall', 'fireplace-wall', 'fireplace', 'media-wall', 'window-wall', 'pillar', 'ceiling'], each: true, together: { 'fireplace-wall': 'fireplace' } },
    },
    // …then a texture on any wall painted (never the ceiling), or smooth as it is
    { id: 'texture', title: 'Add a texture', hint: 'Optional. Each comes in the colour you picked; leave a wall smooth if you prefer.', texture: true },
  ],
};
