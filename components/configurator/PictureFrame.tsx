import React from 'react';
import { BAKED } from '../../scenes/baked';
import { SCENES } from '../../scenes/scenes';

/** The scene's own shape, for the box inside the frame. */
export const sceneAspect = (sceneId: string | undefined): number => {
  const b = sceneId ? BAKED[sceneId] : undefined;
  return b ? b.width / b.height : 3 / 2;
};

/** Where the scene's picture is cut top and bottom on a wide screen (0 top … 1 bottom). */
export const sceneFocus = (sceneId: string | undefined): number => SCENES.find((s) => s.id === sceneId)?.focusY ?? 0.5;

/**
 * The picture's frame on the front page and every step, so the picture keeps one size throughout:
 * portrait on phones and tablets (4:5, at most half the screen's height), on wide screens as tall as
 * the screen leaves room for. The render covers it, cut evenly off the sides, and off the top and bottom by the scene's `focusY` (the sizing is CSS,
 * `.picture-frame` in index.html). Chips laid over the picture use `.at-tl` / `.at-tr` / `.at-br` /
 * `.at-b`, which keep them inside the part of the render that shows.
 */
export const PictureFrame: React.FC<{ aspect: number; focusY?: number; children: React.ReactNode }> = ({ aspect, focusY = 0.5, children }) => (
  <div className="picture-wrap">
    <div data-testid="picture-frame" className="picture-frame" style={{ '--scene-aspect': aspect, '--focus-y': focusY } as React.CSSProperties}>
      <div className="picture-box bg-mist">{children}</div>
    </div>
  </div>
);
