import json from './styles.baked.json';
import { BakedItem, StyleBake, StyleBakes } from './types';
import { BAKED } from './baked';
import { withAssetUrls } from './assetUrl';
import { groupOfItem, ORIGINAL, STYLE_GROUPS, STYLE_OPTIONS, styleKey } from './styles';

// Written by /dev/styles (scripts/sceneBakeDevServer.ts); JSON can't carry the Vec3 tuples' type
export const STYLE_BAKED = withAssetUrls(json as unknown as StyleBakes);

/** A style's shipped bake; none for the original design or a style made on an older photo (`stale`). */
export const styleBake = (sceneId: string, groupId: string, optionId: string): StyleBake | undefined =>
  optionId === ORIGINAL || STYLE_OPTIONS.some((o) => o.groupId === groupId && o.id === optionId && o.stale)
    ? undefined
    : STYLE_BAKED[sceneId as keyof StyleBakes]?.[styleKey(groupId, optionId)];

/**
 * What a design is drawn from: a style's bake, or for the photo's own design (`ORIGINAL`) its
 * entry holding only the client's pictures of it in other colours (`fence--original`: the picket
 * in Black and White). That entry is never a style: its masks and patch are never used for the
 * picture, which is the photo itself in every finish it has no picture for.
 */
export const styleDrawing = (sceneId: string, groupId: string, optionId: string): StyleBake | undefined =>
  optionId === ORIGINAL ? STYLE_BAKED[sceneId as keyof StyleBakes]?.[styleKey(groupId, ORIGINAL)] : styleBake(sceneId, groupId, optionId);

/** The design's own picture in a finish (`variants`), if it was drawn in that one. */
export const styleVariant = (sceneId: string, groupId: string, optionId: string, materialId: string): string | undefined =>
  styleDrawing(sceneId, groupId, optionId)?.variants?.[materialId];

/**
 * The finish a style is drawn in under these assignments: one every item of its group has and the
 * style has a picture for, else none (the style's own patch, recoloured as usual).
 */
export const drawnFinish = (sceneId: string, groupId: string, optionId: string, assignments: Record<string, string>): string | undefined => {
  const group = STYLE_GROUPS.find((g) => g.sceneId === sceneId && g.id === groupId);
  const materials = new Set(group?.itemIds.map((id) => assignments[id]));
  const [materialId] = [...materials];
  return materials.size === 1 && materialId && styleVariant(sceneId, groupId, optionId, materialId) ? materialId : undefined;
};

/** An item's masks and planes under the chosen styles: the style's own bake, else the scene's. */
export const bakedItemFor = (sceneId: string, itemId: string, styles: Record<string, string>): BakedItem | undefined => {
  const group = groupOfItem(sceneId, itemId);
  const option = group && styles[group.id];
  const fromStyle = group && option ? styleBake(sceneId, group.id, option)?.items[itemId] : undefined;
  return fromStyle ?? BAKED[sceneId as keyof typeof BAKED]?.items[itemId];
};

/** Whether an item is shown in an AI-designed style (its finishes then recolour, keeping the design). */
export const isStyled = (sceneId: string, itemId: string, styles: Record<string, string>): boolean => {
  const group = groupOfItem(sceneId, itemId);
  const option = group && styles[group.id];
  return !!(group && option && styleBake(sceneId, group.id, option)?.items[itemId]);
};
