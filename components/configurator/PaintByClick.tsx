import React from 'react';
import { Scene, StudioMaterial } from '../../scenes/types';
import { materialById } from '../../scenes/materials';
import { paintedWith } from './wizard';
import { FinishChoices } from './FinishChoices';

interface Props {
  items: Scene['items'];
  // An item painted with another (the fireplace with its wall)
  together?: Record<string, string>;
  materials: StudioMaterial[];
  assignments: Record<string, string>;
  // The wall clicked last, and the colour picked last (a click puts it on a bare wall)
  target: string | null;
  inHand: string | null;
  onTarget: (itemId: string) => void;
  onPick: (materialId: string | null) => void;
  onPaintAll: (itemIds: string[], materialId: string) => void;
}

/**
 * Painting by clicking the picture: each wall and the ceiling as a button too (its colour beside its
 * name, for a keyboard or a wall too thin to tap), then the shades, for the wall clicked last. A
 * shade picked before any wall is held, and the next wall clicked takes it.
 */
export const PaintByClick: React.FC<Props> = ({ items, together = {}, materials, assignments, target, inHand, onTarget, onPick, onPaintAll }) => {
  const active = target ? (assignments[target] ?? null) : inHand;
  const walls = items.filter((i) => i.role === 'wall' && !Object.values(together).includes(i.id)).map((i) => i.id);
  const colour = materialById(active ?? '');
  const offerAll = !!target && !!colour && walls.some((id) => assignments[id] !== active);
  return (
    <div>
      <div role="group" aria-label="Walls and ceiling" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {items.map((i) => {
          const m = materialById(assignments[i.id] ?? '');
          const on = i.id === target;
          return (
            <button
              key={i.id}
              type="button"
              data-testid={`surface-${i.id}`}
              aria-pressed={on}
              onClick={() => onTarget(i.id)}
              className={`flex h-9 shrink-0 items-center gap-2 rounded-full border pl-2 pr-3 text-[13px] font-medium transition ${on ? 'border-spruce bg-spruce text-paper' : 'border-line bg-white text-spruce hover:border-spruce/40'}`}
            >
              <span
                className={`h-5 w-5 shrink-0 rounded-full bg-cover ${m ? 'ring-1 ring-black/15' : 'border border-dashed border-current opacity-50'}`}
                style={m ? { backgroundImage: `url(${m.thumbnail})` } : undefined}
              />
              {i.label}
            </button>
          );
        })}
      </div>
      <p data-testid="paint-hint" aria-live="polite" className="mb-4 mt-2.5 flex min-h-5 flex-wrap items-baseline gap-x-2 text-[13px] leading-5 text-spruce-soft">
        {!target ? (colour ? `Now click a wall to paint it ${colour.name}.` : 'Click any wall, or the ceiling, in the picture.') : colour ? `Painted ${colour.name}. Pick another colour, or click another wall.` : 'Now pick its colour.'}
        {offerAll && (
          <button type="button" data-testid="paint-all" onClick={() => onPaintAll([...new Set(walls.flatMap((id) => paintedWith(assignments, id, together)))], active!)} className="font-semibold text-spruce underline underline-offset-4">
            Use on all walls
          </button>
        )}
      </p>
      <FinishChoices materials={materials} activeId={active} onPick={onPick} />
    </div>
  );
};
