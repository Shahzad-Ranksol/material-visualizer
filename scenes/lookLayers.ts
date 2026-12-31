import { Material, RenderableSurface } from '../types';
import { materialById } from './materials';
import { bakedItemFor, isStyled, styleVariant } from './stylesBaked';
import { groupOfItem } from './styles';
import { isPictured } from './scenePictures';
import { texturedPaint } from './paintTextures';
import { Scene } from './types';

/**
 * The render layers for a look: each assigned item's baked parts with its finish. `drawnStyles`
 * are the design styles actually drawn into the picture being rendered, never the chosen ones
 * still loading, so the masks always match the picture under them (a style's masks over the
 * unstyled photo would paint the old fence's shape in the new one's place).
 *
 * Fences, and every AI-designed item, are recoloured rather than re-textured: the boards, gaps
 * and grain in the picture are the real fence, and a stain or paint changes their colour, not
 * their shape — a plank scan laid over them never lines up with the real boards. A finish the
 * picture already shows (`asDrawn`: the fencing photo's own cedar) is no layer: nothing changes;
 * nor is one the drawn style has its own picture in (`variants`: the client's Black and White
 * fences), which `useComposedScene` draws in place of the style's patch.
 */
export const lookLayers = (
  scene: Scene,
  assignments: Record<string, string>,
  drawnStyles: Record<string, string>,
  // A painted wall's texture (the paint app), by item
  textures: Record<string, string> = {}
): Array<{ surface: RenderableSurface; material: Material }> =>
  // In the scene's order, whatever order they were chosen in: a later item shares its edge pixels with
  // the one drawn under it
  scene.items.filter((i) => assignments[i.id]).flatMap((item) => {
    const itemId = item.id;
    const materialId = assignments[itemId];
    const paint = materialById(materialId);
    const material = paint && texturedPaint(paint, textures[itemId]);
    const b = bakedItemFor(scene.id, itemId, drawnStyles);
    // …nor an item the client pictured in this finish: the picture is theirs (the privacy fence)
    if (!material || !b || material.asDrawn || isPictured(scene, itemId)) return [];
    const group = groupOfItem(scene.id, itemId);
    const option = group && drawnStyles[group.id];
    if (group && option && styleVariant(scene.id, group.id, option, materialId)) return [];
    const recolor = item.role === 'fence' || isStyled(scene.id, itemId, drawnStyles);
    const alone = b.alone && !assignments[b.alone.beside] ? b.alone.mask : null;
    return b.parts.map((p) => ({ surface: { kind: item.kind, mask: alone ?? p.mask, occluderMask: b.occluder, plane: p.plane, recolor }, material }));
  });
