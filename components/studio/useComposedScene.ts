import { useEffect, useRef, useState } from 'react';
import { drawnFinish, styleDrawing, styleVariant } from '../../scenes/stylesBaked';
import { ORIGINAL, STYLE_GROUPS } from '../../scenes/styles';
import { scenePicture } from '../../scenes/scenePictures';
import { sceneBakedLight, styleBakedLight } from '../../scenes/bakedLight';
import type { IntrinsicSources } from '../../services/renderer/intrinsics';
import { Scene } from '../../scenes/types';

const loadImage = async (src: string) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
};

/**
 * The scene's photo with every chosen design style drawn in: each style's patch over the photo at
 * its rect (its alpha already feathers inside the region, so nothing outside changes). Compositions
 * are cached per style combination. A style drawn in the assigned finish (`variants`: the client's
 * picture of the design in Black or White) is drawn from that picture instead of its patch; so is
 * the photo's own design in a finish it has a picture of (the picket in Black or White, drawn as
 * `ORIGINAL` in `drawn`, which keeps the scene's own masks). A scene the client pictured in every
 * combination (the privacy fence) starts from their picture of the look's (`scenePicture`).
 *
 * Returns the picture and the styles actually drawn in it (`drawn`): until the chosen combination
 * is composed, the picture already on screen in this scene (so changing a design goes straight from
 * the old one to the new, never back through the photo's own design in between); on a scene switch,
 * or if the combination can't be composed (`error`), the scene's own photo with no styles — never
 * the previous scene's picture. Masks must follow `drawn`, not the
 * chosen styles, so they always match the picture.
 *
 * `bakedLight` is that picture's baked light (scripts/intrinsic/bake.py): the scene's, with each
 * drawn style's own drawn over it the same way. Absent when the scene or a drawn style has none —
 * the renderer then recovers the light from the photo as before.
 */
type Composed = { url: string; bakedLight?: IntrinsicSources };
type Picture = { url: string; drawn: Record<string, string>; error: string | null; bakedLight?: IntrinsicSources };

const toUrl = async (canvas: HTMLCanvasElement) =>
  URL.createObjectURL(await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/png')));

// A base image with each style's rect image drawn over it
const compose = async (base: string, overlays: Array<{ src: string; rect: { x: number; y: number; w: number; h: number } }>) => {
  const img = await loadImage(base);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  for (const o of overlays) ctx.drawImage(await loadImage(o.src), o.rect.x, o.rect.y, o.rect.w, o.rect.h);
  return toUrl(canvas);
};

export const useComposedScene = (
  scene: Scene,
  styles: Record<string, string>,
  assignments: Record<string, string> = {}
): Picture => {
  const cache = useRef(new Map<string, Composed>());
  const chosen = STYLE_GROUPS.filter((g) => g.sceneId === scene.id)
    .map(({ id: groupId }) => {
      const optionId = styles[groupId] ?? ORIGINAL;
      const finish = drawnFinish(scene.id, groupId, optionId, assignments);
      // The photo's own design is drawn only in a finish it has a picture of
      return { groupId, optionId, finish, bake: optionId === ORIGINAL && !finish ? undefined : styleDrawing(scene.id, groupId, optionId) };
    })
    .filter((s) => s.bake)
    .sort((a, b) => a.groupId.localeCompare(b.groupId));
  // A pictured scene (the privacy fence): the client's own picture of this combination is the base
  const base = scenePicture(scene, assignments) ?? scene.photo;
  const key = `${scene.id}|${base}|${chosen.map((c) => `${c.groupId}:${c.optionId}${c.finish ? `@${c.finish}` : ''}`).join(',')}`;
  const [composed, setComposed] = useState<{ key: string; value: Composed } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // The last picture returned, and its scene: shown while the next combination is composed
  const last = useRef<{ sceneId: string; result: Picture } | null>(null);

  useEffect(() => {
    if (!chosen.length || cache.current.has(key)) return;
    let cancelled = false;
    (async () => {
      const url = await compose(base, chosen.map((c) => ({ src: (c.finish && styleVariant(scene.id, c.groupId, c.optionId, c.finish)) || c.bake!.patch, rect: c.bake!.rect })));
      const sceneLight = sceneBakedLight(scene.id);
      const lights = chosen.map((c) => ({ light: styleBakedLight(scene.id, c.groupId, c.optionId), rect: c.bake!.rect }));
      let bakedLight: IntrinsicSources | undefined;
      if (sceneLight && lights.every((l) => l.light)) {
        const [shading, reflection] = await Promise.all([
          compose(sceneLight.shading, lights.map((l) => ({ src: l.light!.shading, rect: l.rect }))),
          compose(sceneLight.reflection, lights.map((l) => ({ src: l.light!.reflection, rect: l.rect }))),
        ]);
        bakedLight = { shading, reflection, shadingScale: sceneLight.shadingScale };
      }
      const value = { url, bakedLight };
      cache.current.set(key, value);
      if (!cancelled) setComposed({ key, value });
    })().catch(() => !cancelled && setFailed(key));
    return () => {
      cancelled = true;
    };
    // `key` captures the scene and the chosen styles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const none: Picture = { url: base, drawn: {}, error: null, bakedLight: sceneBakedLight(scene.id) };
  const shown = (result: Picture) => {
    last.current = { sceneId: scene.id, result };
    return result;
  };
  if (!chosen.length) return shown(none);
  const value = cache.current.get(key) ?? (composed?.key === key ? composed.value : null);
  if (value) return shown({ ...value, drawn: Object.fromEntries(chosen.map((c) => [c.groupId, c.optionId])), error: null });
  if (failed === key) return shown({ ...none, error: 'This design style could not be loaded — showing the original.' });
  // Still composing: what is on screen stays, with the styles drawn in it (its masks match it)
  if (last.current?.sceneId === scene.id) return last.current.result;
  return shown(none);
};
