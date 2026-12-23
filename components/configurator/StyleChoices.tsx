import { PAIR_ITEM, PAIR_LABEL, PAIR_THUMB, revealCard, SWIPE_ITEM } from './swipeRow';
import { FitGrid, PairGrid } from './fitGrid';
import React from 'react';
import { ORIGINAL, StyleGroup } from '../../scenes/styles';
import { Scene, StyleBake } from '../../scenes/types';
import { Check } from 'lucide-react';
import { readyStyles } from './wizard';

interface Props {
  scene: Scene;
  group: StyleGroup;
  // The photo's size, to crop previews out of it
  width: number;
  height: number;
  activeId: string;
  onPick: (optionId: string) => void;
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * CSS backgrounds that show `frame` of the photo filling a box (stretched to the box's shape, so
 * give the box the frame's shape), with the design's patch, if any, drawn over it at its place.
 */
export const previewBackground = (photo: string, width: number, height: number, frame: Rect, bake: StyleBake | null): React.CSSProperties => {
  const photoLayer = {
    size: `${(width / frame.w) * 100}% ${(height / frame.h) * 100}%`,
    pos: `${frame.w < width ? (frame.x / (width - frame.w)) * 100 : 0}% ${frame.h < height ? (frame.y / (height - frame.h)) * 100 : 0}%`,
  };
  const patchLayer = bake && {
    size: `${(bake.rect.w / frame.w) * 100}% ${(bake.rect.h / frame.h) * 100}%`,
    pos: `${frame.w !== bake.rect.w ? ((bake.rect.x - frame.x) / (frame.w - bake.rect.w)) * 100 : 0}% ${frame.h !== bake.rect.h ? ((bake.rect.y - frame.y) / (frame.h - bake.rect.h)) * 100 : 0}%`,
  };
  return {
    backgroundImage: patchLayer ? `url(${bake!.patch}), url(${photo})` : `url(${photo})`,
    backgroundSize: patchLayer ? `${patchLayer.size}, ${photoLayer.size}` : photoLayer.size,
    backgroundPosition: patchLayer ? `${patchLayer.pos}, ${photoLayer.pos}` : photoLayer.pos,
  };
};

/**
 * A step's designs as large cards: each previews the area in that design, cropped straight out
 * of the scene (the design's patch layered over the photo at the same framing).
 */
export const StyleChoices: React.FC<Props> = ({ scene, group, width, height, activeId, onPick }) => {
  const ready = readyStyles(scene.id, group.id);
  if (!ready.length) return null;
  // A scene shown whole (fencing): the whole picture, square, nothing cut; else the designs' area
  const frame = scene.whole ? { x: 0, y: 0, w: width, h: height } : ready[0].bake.rect;
  const card = (id: string, label: string, bake: StyleBake | null) => {
    const active = id === activeId;
    return (
      <button
        key={id}
        type="button"
        data-testid="style-card"
        data-style={id}
        aria-pressed={active}
        onClick={(e) => {
          onPick(id);
          revealCard(e.currentTarget);
        }}
        className={`group ${scene.whole ? PAIR_ITEM : SWIPE_ITEM} rounded-xl border bg-white p-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-spruce ${
          active ? 'border-spruce shadow-[0_10px_24px_-14px_rgba(30,43,41,0.6)]' : 'border-line hover:border-spruce/40'
        }`}
      >
        <span
          data-fit-thumb
          className={`relative block overflow-hidden rounded-lg bg-no-repeat ${scene.whole ? PAIR_THUMB : ''}`}
          style={{ aspectRatio: scene.whole ? `${width / height}` : `${Math.min(2, Math.max(1.1, frame.w / frame.h))}`, ...previewBackground(scene.photo, width, height, frame, bake) }}
        >
          {active && (
            <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-spruce text-paper">
              <Check className="h-3 w-3" strokeWidth={3} />
            </span>
          )}
        </span>
        <span className={`mt-1.5 block px-1 pb-0.5 text-[13px] font-semibold leading-snug text-spruce sm:mt-2 sm:text-[14px] ${scene.whole ? PAIR_LABEL : ''}`}>{label}</span>
      </button>
    );
  };
  return (
    // Fencing: two to a row on every screen (the client's request)
    scene.whole ? (
      <PairGrid count={ready.length + 1}>
        {card(ORIGINAL, group.baseLabel ?? 'As shown', null)}
        {ready.map(({ option, bake }) => card(option.id, option.label, bake))}
      </PairGrid>
    ) : (
      <FitGrid count={ready.length + 1}>
        {card(ORIGINAL, group.baseLabel ?? 'As shown', null)}
        {ready.map(({ option, bake }) => card(option.id, option.label, bake))}
      </FitGrid>
    )
  );
};
