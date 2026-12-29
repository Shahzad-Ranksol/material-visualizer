import { APP } from '../../apps';
import type { AppConfig } from '../../apps';

// The admin's colours. Each app's admin uses `studio` (the customer pages' palette) unless its
// config names another (`adminTheme`): the kitchen's is Native Coast's own site's, dark burgundy
// with cream text and copper accents. `css` becomes the `admin-*` Tailwind colours (index.html)
// through custom properties set by AdminShell; `chart`, `world` and `pictures` are read directly
// by the SVG charts, the 3D world and the canvas pictures.

const STUDIO = {
  scheme: 'light',
  css: {
    page: '#f6f3ec',
    card: '#ffffff',
    mist: '#eeeae1',
    line: '#ddd7ca',
    ink: '#1e2b29',
    soft: '#5e6a67',
    accent: '#a9824a',
    // Buttons and the active tab
    action: '#1e2b29',
    'action-hover': '#343f3d',
    'action-ink': '#f6f3ec',
    // The dark banner and the sign-in page's brand side
    panel: '#1e2b29',
    'panel-ink': '#f6f3ec',
    'panel-accent': '#d9c39c',
    // Up / down figures, the error message
    up: '#2f6b4a',
    'up-bg': '#e7f0ea',
    down: '#8a3b25',
    'down-bg': '#f7e9e4',
    // The command center: the 3D stage and the glass panels over it
    stage: '#1e2b29',
    'stage-ink': '#ffffff',
    glass: '#1e2b29',
    hot: '#c8763f',
    'hot-fill': '#c8763f',
    'hot-soft': '#e8a070',
    gold: '#d9b271',
    live: '#5fb37a',
    fall: '#e07b5a',
  },
  chart: {
    visitors: '#7d9a8c',
    designs: '#1e2b29',
    quotes: '#a9824a',
    grid: '#ece7dc',
    bar: '#1e2b29',
    barInk: '#f6f3ec',
    lastBar: '#a9824a',
    lastBarInk: '#f6f3ec',
    // How much each funnel bar fades after the one before (none where it would dim the labels)
    barFade: 0.12,
    booked: '#e6b450',
    measured: '#c8763f',
    quoted: '#5fb37a',
  },
  world: {
    brass: '#c39553',
    brassLight: '#e4cda4',
    sage: '#8fb3a1',
    spruce: '#1e2b29',
    paper: '#f6f3ec',
    clay: '#c96f4a',
    packet: '#d9c39c',
    groundLight: '#0f1715',
  },
  pictures: { direct: '#1e2b29', directInk: '#f6f3ec', referral: '#a9824a', crews: ['#c39553', '#8fb3a1', '#c96f4a', '#d9c39c'] },
};

export type AdminPalette = typeof STUDIO;

// From https://mk-ten-phi.vercel.app/ (its --ink, --shore-2, --stone, --paper, --ink-2, --accent*, --brass)
const NATIVE_COAST: AdminPalette = {
  scheme: 'dark',
  css: {
    page: '#1a0a0e',
    card: '#240b0d',
    mist: '#38121b',
    line: '#4a2a2b',
    ink: '#f5ecd7',
    soft: '#d8beaf',
    accent: '#e3885e',
    action: '#b04324',
    'action-hover': '#7a3422',
    'action-ink': '#ffffff',
    panel: '#4c0507',
    'panel-ink': '#f5ecd7',
    'panel-accent': '#ea9b76',
    up: '#8fd0a4',
    'up-bg': '#1f3227',
    down: '#ffb3a1',
    'down-bg': '#5a1a14',
    stage: '#1a0a0e',
    'stage-ink': '#f5ecd7',
    glass: '#240b0d',
    hot: '#e3885e',
    'hot-fill': '#b04324',
    'hot-soft': '#ea9b76',
    gold: '#e9c27f',
    live: '#7cc794',
    fall: '#ff9c86',
  },
  chart: {
    visitors: '#b0707a',
    designs: '#f5ecd7',
    quotes: '#e3885e',
    grid: '#3d1e20',
    bar: '#b04324',
    barInk: '#ffffff',
    lastBar: '#e3885e',
    lastBarInk: '#1a0a0e',
    barFade: 0,
    booked: '#e9c27f',
    measured: '#e3885e',
    quoted: '#7cc794',
  },
  world: {
    brass: '#e3885e',
    brassLight: '#f5cdb0',
    sage: '#d8beaf',
    spruce: '#38121b',
    paper: '#f5ecd7',
    clay: '#b04324',
    packet: '#ea9b76',
    groundLight: '#1a0a0e',
  },
  pictures: { direct: '#4c0507', directInk: '#f5ecd7', referral: '#b04324', crews: ['#e3885e', '#d8beaf', '#b04324', '#ea9b76'] },
};

const PALETTES = { studio: STUDIO, 'native-coast': NATIVE_COAST };

export const adminPaletteFor = (app: Pick<AppConfig, 'adminTheme'>): AdminPalette => PALETTES[app.adminTheme ?? 'studio'];

export const ADMIN: AdminPalette = adminPaletteFor(APP);

/** '#1a0a0e' → '26 10 14', so Tailwind can add an opacity (`bg-admin-glass/75`). */
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');

/** The palette as the custom properties behind the `admin-*` colours. */
export const adminVars = (palette: AdminPalette): Record<string, string> =>
  Object.fromEntries(Object.entries(palette.css).map(([name, hex]) => [`--admin-${name}`, channels(hex)]));
