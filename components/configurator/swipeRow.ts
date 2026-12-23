// Choices as a row to swipe through sideways on phones and tablets (snapping, about three cards in
// view so the cut one says there are more; the page itself scrolls down as usual), and as a grid on
// wide screens with as many columns as `useFitColumns` (fitGrid.ts) says fit, 3 by default: the
// front page's layouts, the layout step, a step's designs
export const swipeRow =
  '-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:-mx-8 sm:scroll-px-8 sm:px-8 lg:mx-0 lg:grid lg:grid-cols-[repeat(var(--fit-cols,3),minmax(0,1fr))] lg:gap-2 lg:overflow-visible lg:px-0 lg:pb-0';

export const SWIPE_ITEM = 'flex w-[34%] shrink-0 snap-start flex-col sm:w-[24%] lg:w-auto';

/** A picked card scrolls fully into view in its row. */
export const revealCard = (el: HTMLElement) => el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });

// A card in a `PairGrid` (fitGrid.tsx): two to a row on every screen; on wide screens a tile, its
// picture (`PAIR_THUMB`) on the left and its name (`PAIR_LABEL`) beside it
export const PAIR_ITEM = 'flex min-w-0 flex-col lg:flex-row lg:items-center lg:gap-3';
export const PAIR_THUMB = 'lg:!w-[var(--pair-thumb,120px)] lg:shrink-0';
// Its name: two lines' room under the picture, so every card is one height; beside it on wide screens
export const PAIR_LABEL = 'min-h-[2.75em] leading-[1.375] lg:!mt-0 lg:min-h-0 lg:!text-[15px]';
