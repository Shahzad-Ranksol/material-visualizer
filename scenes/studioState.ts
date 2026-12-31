import { SceneCategory } from './types';

// The studio's whole state: which scene, which items are selected, and the finish chosen for
// each item. Pure, unit-tested; the studio renders every assigned item as one layer.

export interface StudioState {
  sceneId: SceneCategory;
  selected: string[];
  assignments: Record<string, string>;
  // Design style per style group (absent = the original design)
  styles: Record<string, string>;
  // How much to order, a length option's id (fencing; absent = not chosen yet)
  length?: string;
  // A painted wall's texture by item (the paint app); absent = smooth
  textures?: Record<string, string>;
}

export type StudioAction =
  | { type: 'scene'; sceneId: SceneCategory }
  // Plain click: select just this item; additive (Shift / multi-select): toggle it in the set
  | { type: 'select'; itemId: string; additive: boolean }
  | { type: 'selectAll'; itemIds: string[] }
  | { type: 'clearSelection' }
  | { type: 'apply'; materialId: string }
  // A wizard step's finish, straight onto its items (no selection round-trip)
  | { type: 'assign'; itemIds: string[]; materialId: string }
  | { type: 'remove'; itemId: string }
  // A design style for a group; its items keep their finishes
  | { type: 'style'; groupId: string; optionId: string }
  // A texture on painted walls; null = smooth
  | { type: 'texture'; itemIds: string[]; textureId: string | null }
  | { type: 'length'; lengthId: string }
  | { type: 'reset' };

export const initialStudioState = (sceneId: SceneCategory, assignments: Record<string, string> = {}, styles: Record<string, string> = {}, length?: string, textures: Record<string, string> = {}): StudioState => ({
  sceneId,
  selected: [],
  assignments,
  styles,
  ...(length ? { length } : {}),
  ...(Object.keys(textures).length ? { textures } : {}),
});

/** The state with these textures, the key left out when none. */
const withTextures = ({ textures: _, ...state }: StudioState, textures: Record<string, string>): StudioState => (Object.keys(textures).length ? { ...state, textures } : state);

export const studioReducer = (state: StudioState, action: StudioAction): StudioState => {
  switch (action.type) {
    case 'scene':
      return action.sceneId === state.sceneId ? state : initialStudioState(action.sceneId);
    case 'select': {
      if (!action.additive) return { ...state, selected: state.selected.length === 1 && state.selected[0] === action.itemId ? [] : [action.itemId] };
      const has = state.selected.includes(action.itemId);
      return { ...state, selected: has ? state.selected.filter((id) => id !== action.itemId) : [...state.selected, action.itemId] };
    }
    case 'selectAll':
      return { ...state, selected: action.itemIds };
    case 'clearSelection':
      return { ...state, selected: [] };
    case 'apply': {
      if (!state.selected.length) return state;
      const assignments = { ...state.assignments };
      for (const id of state.selected) assignments[id] = action.materialId;
      return { ...state, assignments };
    }
    case 'assign': {
      const assignments = { ...state.assignments };
      for (const id of action.itemIds) assignments[id] = action.materialId;
      return { ...state, assignments };
    }
    case 'remove': {
      const { [action.itemId]: _, ...assignments } = state.assignments;
      // Bare again: its texture goes with the paint
      const { [action.itemId]: _t, ...textures } = state.textures ?? {};
      return withTextures({ ...state, assignments }, textures);
    }
    case 'texture': {
      const textures = { ...state.textures };
      for (const id of action.itemIds) {
        if (action.textureId && state.assignments[id]) textures[id] = action.textureId;
        else delete textures[id];
      }
      return withTextures(state, textures);
    }
    case 'style': {
      const { [action.groupId]: _, ...rest } = state.styles;
      return { ...state, styles: action.optionId === 'original' ? rest : { ...rest, [action.groupId]: action.optionId } };
    }
    case 'length':
      return { ...state, length: action.lengthId };
    case 'reset':
      return initialStudioState(state.sceneId);
  }
};

const pairs = (r: Record<string, string>) =>
  Object.keys(r)
    .sort()
    .map((k) => `${k}:${r[k]}`)
    .join(',');

/** A stable key for one look (scene + styles + every item's finish), for the render cache. */
export const lookKey = (state: Pick<StudioState, 'sceneId' | 'assignments'> & { styles?: Record<string, string>; textures?: Record<string, string> }): string =>
  `${state.sceneId}|${pairs(state.styles ?? {})}|${pairs(state.assignments)}${state.textures ? `|${pairs(state.textures)}` : ''}`;

/** The look as URL query params (?scene=kitchen&look=island:kit-navy-lacquer,worktop:kit-bianco-quartz&step=2). */
export const encodeLook = (state: Pick<StudioState, 'sceneId' | 'assignments'> & { styles?: Record<string, string>; length?: string; textures?: Record<string, string>; step?: number }): string => {
  const params = new URLSearchParams({ scene: state.sceneId });
  const styles = Object.entries(state.styles ?? {})
    .map(([group, option]) => `${group}:${option}`)
    .join(',');
  if (styles) params.set('styles', styles);
  const look = Object.entries(state.assignments)
    .map(([item, material]) => `${item}:${material}`)
    .join(',');
  if (look) params.set('look', look);
  if (state.textures && Object.keys(state.textures).length) params.set('tex', pairs(state.textures));
  if (state.length) params.set('len', state.length);
  if (state.step !== undefined) params.set('step', String(state.step));
  return params.toString();
};

/** Reads a shared look back, keeping only scenes, items and materials that still exist. */
export const decodeLook = (
  search: string,
  isScene: (id: string) => boolean,
  isItem: (sceneId: string, itemId: string) => boolean,
  isMaterial: (id: string) => boolean,
  isStyle: (sceneId: string, groupId: string, optionId: string) => boolean = () => false,
  isLength: (id: string) => boolean = () => false,
  isTexture: (sceneId: string, itemId: string, textureId: string) => boolean = () => false
): { sceneId: SceneCategory; assignments: Record<string, string>; styles: Record<string, string>; length?: string; textures?: Record<string, string>; step?: number } | null => {
  const params = new URLSearchParams(search);
  const sceneId = params.get('scene');
  if (!sceneId || !isScene(sceneId)) return null;
  const assignments: Record<string, string> = {};
  for (const pair of (params.get('look') ?? '').split(',')) {
    const [item, material] = pair.split(':');
    if (item && material && isItem(sceneId, item) && isMaterial(material)) assignments[item] = material;
  }
  const styles: Record<string, string> = {};
  for (const pair of (params.get('styles') ?? '').split(',')) {
    const [group, option] = pair.split(':');
    if (group && option && isStyle(sceneId, group, option)) styles[group] = option;
  }
  // A texture only on a wall the link paints
  const textures: Record<string, string> = {};
  for (const pair of (params.get('tex') ?? '').split(',')) {
    const [item, texture] = pair.split(':');
    if (item && texture && assignments[item] && isTexture(sceneId, item, texture)) textures[item] = texture;
  }
  // The wizard step the link was on (a whole number from 0; anything else is ignored)
  const rawStep = params.get('step');
  const step = rawStep !== null && /^\d+$/.test(rawStep) ? Number(rawStep) : undefined;
  const length = params.get('len');
  return { sceneId: sceneId as SceneCategory, assignments, styles, ...(length && isLength(length) ? { length } : {}), ...(Object.keys(textures).length ? { textures } : {}), ...(step !== undefined ? { step } : {}) };
};
