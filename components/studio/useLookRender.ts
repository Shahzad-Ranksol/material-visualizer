import { useEffect, useRef, useState } from 'react';
import { renderMaterial } from '../../services/renderer/materialRenderer';
import { lookLayers } from '../../scenes/lookLayers';
import { lookKey } from '../../scenes/studioState';
import { Scene } from '../../scenes/types';
import type { IntrinsicSources } from '../../services/renderer/intrinsics';

// Looks already rendered this session; switching back to one is instant
const CACHE_LIMIT = 24;

/**
 * Renders the scene — `photoUrl`, the photo with the design styles `drawnStyles` drawn in — with
 * every assigned item's finish as layers in one renderMaterial() call. The baked masks and planes
 * (the drawn style's own, where it has them) are all it needs; no model runs. Null url = the photo
 * unfinished.
 */
export const useLookRender = (
  scene: Scene,
  assignments: Record<string, string>,
  drawnStyles: Record<string, string>,
  photoUrl: string,
  // The picture's baked light (from useComposedScene), when it has one
  bakedLight?: IntrinsicSources,
  // Painted walls' textures, by item (the paint app)
  textures?: Record<string, string>
) => {
  const styles = drawnStyles;
  const cache = useRef(new Map<string, string>());
  // Tagged with its scene: for the render right after a scene switch the state still holds the old
  // scene's look, which must never reach the screen
  const [look, setLook] = useState<{ sceneId: string; url: string | null }>({ sceneId: scene.id, url: null });
  const setUrl = (url: string | null) => setLook({ sceneId: scene.id, url });
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = `${lookKey({ sceneId: scene.id, assignments, styles, textures })}|${photoUrl}|${bakedLight?.shading ?? ''}`;

  useEffect(() => {
    setError(null);
    const layers = lookLayers(scene, assignments, styles, textures);
    if (!layers.length) {
      // Nothing finished: the photo, with any design styles drawn in. A finish the picture already
      // shows (cedar on the fencing photo) is still a new look, so it arrives as one (the fencing
      // app's wipe), not as a jump back to the bare photo
      setUrl(photoUrl === scene.photo && !Object.keys(assignments).length ? null : photoUrl);
      setRendering(false);
      return;
    }
    const hit = cache.current.get(key);
    if (hit) {
      // Most recently used goes last, so eviction never drops the look on screen
      cache.current.delete(key);
      cache.current.set(key, hit);
      setUrl(hit);
      setRendering(false);
      return;
    }
    let cancelled = false;
    setRendering(true);
    renderMaterial(photoUrl, layers, { bakedLight })
      .then((out) => {
        cache.current.set(key, out);
        if (cache.current.size > CACHE_LIMIT) {
          const [oldest, oldUrl] = cache.current.entries().next().value!;
          cache.current.delete(oldest);
          if (oldUrl !== out) URL.revokeObjectURL(oldUrl);
        }
        if (!cancelled) setUrl(out);
      })
      .catch((err: unknown) => !cancelled && setError(err instanceof Error ? err.message : 'This finish could not be shown.'))
      .finally(() => !cancelled && setRendering(false));
    return () => {
      cancelled = true;
    };
    // `key` captures the scene and every assignment
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { url: look.sceneId === scene.id ? look.url : null, rendering, error };
};
