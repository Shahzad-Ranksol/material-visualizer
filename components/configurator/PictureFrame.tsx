import React from 'react';
import { APP } from '../../apps';
import { BAKED } from '../../scenes/baked';
import { SCENES } from '../../scenes/scenes';

// Items are clicked on the picture (`finish.each`)
const CLICKED = APP.steps.some((s) => s.finish?.each);

/** The scene's own shape, for the box inside the frame. */
export const sceneAspect = (sceneId: string | undefined): number => {
  const b = sceneId ? BAKED[sceneId] : undefined;
  return b ? b.width / b.height : 3 / 2;
};

/** Whether the scene's picture is shown whole at every size (its frame in the photo's shape). */
export const sceneWhole = (sceneId: string | undefined): boolean => !!SCENES.find((s) => s.id === sceneId)?.whole;

/**
 * The page's grid columns on wide screens: the picture, then the step's card. Usually the card is
 * 420 px and the picture takes the rest; for a scene shown whole the picture's column is exactly as
 * wide as the picture (`.page-grid.whole` in index.html), so no paper is left around it, and the
 * card takes the rest (its designs three to a row once it is wide enough).
 */
export const pageGrid = (sceneId: string | undefined): { className: string; style?: React.CSSProperties } =>
  sceneWhole(sceneId)
    ? { className: 'page-grid whole lg:!pb-4 lg:!pt-1', style: { '--scene-aspect': sceneAspect(sceneId) } as React.CSSProperties }
    : { className: 'page-grid lg:grid-cols-[minmax(0,1fr)_420px]' };

/**
 * The picture's frame on the front page and every step, so the picture keeps one size throughout:
 * portrait on phones and tablets (4:5, at most half the screen's height), on wide screens as tall as
 * the screen leaves room for. The render covers it, cut evenly off the sides (or top and bottom); a scene with `whole` gets a frame in its photo's own shape instead, never cut (the sizing is CSS,
 * `.picture-frame` in index.html). Chips laid over the picture use `.at-tl` / `.at-tr` / `.at-br` /
 * `.at-b`, which keep them inside the part of the render that shows.
 * An app whose walls are clicked on the picture (paint) shows it uncut on phones and tablets too, or
 * a wall at its edge couldn't be tapped.
 */
export const PictureFrame: React.FC<{ aspect: number; whole?: boolean; children: React.ReactNode }> = ({ aspect, whole = false, children }) => (
  <div className="picture-wrap">
    <div data-testid="picture-frame" className={`picture-frame${whole ? ' whole' : ''}${CLICKED ? ' uncut' : ''}`} style={{ '--scene-aspect': aspect } as React.CSSProperties}>
      <div className="picture-box bg-mist">{children}</div>
    </div>
  </div>
);
