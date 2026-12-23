import React, { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { swipeRow } from './swipeRow';

/**
 * The fewest columns from `min` up to `max` at which `count` cards fit `height` (all in one unit).
 * With `card`, cards are never wider than that: as many columns as that takes, empty ones included,
 * so the cards keep one modest size on every screen (the fencing, like the kitchen's).
 */
export const fitColumns = (
  { count, width, height, gap, chrome, aspect, min, max, minCard, card }: {
    count: number; width: number; height: number; gap: number;
    // The card's height besides its picture (label, padding), its width besides it, and the picture's shape
    chrome: { w: number; h: number }; aspect: number;
    min: number; max: number; minCard: number; card?: number;
  },
): number => {
  const from = Math.max(1, Math.min(min, count), card ? Math.ceil((width + gap) / (card + gap)) : 0);
  for (let cols = from; cols <= Math.max(from, Math.min(max, count)); cols++) {
    const colW = (width - gap * (cols - 1)) / cols;
    if (cols > from && colW < minCard) return cols - 1;
    const rows = Math.ceil(count / cols);
    const cardH = (colW - chrome.w) / aspect + chrome.h;
    if (rows * cardH + gap * (rows - 1) <= height + 0.5) return cols;
  }
  return Math.max(from, Math.min(max, count));
};

/** The fencing's cards at most this wide (CSS px), about the kitchen's (118 px, 4:3) in area. */
export const SMALL_CARD = 112;

/**
 * Wide screens (lg+): a step's cards as a grid with as few columns as fit the room left under the
 * title in their scrolling card (`data-fit-area`), so no step scrolls: 3 to a row in a wide card
 * (2 in a narrow one, under 560 px), more when the screen is short. Phones keep the swipe row.
 * Returns the grid's ref and its style (`--fit-cols`, read by `swipeRow`'s grid).
 */
export const useFitColumns = (count: number, min?: number, cardMax?: number) => {
  const ref = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState<number | null>(null);

  useLayoutEffect(() => {
    const grid = ref.current;
    const area = grid?.closest<HTMLElement>('[data-fit-area]');
    if (!grid || !area) return;
    const wide = window.matchMedia('(min-width: 1024px)');
    const measure = () => {
      if (!wide.matches) return setCols(null);
      const card = grid.firstElementChild as HTMLElement | null;
      const thumb = card?.querySelector<HTMLElement>('[data-fit-thumb]');
      if (!card || !thumb) return;
      // Everything in the zoomed page's own pixels (offset sizes ignore the zoom)
      const g = getComputedStyle(grid);
      const gap = parseFloat(g.rowGap) || 0;
      const a = getComputedStyle(area);
      const z = area.getBoundingClientRect().height / (area.offsetHeight || 1) || 1;
      const top = (grid.getBoundingClientRect().top - area.getBoundingClientRect().top) / z + area.scrollTop;
      const height = area.clientHeight - top - parseFloat(a.paddingBottom || '0');
      const width = grid.clientWidth;
      const next = fitColumns({
        count,
        width,
        height,
        gap,
        // The tallest card's (a name on two lines)
        chrome: {
          w: card.offsetWidth - thumb.offsetWidth,
          h: Math.max(...Array.from(grid.children, (c) => (c as HTMLElement).offsetHeight - ((c as HTMLElement).querySelector<HTMLElement>('[data-fit-thumb]')?.offsetHeight ?? 0))),
        },
        aspect: thumb.offsetWidth / (thumb.offsetHeight || 1),
        min: min ?? (width >= 500 ? 3 : 2),
        max: 6,
        minCard: 80,
        card: cardMax,
      });
      setCols((c) => (c === next ? c : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(area);
    ro.observe(grid);
    wide.addEventListener('change', measure);
    return () => {
      ro.disconnect();
      wide.removeEventListener('change', measure);
    };
  }, [count, min, cardMax]);

  return { ref, style: cols ? ({ '--fit-cols': cols } as CSSProperties) : undefined };
};

/** A step's choices: the swipe row on phones, the fitted grid on wide screens. Each card marks its picture `data-fit-thumb`. */
export const FitGrid: React.FC<{ count: number; min?: number; small?: boolean; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>> = ({ count, min, small, className = '', children, ...rest }) => {
  const { ref, style } = useFitColumns(count, min, small ? SMALL_CARD : undefined);
  return (
    <div ref={ref} style={style} className={`${swipeRow} ${className}`} {...rest}>
      {children}
    </div>
  );
};

/**
 * Wide screens: the fence cards two to a row as tiles, each its square picture with its name beside
 * it, filling the row. The picture's side lets `count` tiles fit `height`: at most `max` and a third
 * of the tile, at least `min` (below that the tiles scroll in their panel rather than shrink to
 * stamps: the farm's seven on a short laptop). `chrome`: a tile's height besides its picture. One unit.
 */
export const pairThumb = (
  { count, width, height, gap, chrome, min = 72, max = 150 }: { count: number; width: number; height: number; gap: number; chrome: number; min?: number; max?: number },
): number => {
  const rows = Math.ceil(count / 2);
  const byHeight = (height - gap * (rows - 1)) / rows - chrome;
  const tile = (width - gap) / 2;
  return Math.floor(Math.max(min, Math.min(max, tile * 0.45, byHeight)));
};

// Two to a row on every screen: phones and tablets cards the row's full width, wide screens tiles
// (`PAIR_ITEM`) whose picture (`--pair-thumb`, from `usePairThumb`) is as large as fits under the title
const pairGrid = 'grid grid-cols-2 gap-2 sm:gap-3 lg:gap-2.5';

const usePairThumb = (count: number) => {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<number | null>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    const area = grid?.closest<HTMLElement>('[data-fit-area]');
    if (!grid || !area) return;
    const wide = window.matchMedia('(min-width: 1024px)');
    const measure = () => {
      if (!wide.matches) return setThumb(null);
      const first = grid.firstElementChild as HTMLElement | null;
      const pic = first?.querySelector<HTMLElement>('[data-fit-thumb]');
      if (!first || !pic) return;
      const gap = parseFloat(getComputedStyle(grid).rowGap) || 0;
      const z = area.getBoundingClientRect().height / (area.offsetHeight || 1) || 1;
      const top = (grid.getBoundingClientRect().top - area.getBoundingClientRect().top) / z + area.scrollTop;
      const height = area.clientHeight - top - parseFloat(getComputedStyle(area).paddingBottom || '0');
      // A tile's own padding and border, read from its style (its height may be its name's)
      const cs = getComputedStyle(first);
      const chrome = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce((sum, k) => sum + (parseFloat(cs[k as 'paddingTop']) || 0), 0);
      const next = pairThumb({ count, width: grid.clientWidth, height, gap, chrome });
      setThumb((t) => (t === next ? t : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(area);
    ro.observe(grid);
    wide.addEventListener('change', measure);
    return () => {
      ro.disconnect();
      wide.removeEventListener('change', measure);
    };
  }, [count]);
  return { ref, style: thumb ? ({ '--pair-thumb': `${thumb}px` } as CSSProperties) : undefined };
};

/** Fence cards two to a row on every screen, sized to fit. Each card marks its picture `data-fit-thumb`. */
export const PairGrid: React.FC<{ count: number; children: React.ReactNode } & React.HTMLAttributes<HTMLDivElement>> = ({ count, className = '', children, ...rest }) => {
  const { ref, style } = usePairThumb(count);
  return (
    <div ref={ref} style={style} className={`${pairGrid} ${className}`} {...rest}>
      {children}
    </div>
  );
};
