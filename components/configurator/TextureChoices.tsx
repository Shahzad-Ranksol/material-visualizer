import React from 'react';
import { Check } from 'lucide-react';
import { Scene } from '../../scenes/types';
import { materialById } from '../../scenes/materials';
import { PAINT_TEXTURES, textureById, textureSwatch } from '../../scenes/paintTextures';

interface Props {
  // The walls that can have a texture; only painted ones are offered
  walls: Scene['items'];
  assignments: Record<string, string>;
  textures: Record<string, string>;
  target: string | null;
  onTarget: (itemId: string) => void;
  onPick: (textureId: string | null) => void;
  onTextureAll: () => void;
  onBack: () => void;
}

/** A texture for each painted wall, shown in that wall's own colour. Smooth is the paint as it is. */
export const TextureChoices: React.FC<Props> = ({ walls, assignments, textures, target, onTarget, onPick, onTextureAll, onBack }) => {
  const painted = walls.filter((w) => assignments[w.id]);
  const wall = painted.find((w) => w.id === target);
  if (!wall)
    return (
      <div data-testid="texture-empty" className="rounded-xl border border-dashed border-line bg-white px-4 py-5 text-[14px] leading-relaxed text-spruce-soft">
        Textures go on painted walls, and none is painted yet.{' '}
        <button type="button" onClick={onBack} className="font-semibold text-spruce underline underline-offset-4">
          Paint a wall first
        </button>
        , or carry on to your design.
      </div>
    );
  const shade = materialById(assignments[wall.id]);
  const active = textures[wall.id] ?? null;
  const offerAll = painted.some((w) => (textures[w.id] ?? null) !== active);
  const cards = [{ id: null, name: 'Smooth', look: 'Plain matte paint' }, ...PAINT_TEXTURES];
  return (
    <div>
      <div role="group" aria-label="Painted walls" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {painted.map((w) => {
          const on = w.id === wall.id;
          return (
            <button
              key={w.id}
              type="button"
              data-testid={`texture-wall-${w.id}`}
              aria-pressed={on}
              onClick={() => onTarget(w.id)}
              className={`flex h-9 shrink-0 items-center gap-2 rounded-full border pl-2 pr-3 text-[13px] font-medium transition ${on ? 'border-spruce bg-spruce text-paper' : 'border-line bg-white text-spruce hover:border-spruce/40'}`}
            >
              <span className="h-5 w-5 shrink-0 rounded-full ring-1 ring-black/15" style={textureSwatch(materialById(assignments[w.id])?.thumbnail, textureById(textures[w.id]), '60px')} />
              {w.label}
            </button>
          );
        })}
      </div>
      <p data-testid="texture-hint" aria-live="polite" className="mb-4 mt-2.5 flex min-h-5 flex-wrap items-baseline gap-x-2 text-[13px] leading-5 text-spruce-soft">
        {`${wall.label}, in ${shade?.name ?? 'your colour'}.`}
        {offerAll && (
          <button type="button" data-testid="texture-all" onClick={onTextureAll} className="font-semibold text-spruce underline underline-offset-4">
            Use on all painted walls
          </button>
        )}
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cards.map((c) => {
          const on = c.id === active;
          return (
            <button
              key={c.id ?? 'smooth'}
              type="button"
              data-testid={`texture-${c.id ?? 'smooth'}`}
              aria-pressed={on}
              onClick={() => onPick(c.id)}
              className={`relative flex min-w-0 flex-col rounded-xl border bg-white p-1.5 text-left transition ${on ? 'border-spruce' : 'border-line hover:border-spruce/40'}`}
            >
              <span className="block aspect-[4/3] w-full shrink-0 rounded-lg ring-1 ring-black/10" style={textureSwatch(shade?.thumbnail, textureById(c.id ?? undefined))} />
              {on && (
                <span className="absolute right-2.5 top-2.5 grid h-4 w-4 place-items-center rounded-full bg-spruce text-paper">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
              )}
              <span className="mt-1.5 block w-full truncate px-1 text-[13px] font-semibold text-spruce">{c.name}</span>
              <span className="block px-1 pb-0.5 text-[12px] leading-snug text-spruce-soft">{c.look}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
