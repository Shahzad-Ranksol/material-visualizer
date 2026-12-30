import { AppConfig } from './types';

// Hollin Paints: a room's walls, one feature wall and its ceiling in any of the shades
// (scenes/paintShades.json). Everything else stays as photographed.
export const PAINT_APP: AppConfig = {
  id: 'paint',
  brand: 'Hollin',
  product: 'Paints',
  noun: 'paint',
  hero: {
    title: 'Paint your room',
    blurb: 'Choose your wall colour, a feature wall and the ceiling and see them on a real room as you go. Then download your design or ask for a quote.',
    badges: ['Free colour visit', 'No obligation', 'Takes a minute'],
    cta: 'Start painting',
  },
  sceneIds: ['paint-bedroom', 'paint-living'],
  sceneChoice: { title: 'Choose your room', hint: 'Pick the room closest to yours, then try any colour on it.' },
  steps: [
    { id: 'walls', title: 'Paint your walls', hint: 'Screens differ, so check a real sample before you buy.', finish: { itemIds: ['walls'], followers: ['feature-wall'] } },
    { id: 'feature', title: 'Pick a feature wall', hint: 'Give one wall its own colour, or press Next to keep it the same as the rest.', finish: { itemIds: ['feature-wall'] } },
    { id: 'ceiling', title: 'Paint the ceiling', hint: 'A shade lighter than the walls makes a room feel taller.', finish: { itemIds: ['ceiling'] } },
  ],
};
