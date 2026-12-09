import { Scene } from './types';

// A scene the client pictured in every combination it offers (the privacy fence: its posts and its
// boards, each in their colours). The picture for a look is the client's own, shown whole; a
// combination they have no picture of is never offered. Pure, unit-tested.

/** The finish an item has in this look: its assignment, else the one the photo shows. */
const finishOf = (scene: Scene, assignments: Record<string, string>, itemId: string) => assignments[itemId] ?? scene.pictures?.shown[itemId];

/** The look's picture (the photo for its own combination), or undefined: no picture of it. */
export const scenePicture = (scene: Scene, assignments: Record<string, string>): string | undefined => {
  const p = scene.pictures;
  return p ? p.files[p.items.map((id) => finishOf(scene, assignments, id)).join('+')] : undefined;
};

/** Whether an item is shown by the scene's pictures (never rendered over). */
export const isPictured = (scene: Scene, itemId: string) => !!scene.pictures?.items.includes(itemId);

/**
 * Whether a finish can be offered for these items: there is a picture of it with the items asked
 * before (`earlier`) as they are, whatever the ones asked after. Items not pictured: always.
 */
export const pictureOffers = (scene: Scene, itemIds: string[], materialId: string, assignments: Record<string, string>, earlier: string[]): boolean => {
  const p = scene.pictures;
  if (!p || !itemIds.some((id) => p.items.includes(id))) return true;
  return Object.keys(p.files).some((key) => {
    const combo = key.split('+');
    return p.items.every((id, i) => (itemIds.includes(id) ? combo[i] === materialId : !earlier.includes(id) || combo[i] === finishOf(scene, assignments, id)));
  });
};

/** The look with its pictured items' finishes kept only while there is a picture of it: the ones
 * not just chosen (`keep`) go back to the photo's (Black posts drop White boards). */
export const fitPictures = (scene: Scene, assignments: Record<string, string>, keep: string[]): Record<string, string> => {
  const p = scene.pictures;
  if (!p || scenePicture(scene, assignments)) return assignments;
  return Object.fromEntries(Object.entries(assignments).filter(([id]) => !p.items.includes(id) || keep.includes(id)));
};
