import { Material, RenderSettings, RenderableSurface, MaskSource, RepeatMode } from '../../types';
import { autoFitPlane, planeKindFor, Mat3 } from '../planeGeometry';
import { hexToLinear } from './colorSpace';
import { recoverLighting } from './lightingRecovery';
import { Intrinsics, loadIntrinsics } from './intrinsics';
import { matteOccluder } from './occluderMatte';
import { canvas2d, loadImage, prepareAlbedo } from './materialPreprocess';
import { meanLinear, recolorReference, RecolorReference, recolorSurface } from './recolor';

// Share of a recoloured fence's own brightness variation (its grain) a wood stain keeps
const WOOD_STAIN_DETAIL = 0.6;
import { buildSurfaceMapping, defaultIntrinsics, SurfaceMapping } from './surfaceMapping';
import { createTexture, deleteTexture, drawPass, getMaterialGL, UniformValue } from './webglContext';
import { MIN_RENDER_PIXELS } from '../areaMaskOps';
import { harmonizeStudioLighting } from './studioLighting';

/**
 * Thrown instead of rendering when a surface can't be rendered faithfully (no accepted mask,
 * no usable geometry). The UI turns it into a review step — there is no fallback render.
 */
export class NeedsSurfaceReviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NeedsSurfaceReviewError';
  }
}

export interface RenderLayerInput {
  surface: RenderableSurface;
  material: Material;
}

const REPEAT_INDEX: Record<RepeatMode, number> = { seamless: 0, sheet: 1, tile: 2, plank: 3, bookmatch: 4, none: 5 };
// Real sheets/tiles/planks never match perfectly: each gets a slight tone shift (±)
const MODULE_TONE_VARIATION = 0.035;
const DEFAULT_JOINT_COLOR = '#2a2a2a';
// Rendered images are object URLs; keep only the most recent few alive
const MAX_LIVE_RESULTS = 8;
const liveResults: string[] = [];
const keepResult = (url: string) => {
  liveResults.push(url);
  while (liveResults.length > MAX_LIVE_RESULTS) URL.revokeObjectURL(liveResults.shift()!);
  return url;
};
// Strength of the amber wash over the selected area (at full coverage)
const SELECTED_AREA_TINT = 0.55;

/**
 * Whether a mask made for one image fits a photo of this size: the same size, or the same
 * shape at another resolution (a re-hosted copy), within a pixel after scaling. Anything else
 * (a rotated decode, a replaced photo) would be silently stretched onto the wrong pixels.
 */
export const maskFitsPhoto = (mw: number, mh: number, w: number, h: number) =>
  (mw === w && mh === h) || Math.abs((mh * w) / mw - h) <= 1;

const loadMask = async (source: MaskSource, w: number, h: number) => {
  const drawable = typeof source === 'string' ? await loadImage(source) : source;
  const mw = 'naturalWidth' in drawable ? drawable.naturalWidth : drawable.width;
  const mh = 'naturalHeight' in drawable ? drawable.naturalHeight : drawable.height;
  if (!maskFitsPhoto(mw, mh, w, h)) {
    throw new NeedsSurfaceReviewError(`This surface's area (${mw}×${mh}) doesn't match the photo (${w}×${h}) — detect it again.`);
  }
  // Over black, so both white-on-black PNGs and in-editor alpha masks read correctly
  const [canvas, ctx] = canvas2d(w, h);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(drawable, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const values = new Float32Array(w * h);
  let covered = 0;
  for (let i = 0; i < values.length; i++) {
    values[i] = data[i * 4] / 255;
    if (values[i] > 0.5) covered++;
  }
  return { canvas, values, covered };
};

// Layers recoloured together: one item's parts share its finish and its occluder
const recolorGroupKey = (layer: RenderLayerInput) => `${layer.material.id}|${String(layer.surface.occluderMask ?? '')}`;

/** Where a layer paints, 0–1: its mask with the occluders in front of it restored (mask × (1 − occluder)). */
export const layerAlpha = (mask: number, occluder: number) => mask * (1 - occluder);

/**
 * The exact area the renderer paints for these surfaces (before the per-pixel plane test): the
 * union of every layer's mask × (1 − occluder), loaded and sized just as `renderMaterial` does.
 * For "Show selected area" and the developer view — never a second, approximate mask.
 */
export const selectedAreaAlpha = async (
  roomImageUrl: string,
  surfaces: RenderableSurface[]
): Promise<{ width: number; height: number; alpha: Float32Array }> => {
  const room = await loadImage(roomImageUrl);
  const w = room.naturalWidth;
  const h = room.naturalHeight;
  const alpha = new Float32Array(w * h);
  for (const surface of surfaces) {
    const mask = await loadMask(surface.mask, w, h);
    const occluder = surface.occluderMask ? (await loadMask(surface.occluderMask, w, h)).values : null;
    for (let i = 0; i < alpha.length; i++) {
      const v = layerAlpha(mask.values[i], occluder ? occluder[i] : 0);
      if (v > alpha[i]) alpha[i] = v;
    }
  }
  return { width: w, height: h, alpha };
};

/**
 * The photo with exactly the area `renderMaterial` would paint tinted amber (its soft edges at
 * their real strength), as a PNG object URL: "Show selected area" before any material goes on.
 */
export const selectedAreaImage = async (roomImageUrl: string, surfaces: RenderableSurface[]): Promise<string> => {
  const room = await loadImage(roomImageUrl);
  const { width: w, height: h, alpha } = await selectedAreaAlpha(roomImageUrl, surfaces);
  const [canvas, ctx] = canvas2d(w, h);
  ctx.drawImage(room, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i] * SELECTED_AREA_TINT;
    if (a <= 0) continue;
    d[i * 4] = d[i * 4] * (1 - a) + 251 * a;
    d[i * 4 + 1] = d[i * 4 + 1] * (1 - a) + 191 * a;
    d[i * 4 + 2] = d[i * 4 + 2] * (1 - a) + 36 * a;
  }
  ctx.putImageData(img, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not draw the selected area.');
  return keepResult(URL.createObjectURL(blob));
};

const toColumnMajor = (m: Mat3) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

const geometryUniforms = (mapping: SurfaceMapping, w: number, h: number): Record<string, UniformValue> => {
  if (mapping.kind === 'plane') {
    const k = mapping.intrinsics;
    return {
      uGeometry: { type: 'int', value: 1 },
      uPlaneN: { type: 'vec3', value: mapping.normal },
      uPlaneO: { type: 'vec3', value: mapping.origin },
      uAxisU: { type: 'vec3', value: mapping.axisU },
      uAxisV: { type: 'vec3', value: mapping.axisV },
      uIntrinsics: { type: 'vec4', value: [k.fx, k.fy, k.cx, k.cy] },
      uScale: { type: 'float', value: mapping.scale },
      uImageToPlane: { type: 'mat3', value: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
    };
  }
  const k = defaultIntrinsics(w, h);
  return {
    uGeometry: { type: 'int', value: 0 },
    uImageToPlane: { type: 'mat3', value: toColumnMajor(mapping.imageToPlane) },
    uIntrinsics: { type: 'vec4', value: [k.fx, k.fy, k.cx, k.cy] },
    uScale: { type: 'float', value: mapping.scale },
    uPlaneN: { type: 'vec3', value: [0, 0, -1] },
    uPlaneO: { type: 'vec3', value: [0, 0, 1] },
    uAxisU: { type: 'vec3', value: [1, 0, 0] },
    uAxisV: { type: 'vec3', value: [0, 1, 0] },
  };
};

const materialTextures = new WeakMap<HTMLCanvasElement, { gl: WebGL2RenderingContext; tex: WebGLTexture }>();

// Uploads a material map once per GL context (albedo in sRGB, data maps linear)
const materialTexture = (m: ReturnType<typeof getMaterialGL>, canvas: HTMLCanvasElement, srgb: boolean) => {
  let cached = materialTextures.get(canvas);
  if (!cached || cached.gl !== m.gl) {
    cached = { gl: m.gl, tex: createTexture(m, canvas, { srgb, repeat: true }) };
    materialTextures.set(canvas, cached);
  }
  return cached.tex;
};

// Bound in place of a missing optional map (samplers must always point at a texture)
let placeholder: { gl: WebGL2RenderingContext; tex: WebGLTexture } | null = null;
const placeholderTexture = (m: ReturnType<typeof getMaterialGL>) => {
  if (!placeholder || placeholder.gl !== m.gl) {
    placeholder = { gl: m.gl, tex: createTexture(m, { data: new Uint8Array([128, 128, 255, 255]), width: 1, height: 1 }, { srgb: false, repeat: false }) };
  }
  return placeholder.tex;
};

/**
 * The one render path for every screen (studio, showcase editor, storefront, layered hotspots).
 * Re-surfaces each layer's masked area with its material at true physical scale and in
 * perspective, lit by the light recovered from the photo. Pixels outside every mask — and
 * occluders in front of the surface — stay byte-identical to the original.
 * Resolves to an object URL of a lossless PNG.
 */
export const renderMaterial = async (
  roomImageUrl: string,
  layers: RenderLayerInput[],
  settings: RenderSettings = {}
): Promise<string> => {
  if (layers.length === 0) throw new NeedsSurfaceReviewError('Choose a surface to re-surface first.');
  const room = await loadImage(roomImageUrl);
  const w = room.naturalWidth;
  const h = room.naturalHeight;
  const [roomCanvas, roomCtx] = canvas2d(w, h);
  roomCtx.drawImage(room, 0, 0);
  const original = roomCtx.getImageData(0, 0, w, h);
  const out = new Uint8ClampedArray(original.data);
  const debug = settings.debug ?? 'none';

  // Union of every layer's area, for the optional Studio Lighting pass
  const unionMask = new Float32Array(w * h);

  const m = getMaterialGL();
  const roomTex = createTexture(m, roomCanvas, { srgb: true, repeat: false });
  const references = new Map<string, RecolorReference | null>();
  // The photo's baked light: shading replaces the recovered lighting, its reflections are added back
  const baked: Intrinsics | null = settings.bakedLight ? await loadIntrinsics(settings.bakedLight, w, h) : null;
  const shadingTex = baked ? createTexture(m, baked.shadingImage, { srgb: true, repeat: false }) : null;
  const reflectionTex = baked ? createTexture(m, baked.reflectionImage, { srgb: true, repeat: false }) : null;
  try {
    for (const layer of layers) {
      const mask = await loadMask(layer.surface.mask, w, h);
      if (mask.covered < MIN_RENDER_PIXELS) throw new NeedsSurfaceReviewError('This surface has no area selected yet — review it before rendering.');
      // Objects in front, their edges matted against the surface (no ring of the old material)
      const matte = layer.surface.occluderMask ? matteOccluder(original.data, mask.values, (await loadMask(layer.surface.occluderMask, w, h)).values, w, h) : null;
      const occluder = matte?.occluder ?? null;
      for (let i = 0; i < unionMask.length; i++) {
        const v = layerAlpha(mask.values[i], occluder ? occluder[i] : 0);
        if (v > unionMask[i]) unionMask[i] = v;
      }

      if (debug === 'mask') {
        // Amber = surface, cyan = occluders restored on top
        for (let i = 0; i < mask.values.length; i++) {
          const a = mask.values[i] * 0.5;
          const o = occluder ? occluder[i] * 0.6 : 0;
          const p = i * 4;
          out[p] = out[p] * (1 - a - o) + 251 * a + 34 * o;
          out[p + 1] = out[p + 1] * (1 - a - o) + 191 * a + 211 * o;
          out[p + 2] = out[p + 2] * (1 - a - o) + 36 * a + 238 * o;
        }
        continue;
      }

      if (layer.surface.recolor) {
        const albedo = await prepareAlbedo(layer.material);
        const px = albedo.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, albedo.canvas.width, albedo.canvas.height).data;
        // One reference for all of the item's parts (same finish, same occluder), so a run in
        // the sun stays brighter than one in the shade rather than each averaging to the swatch
        const group = recolorGroupKey(layer);
        if (!references.has(group)) {
          const masks = await Promise.all(layers.filter((l) => l.surface.recolor && recolorGroupKey(l) === group).map(async (l) => (await loadMask(l.surface.mask, w, h)).values));
          references.set(group, recolorReference(original.data, masks, occluder, baked));
        }
        // A paint is one even colour over the boards; a wood stain is see-through, the timber's
        // grain showing in it (more of it than a recolour keeps by default)
        const paint = layer.material.category === 'paint';
        // (a fence's: a kitchen door style keeps the default, its pale patch's grain mustn't print)
        const stain = layer.material.category === 'wood' && ((layer.material as { roles?: string[] }).roles ?? []).includes('fence');
        recolorSurface(original.data, out, mask.values, occluder, meanLinear(px), references.get(group), baked, stain ? WOOD_STAIN_DETAIL : undefined, paint ? 0 : undefined);
        continue;
      }

      let mapping = buildSurfaceMapping(layer.surface.plane, w, h, layer.surface.calibration);
      if (!mapping) {
        // No saved geometry: fit one from the mask (walls head-on, floors via the level-camera model)
        const fitted = autoFitPlane(mask.canvas, planeKindFor(layer.surface.kind ?? null));
        mapping = fitted ? buildSurfaceMapping({ homographyFallback: fitted }, w, h, layer.surface.calibration) : null;
      }
      if (!mapping) throw new NeedsSurfaceReviewError('The perspective of this surface could not be worked out — set its corners in the editor.');

      const lighting = recoverLighting(original.data, mask.values, occluder, w, h);
      const albedo = await prepareAlbedo(layer.material);
      const albedoTex = materialTexture(m, albedo.canvas, true);
      const normalTex = albedo.normal ? materialTexture(m, albedo.normal, false) : placeholderTexture(m);
      const roughnessTex = albedo.roughness ? materialTexture(m, albedo.roughness, false) : placeholderTexture(m);
      const lightTex = createTexture(m, { data: lighting.texture, width: w, height: h }, { srgb: false, repeat: false });
      const material = layer.material;
      const pixels = drawPass(
        m,
        w,
        h,
        {
          uAlbedo: albedoTex,
          uLight: lightTex,
          uRoom: roomTex,
          uNormalMap: normalTex,
          uRoughnessMap: roughnessTex,
          uShading: shadingTex ?? placeholderTexture(m),
          uReflection: reflectionTex ?? placeholderTexture(m),
        },
        {
          uImageSize: { type: 'vec2', value: [w, h] },
          ...geometryUniforms(mapping, w, h),
          uTileMm: { type: 'vec2', value: [albedo.tileWidthMm, albedo.tileHeightMm] },
          uRepeat: { type: 'int', value: REPEAT_INDEX[material.repeatMode] ?? 0 },
          uJointMm: { type: 'float', value: material.jointWidthMm ?? 0 },
          uJointColor: { type: 'vec3', value: hexToLinear(material.jointColor ?? DEFAULT_JOINT_COLOR) },
          uToneVariation: { type: 'float', value: MODULE_TONE_VARIATION },
          uRoughness: { type: 'float', value: material.roughness },
          uMetallic: { type: 'float', value: material.metallic },
          uNormalStrength: { type: 'float', value: material.normalStrength },
          uLightDir: { type: 'vec3', value: lighting.lightDir },
          uDebug: { type: 'int', value: debug === 'uv' ? 1 : debug === 'lighting' ? 2 : 0 },
          uHasNormalMap: { type: 'int', value: albedo.normal ? 1 : 0 },
          uHasRoughnessMap: { type: 'int', value: albedo.roughness ? 1 : 0 },
          uOrientation: { type: 'float', value: (material.orientationDeg * Math.PI) / 180 },
          uBakedLight: { type: 'int', value: baked ? 1 : 0 },
          uShadingScale: { type: 'float', value: baked?.shadingScale ?? 1 },
        }
      );
      deleteTexture(m, lightTex);

      // Composite: surface alpha from the mask, occluders restored exactly on top. At a matted
      // occluder edge only the old surface's share of the pixel is swapped for the new finish
      const bg = matte?.background;
      for (let i = 0; i < mask.values.length; i++) {
        const a = layerAlpha(mask.values[i], occluder ? occluder[i] : 0) * (pixels[i * 4 + 3] / 255);
        if (a <= 0) continue;
        const p = i * 4;
        if (bg && !Number.isNaN(bg[i * 3])) {
          for (let c = 0; c < 3; c++) out[p + c] = original.data[p + c] + a * (pixels[p + c] - bg[i * 3 + c]);
          continue;
        }
        out[p] = out[p] * (1 - a) + pixels[p] * a;
        out[p + 1] = out[p + 1] * (1 - a) + pixels[p + 1] * a;
        out[p + 2] = out[p + 2] * (1 - a) + pixels[p + 2] * a;
      }
    }
  } finally {
    deleteTexture(m, roomTex);
    if (shadingTex) deleteTexture(m, shadingTex);
    if (reflectionTex) deleteTexture(m, reflectionTex);
  }

  let result = new ImageData(out, w, h);
  if (settings.mode === 'studio' && debug === 'none') {
    const first = layers[0].material;
    result = (await harmonizeStudioLighting(original, result, unionMask, first.albedoUrl || first.thumbnail)) ?? result;
  }
  roomCtx.putImageData(result, 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) =>
    roomCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the render'))), 'image/png')
  );
  return keepResult(URL.createObjectURL(blob));
};
