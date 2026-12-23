import { describe, expect, it } from 'vitest';
import { fitColumns, pairThumb } from '../../components/configurator/fitGrid';

const base = { width: 560, gap: 8, chrome: { w: 18, h: 44 }, aspect: 4 / 3, min: 3, max: 6, minCard: 100 };

describe('fitColumns', () => {
  it('keeps 3 to a row when the cards fit', () => {
    expect(fitColumns({ ...base, count: 4, height: 600 })).toBe(3);
  });
  it('adds columns on a short screen instead of scrolling', () => {
    // 7 cards at 3 to a row are 3 rows of ~176 px: too tall for 400
    expect(fitColumns({ ...base, count: 7, height: 400 })).toBe(4);
  });
  it('never more columns than cards, nor below the minimum card width', () => {
    expect(fitColumns({ ...base, count: 2, height: 10 })).toBe(2);
    expect(fitColumns({ ...base, count: 12, height: 10, width: 400 })).toBe(3);
  });
  it('with a card width, keeps cards small: more columns, empty ones included', () => {
    // 560 wide, cards at most 112: 5 columns even for 4 cards
    expect(fitColumns({ ...base, count: 4, height: 600, card: 112 })).toBe(5);
  });
});

describe('pairThumb', () => {
  it('fills the row when there is height, fits the height when there is not, never a stamp', () => {
    // Four tiles, plenty of room: at most 45% of the tile (315 wide)
    expect(pairThumb({ count: 4, width: 640, height: 600, gap: 10, chrome: 18 })).toBe(141);
    // Seven tiles (four rows) in 560: each row 132.5 less its padding
    expect(pairThumb({ count: 7, width: 640, height: 560, gap: 10, chrome: 18 })).toBe(114);
    // Far too short: the smallest picture, the tiles scroll
    expect(pairThumb({ count: 7, width: 640, height: 200, gap: 10, chrome: 18 })).toBe(72);
  });
});
