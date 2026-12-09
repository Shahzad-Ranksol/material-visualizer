import type { AppConfig, LengthOption } from '../../apps/types';
import { ORIGINAL, STYLE_GROUPS } from '../../scenes/styles';

// Prices for an app that sells by length (fencing): a total per design and length, from the app's
// price list. Pure, unit-tested.

/**
 * The design a price is looked up for: the chosen style of the priced group, else the photo's own;
 * in a scene without that group (the privacy fence), the scene itself.
 */
export const pricedDesign = (app: AppConfig, styles: Record<string, string>, sceneId?: string) => {
  if (!app.pricing) return ORIGINAL;
  if (sceneId && !STYLE_GROUPS.some((g) => g.id === app.pricing!.styleGroup && g.sceneId === sceneId)) return sceneId;
  return styles[app.pricing.styleGroup] ?? ORIGINAL;
};

/** The length options on offer (none for an app without a price list). */
export const lengthOptions = (app: AppConfig): LengthOption[] => app.pricing?.lengths ?? [];

/** A length option by id, else null. */
export const lengthById = (app: AppConfig, id: string | undefined) => lengthOptions(app).find((l) => l.id === id) ?? null;

/** The total for a design over a length, or null when the list has no price for it. */
export const priceFor = (app: AppConfig, design: string, lengthId: string): number | null => app.pricing?.prices[design]?.[lengthId] ?? null;

/** The lowest price per metre a design is offered at (for "from $X / m"), or null. */
export const fromPerMetre = (app: AppConfig, design: string): number | null => {
  const rates = lengthOptions(app)
    .map((l) => {
      const total = priceFor(app, design, l.id);
      return total === null ? null : total / l.metres;
    })
    .filter((r): r is number => r !== null);
  return rates.length ? Math.min(...rates) : null;
};

/** A price in the app's currency, whole units ("$4,500"); `cents` keeps two decimals ("$4.50"). */
export const formatPrice = (app: AppConfig, amount: number, cents = false) =>
  new Intl.NumberFormat(app.pricing?.locale ?? 'en-US', {
    style: 'currency',
    currency: app.pricing?.currency ?? 'USD',
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(amount);
