import type { Material } from '../types';

// The paint app's textured finishes: a wall's own shade, laid on in a pattern. Each is one tileable
// grey map (npm run paint:textures) over the shade, so all of them come in every colour. The names
// are Hollin's own; like the shades, never a paint maker's.

export interface PaintTexture {
  id: string;
  name: string;
  look: string;
  map: string;
}

const texture = (id: string, name: string, look: string): PaintTexture => ({ id, name: `Hollin ${name}`, look, map: `/materials/paint_${id}.jpg` });

export const PAINT_TEXTURES: PaintTexture[] = [
  texture('marbella', 'Marbella', 'Soft marble veining'),
  texture('nimbus', 'Nimbus', 'Cloudy and mottled'),
  texture('linea', 'Linea', 'Fine combed lines'),
  texture('lustre', 'Lustre', 'Brushed metallic shimmer'),
  texture('velour', 'Velour', 'Calm, like suede'),
];

// What one copy of a map covers on the wall
const TEXTURE_WIDTH_MM = 3000;

export const textureById = (id: string | undefined) => PAINT_TEXTURES.find((t) => t.id === id);

/** A paint laid on in a texture (none: the paint as it is). */
export const texturedPaint = <M extends Material>(paint: M, textureId: string | undefined): M => {
  const t = textureById(textureId);
  return t && paint.category === 'paint' ? { ...paint, id: `${paint.id}+${t.id}`, toneUrl: t.map, realWidthMm: TEXTURE_WIDTH_MM, realHeightMm: TEXTURE_WIDTH_MM } : paint;
};

/** The textures that hold for a look: on painted items only. */
export const liveTextures = (textures: Record<string, string>, assignments: Record<string, string>) =>
  Object.fromEntries(Object.entries(textures).filter(([item]) => assignments[item]));

/** A shade in a texture as CSS: hard light is the renderer's own mix (dark multiplies, light lifts to white). */
export const textureSwatch = (shade: string | undefined, t: PaintTexture | undefined, size = '220px') =>
  t
    ? { backgroundImage: `url(${t.map})${shade ? `, url("${shade}")` : ''}`, backgroundSize: `${size}, cover`, backgroundColor: '#d9d3c7', backgroundBlendMode: 'hard-light, normal' }
    : { backgroundImage: shade ? `url("${shade}")` : undefined, backgroundSize: 'cover', backgroundColor: '#d9d3c7' };
