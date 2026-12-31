import type { SceneCategory } from '../scenes/types';

// One customer app (Kitchen, Bathroom, Fencing, Paint): the same configurator, its own brand, scenes
// and steps. The build picks one with VITE_APP (apps/index.ts); each is its own Vercel project.

export type AppId = 'kitchen' | 'bathroom' | 'fencing' | 'paint';

/**
 * One question in the wizard. `style` offers that style group's baked designs as cards; `finish`
 * offers the finishes that fit every one of `itemIds` and applies the chosen one to all of them.
 * A step may ask both (a worktop's shape, then its material).
 */
export interface DesignStep {
  id: string;
  title: string;
  hint: string;
  style?: string;
  // `exclude`: material categories or ids not offered on this step (the kitchen's colour step: no
  // woods, no Pure White)
  // `each`: every item has its own finish, given by clicking it on the picture (the paint app's
  // walls and ceiling), instead of one finish for all of them
  // `together`: an item painted with another while the two are alike (the fireplace with its wall)
  // `noun`: what the finish is named on in the look's words ("White posts · Black boards")
  finish?: { itemIds: string[]; label?: string; exclude?: string[]; noun?: string; each?: true; together?: Record<string, string> };
  // Left out while a style group has one of these designs (no colour step for a wired fence)
  skipIf?: { style: string; options: string[] };
  // Left out on these scenes (the farm fences: no colour to choose, each shown as the client drew it)
  skipScenes?: string[];
  // The texture step: each wall painted on the steps before, in a texture of its shade (the paint app)
  texture?: true;
  // The length step: the app's price list's lengths, each with its price for the chosen design
  length?: true;
}

/** A length a customer can order (100 m, 1000 m). */
export interface LengthOption {
  id: string;
  label: string;
  metres: number;
}

/**
 * An app that sells by length: its lengths and the total for each design over each. Designs are
 * the options of `styleGroup` (plus 'original', the photo's own design); a scene without that
 * group (the fencing app's privacy fence) is one design, priced under its scene id.
 */
export interface Pricing {
  styleGroup: string;
  currency: string;
  locale: string;
  lengths: LengthOption[];
  prices: Record<string, Record<string, number>>;
}

/**
 * Scenes chosen together on the front page under one card (the group's title, its first scene's
 * picture), then one of them in the group's own step right after the scene choice.
 */
export interface SceneGroup {
  id: string;
  title: string;
  sceneIds: SceneCategory[];
  step: { id: string; title: string; hint: string };
}

export interface AppConfig {
  id: AppId;
  // The wordmark: the brand ("Native Coast") over its product line ("Kitchen Appliances")
  brand: string;
  product: string;
  // What a customer designs, in a sentence ("a quote for this kitchen design")
  noun: string;
  // Menu items on the right of the header; `current` marks the page you are on, `href` makes the
  // item a link (without one it is a label)
  nav?: { label: string; current?: boolean; href?: string }[];
  // Items the app leaves as shown: no step offers them, and a share link can't change them
  fixedItems?: string[];
  hero: { title: string; blurb: string; badges: string[]; cta: string };
  sceneIds: SceneCategory[];
  // With several scenes: how the choice between them is asked, on the front page and as the first
  // step (default the kitchens' "Choose your layout"). `groups` gather scenes under one card there
  // (fencing's Privacy fence: six back-garden fences), each asked next in a step of its own
  sceneChoice?: { title: string; hint: string; groups?: SceneGroup[] };
  steps: DesignStep[];
  // Where "Request a quote" is addressed (empty: the customer's mail app picks)
  quoteEmail?: string;
  // Ask the customer's name, phone and email on the summary; they go into the quote request
  quoteForm?: true;
  // Prices by design and length (fencing)
  pricing?: Pricing;
  // How a new look arrives on the picture: an even cross-fade (default), or swept in from the
  // left (fencing, as in the client's reference video)
  transition?: 'fade' | 'wipe';
  // The admin's palette (components/admin/adminTheme.ts); default the customer pages' colours
  adminTheme?: 'studio' | 'native-coast';
}
