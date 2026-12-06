import { describe, expect, it } from 'vitest';
import { decodeLook, encodeLook, initialStudioState, lookKey, studioReducer } from '../../scenes/studioState';

describe('studioReducer', () => {
  const base = initialStudioState('kitchen');

  it('plain click selects one item, clicking it again deselects', () => {
    let s = studioReducer(base, { type: 'select', itemId: 'island', additive: false });
    expect(s.selected).toEqual(['island']);
    s = studioReducer(s, { type: 'select', itemId: 'worktop', additive: false });
    expect(s.selected).toEqual(['worktop']);
    s = studioReducer(s, { type: 'select', itemId: 'worktop', additive: false });
    expect(s.selected).toEqual([]);
  });

  it('additive click toggles items in a multi-selection', () => {
    let s = studioReducer(base, { type: 'select', itemId: 'island', additive: true });
    s = studioReducer(s, { type: 'select', itemId: 'base-cabinets', additive: true });
    expect(s.selected).toEqual(['island', 'base-cabinets']);
    s = studioReducer(s, { type: 'select', itemId: 'island', additive: true });
    expect(s.selected).toEqual(['base-cabinets']);
  });

  it('applies a finish to every selected item and keeps others', () => {
    let s = studioReducer(base, { type: 'selectAll', itemIds: ['island', 'base-cabinets'] });
    s = studioReducer(s, { type: 'apply', materialId: 'kit-navy-lacquer' });
    s = studioReducer(s, { type: 'select', itemId: 'worktop', additive: false });
    s = studioReducer(s, { type: 'apply', materialId: 'kit-bianco-quartz' });
    expect(s.assignments).toEqual({ island: 'kit-navy-lacquer', 'base-cabinets': 'kit-navy-lacquer', worktop: 'kit-bianco-quartz' });
  });

  it('applying with nothing selected changes nothing', () => {
    expect(studioReducer(base, { type: 'apply', materialId: 'x' })).toBe(base);
  });

  it('removes one finish; reset clears all; switching scene starts fresh', () => {
    let s = studioReducer(base, { type: 'selectAll', itemIds: ['island', 'worktop'] });
    s = studioReducer(s, { type: 'apply', materialId: 'm' });
    s = studioReducer(s, { type: 'remove', itemId: 'island' });
    expect(s.assignments).toEqual({ worktop: 'm' });
    expect(studioReducer(s, { type: 'reset' }).assignments).toEqual({});
    const other = studioReducer(s, { type: 'scene', sceneId: 'fencing' });
    expect(other).toEqual(initialStudioState('fencing'));
  });
});

describe('look encoding', () => {
  const state = { sceneId: 'kitchen' as const, assignments: { worktop: 'kit-bianco-quartz', island: 'kit-navy-lacquer' } };

  it('round-trips through the URL', () => {
    const decoded = decodeLook(encodeLook(state), () => true, () => true, () => true);
    expect(decoded).toEqual({ ...state, styles: {} });
  });

  it('drops unknown scenes, items and materials', () => {
    expect(decodeLook('scene=garage', () => false, () => true, () => true)).toBeNull();
    const decoded = decodeLook(encodeLook(state), () => true, (_, item) => item === 'island', (m) => m !== 'gone');
    expect(decoded?.assignments).toEqual({ island: 'kit-navy-lacquer' });
  });

  it('lookKey ignores assignment order', () => {
    expect(lookKey(state)).toBe(lookKey({ sceneId: 'kitchen', assignments: { island: 'kit-navy-lacquer', worktop: 'kit-bianco-quartz' } }));
  });
});

describe('design styles', () => {
  it('picks a style per group, keeps finishes, and Original clears it', () => {
    let s = studioReducer(initialStudioState('fencing', { 'left-fence': 'fen-cedar' }), { type: 'style', groupId: 'fence', optionId: 'chevron' });
    expect(s.styles).toEqual({ fence: 'chevron' });
    expect(s.assignments).toEqual({ 'left-fence': 'fen-cedar' });
    s = studioReducer(s, { type: 'style', groupId: 'fence', optionId: 'original' });
    expect(s.styles).toEqual({});
  });

  it('round-trips styles through the share link, dropping unknown ones', () => {
    const state = { sceneId: 'fencing' as const, assignments: { 'left-fence': 'fen-cedar' }, styles: { fence: 'chevron', bogus: 'x' } };
    const decoded = decodeLook(encodeLook(state), () => true, () => true, () => true, (_, g) => g === 'fence');
    expect(decoded?.styles).toEqual({ fence: 'chevron' });
    expect(lookKey(state)).not.toBe(lookKey({ ...state, styles: {} }));
  });
});

describe('wizard steps', () => {
  it('assign puts a finish on every listed item, without touching the selection', () => {
    const s = studioReducer(initialStudioState('kitchen', { floor: 'room-concrete' }), { type: 'assign', itemIds: ['island', 'base-cabinets'], materialId: 'kit-sage-lacquer' });
    expect(s.assignments).toEqual({ floor: 'room-concrete', island: 'kit-sage-lacquer', 'base-cabinets': 'kit-sage-lacquer' });
    expect(s.selected).toEqual([]);
  });

  it('round-trips the step through the share link and ignores a bad one', () => {
    const state = { sceneId: 'kitchen' as const, assignments: {}, styles: {}, step: 3 };
    expect(decodeLook(encodeLook(state), () => true, () => true, () => true)?.step).toBe(3);
    expect(decodeLook('scene=kitchen&step=-1', () => true, () => true, () => true)?.step).toBeUndefined();
    expect(decodeLook('scene=kitchen', () => true, () => true, () => true)).not.toHaveProperty('step');
  });

  it('keeps the length chosen, in the state and through the share link, dropping an unknown one', () => {
    let s = studioReducer(initialStudioState('fencing'), { type: 'length', lengthId: '100m' });
    expect(s.length).toBe('100m');
    const link = encodeLook({ ...s, step: 3 });
    expect(link).toContain('len=100m');
    const isLength = (id: string) => id === '100m' || id === '1000m';
    expect(decodeLook(link, () => true, () => true, () => true, () => true, isLength)?.length).toBe('100m');
    expect(decodeLook('scene=fencing&len=5km', () => true, () => true, () => true, () => true, isLength)).not.toHaveProperty('length');
    s = studioReducer(s, { type: 'reset' });
    expect(s.length).toBeUndefined();
  });
});
