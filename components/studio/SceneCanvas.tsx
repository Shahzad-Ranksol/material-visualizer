import React, { useEffect, useRef, useState } from 'react';
import { maskOutline } from '../../services/areaMaskOps';
import { hitNear, hitTest } from '../../scenes/recipeMask';
import { Scene } from '../../scenes/types';
import { ItemMask } from './useSceneMasks';
import { changedRegion, REGION_WIDTH } from './changedRegion';

/** The changed region between two loaded pictures, as a small canvas whose alpha is the region, or null if they can't be read. */
const regionCanvas = (a: HTMLImageElement, b: HTMLImageElement): HTMLCanvasElement | null => {
  try {
    const w = REGION_WIDTH;
    const h = Math.max(1, Math.round((w * b.naturalHeight) / b.naturalWidth));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(a, 0, 0, w, h);
    const pa = ctx.getImageData(0, 0, w, h).data;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(b, 0, 0, w, h);
    const pb = ctx.getImageData(0, 0, w, h).data;
    const region = changedRegion(pa, pb, w, h);
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) img.data[i * 4 + 3] = Math.round(region[i] * 255);
    ctx.putImageData(img, 0, 0);
    return canvas;
  } catch {
    return null;
  }
};

// The sweep's easing (ease-in-out, close to the look's cubic-bezier(0.45, 0, 0.25, 1))
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

interface Props {
  scene: Scene;
  renderUrl: string | null;
  masks: ItemMask[];
  // Selected items: outlined in brass
  selected: string[];
  rendering: boolean;
  compare: boolean;
  // Without it a click on the picture does nothing (the configurator: no jumping between steps)
  onSelect?: (itemId: string | null, additive: boolean) => void;
  // The item last clicked: a small dot marks the spot (no outline: the client's rule)
  marked?: string | null;
  // How a new look arrives: cross-faded (default) or swept in from the left
  transition?: 'fade' | 'wipe';
}

// The item under the pointer gets only its name (no outline: the client found a border over the
// picture unprofessional). Selected items: a fine brass line. Nothing is tinted — the picture stays the picture
const SELECTED = [201, 160, 98, 255];
const SELECTED_HALO = [255, 250, 240, 150];

// How far off an item a click still finds it: a fingertip on a wall a few px wide (a phone's media wall)
const NEAR_PX = 12;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// A new look cross-fades over the previous one, evenly and at once (the client's reference video):
// the old colour blends into the new over the whole painted area. Only the painted items differ
// between two looks, so fading the whole render changes exactly those
export const FADE_MS = 600;
// …or, in the fencing app, swept in from the left with a soft edge, as on the client's reference
// site: the new fence runs along the boundary (`.look-wipe` in index.html)
export const WIPE_MS = 1000;

/**
 * The scene itself: the current look over the photo. The item under the pointer gets its name
 * (no outline), selected items a brass one. Every new look cross-fades over the previous one
 * (`FADE_MS`, eased in and out). In compare mode a handle wipes between the original photo (left) and
 * the look (right).
 */
export const SceneCanvas: React.FC<Props> = ({ scene, renderUrl, masks, selected, rendering, compare, onSelect, marked, transition = 'fade' }) => {
  const wipe = transition === 'wipe';
  const arriveMs = wipe ? WIPE_MS : FADE_MS;
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [dot, setDot] = useState<{ id: string; x: number; y: number } | null>(null);
  const [split, setSplit] = useState(50);
  const dragging = useRef(false);
  // The look on screen and the one coming in over it
  const [shown, setShown] = useState<string | null>(renderUrl);
  const [incoming, setIncoming] = useState<string | null>(null);

  // The fade timer of the look coming in: cancelled when another look (or none) replaces it, so
  // a fade armed for a picture that is gone never puts it back on screen
  const fadeTimer = useRef<number | null>(null);
  const cancelArrival = () => {
    if (fadeTimer.current !== null) window.clearTimeout(fadeTimer.current);
    fadeTimer.current = null;
  };
  // Which look has started arriving. Safari can load a blob URL before this effect runs, so it
  // cancels only an arrival of an earlier look, never the one just started for `incoming`
  const arrived = useRef<string | null>(null);
  useEffect(() => {
    if (incoming && arrived.current === incoming) return;
    cancelArrival();
  }, [incoming]);
  useEffect(() => cancelArrival, []);
  useEffect(() => {
    // No look: the bare photo, and drop any look still on its way in
    if (!renderUrl) {
      setShown(null);
      setIncoming(null);
    } else if (renderUrl !== shown) setIncoming(renderUrl);
    // Back to the look on screen while another was still arriving (Black picked, then Cedar, the
    // picture as drawn, before Black's sweep ended): that one is dropped, or it would land and stay
    else setIncoming(null);
  }, [renderUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setSplit(50), [scene.id, compare]);
  // Another scene: never fade from the previous scene's picture. With the wipe (fencing: each
  // privacy, patio and farm design is its own scene) the previous picture stays on top once the new
  // photo has loaded and only what changed, the fence, is swept off from the left (`changedRegion`),
  // as a new design of the front garden sweeps in; the rest, which the client's pictures redrew a
  // little, cross-fades under it
  const [leaving, setLeaving] = useState<string | null>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
  const sourceRef = useRef<HTMLImageElement>(null);
  const restRef = useRef<HTMLCanvasElement>(null);
  const sweepRef = useRef<HTMLCanvasElement>(null);
  // What was on screen at the last commit (read by the scene change below before it is updated)
  const onScreen = useRef({ id: scene.id, picture: shown ?? scene.photo });
  useEffect(() => {
    if (wipe && onScreen.current.id !== scene.id && !reducedMotion()) setLeaving(onScreen.current.picture);
    setShown(null);
    setIncoming(renderUrl);
    setHover(null);
    setDot(null);
  }, [scene.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    onScreen.current = { id: scene.id, picture: shown ?? scene.photo };
  });
  const leaveFrame = useRef<number | null>(null);
  useEffect(() => () => {
    if (leaveFrame.current !== null) cancelAnimationFrame(leaveFrame.current);
  }, []);
  // Both pictures in: the previous one's changed region swept off from the left, its rest faded,
  // drawn on canvases (a CSS mask image hides its element until decoded in Safari: a flash)
  const startLeaving = () => {
    const source = sourceRef.current;
    const rest = restRef.current;
    const sweep = sweepRef.current;
    const photo = photoRef.current;
    if (!source || !rest || !sweep || !photo || source.dataset.leaving) return;
    if (!source.complete || !source.naturalWidth || !photo.complete || !photo.naturalWidth) return;
    source.dataset.leaving = '1';
    const W = source.naturalWidth;
    const H = source.naturalHeight;
    const region = regionCanvas(source, photo);
    rest.width = sweep.width = W;
    rest.height = sweep.height = H;
    // The rest: the old picture outside the region (none without one: the whole picture sweeps)
    if (region) {
      const r = rest.getContext('2d')!;
      r.drawImage(source, 0, 0, W, H);
      r.globalCompositeOperation = 'destination-out';
      r.drawImage(region, 0, 0, W, H);
    }
    const ctx = sweep.getContext('2d')!;
    const draw = (wipeAt: number) => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(source, 0, 0, W, H);
      ctx.globalCompositeOperation = 'destination-in';
      if (region) ctx.drawImage(region, 0, 0, W, H);
      const x = wipeAt * W;
      const g = ctx.createLinearGradient(x - 0.06 * W, 0, x, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    };
    draw(0);
    source.style.visibility = 'hidden';
    const t0 = performance.now();
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / WIPE_MS);
      const e = easeInOut(t);
      draw(e * 1.06);
      rest.style.opacity = String(1 - e);
      sweep.dataset.progress = t.toFixed(2);
      if (t < 1) leaveFrame.current = requestAnimationFrame(frame);
      else {
        leaveFrame.current = null;
        setLeaving(null);
      }
    };
    leaveFrame.current = requestAnimationFrame(frame);
  };

  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !masks.length) return;
    const { width: w, height: h } = masks[0].mask;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    if (!compare) {
      for (const m of masks.filter((m) => selected.includes(m.id))) {
        const halo = maskOutline(m.mask, 2);
        const line = maskOutline(m.mask, 1);
        for (let i = 0; i < w * h; i++) {
          if (line[i]) img.data.set(SELECTED, i * 4);
          else if (halo[i]) img.data.set(SELECTED_HALO, i * 4);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [masks, compare, selected.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const promote = (url: string) => {
    setShown(url);
    setIncoming(null);
  };

  // Each incoming look arrives once (the ref below also starts it if the image is already complete)
  const onIncomingLoad = (el: HTMLImageElement, url: string) => {
    if (arrived.current === url) return;
    arrived.current = url;
    if (wipe) {
      // The look must be styled at its start (0%) before the change, or there is nothing to
      // transition from and it simply appears: read its style, then sweep on the next frame
      void getComputedStyle(el).getPropertyValue('--wipe');
      requestAnimationFrame(() => requestAnimationFrame(() => el.style.setProperty('--wipe', '106%')));
    } else requestAnimationFrame(() => (el.style.opacity = '1'));
    // A timer, not transitionend: that event never comes if the browser skips the transition
    fadeTimer.current = window.setTimeout(() => promote(url), reducedMotion() ? 0 : arriveMs + 40);
  };

  const pct = (e: React.PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onMove = (e: React.PointerEvent) => {
    const p = pct(e);
    if (compare) {
      if (dragging.current) setSplit(Math.min(100, Math.max(0, p.x * 100)));
      return;
    }
    const id = hitTest(masks, p.x, p.y);
    setHover(id ? { id, x: p.x, y: p.y } : null);
  };

  const label = hover && !selected.includes(hover.id) && scene.items.find((i) => i.id === hover.id)?.label;
  const clip = compare ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined;

  return (
    <div
      ref={boxRef}
      data-testid="scene-canvas"
      className={`relative select-none overflow-hidden rounded-xl bg-mist ring-1 ring-line shadow-[0_24px_60px_-28px_rgba(30,43,41,0.45)] touch-none ${compare ? 'cursor-ew-resize' : hover && onSelect ? 'cursor-pointer' : 'cursor-default'}`}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(e) => {
        if (!compare) return;
        dragging.current = true;
        (e.target as Element).setPointerCapture?.(e.pointerId);
        setSplit(Math.min(100, Math.max(0, pct(e).x * 100)));
      }}
      onPointerUp={() => (dragging.current = false)}
      onClick={(e) => {
        if (compare || !onSelect) return;
        const p = pct(e as unknown as React.PointerEvent);
        const r = boxRef.current!.getBoundingClientRect();
        const id = hitNear(masks, p.x, p.y, NEAR_PX / r.width, NEAR_PX / r.height);
        setDot(id ? { id, ...p } : null);
        onSelect(id, e.shiftKey || e.metaKey || e.ctrlKey);
      }}
    >
      <img
        key={scene.photo}
        src={scene.photo}
        alt={`${scene.title} scene`}
        className="block w-full h-auto"
        draggable={false}
        ref={(el) => {
          photoRef.current = el;
          if (el?.complete && el.naturalWidth && leaving) requestAnimationFrame(startLeaving);
        }}
        onLoad={startLeaving}
      />
      {shown && (
        <img
          src={shown}
          alt={`${scene.title} with your finishes`}
          data-testid={incoming ? undefined : 'look-image'}
          className="absolute inset-0 w-full h-full"
          style={clip}
          draggable={false}
        />
      )}
      {incoming && (
        <img
          key={incoming}
          src={incoming}
          alt=""
          data-transition={transition}
          className={`absolute inset-0 w-full h-full ${wipe ? 'look-wipe' : 'opacity-0 motion-safe:transition-opacity'}`}
          style={
            wipe
              ? ({ ...clip, '--wipe': '0%', transition: reducedMotion() ? 'none' : `--wipe ${WIPE_MS}ms cubic-bezier(0.45, 0, 0.25, 1)` } as React.CSSProperties)
              : { ...clip, transitionDuration: `${FADE_MS}ms`, transitionTimingFunction: 'ease-in-out' }
          }
          draggable={false}
          ref={(el) => {
            if (el?.complete && el.naturalWidth) onIncomingLoad(el, incoming);
          }}
          onLoad={(e) => onIncomingLoad(e.currentTarget, incoming)}
        />
      )}
      {leaving && (
        <React.Fragment key={leaving}>
          <canvas ref={restRef} className="absolute inset-0 h-full w-full object-cover" />
          <canvas ref={sweepRef} data-testid="leaving-sweep" className="absolute inset-0 h-full w-full object-cover" />
          <img
            ref={sourceRef}
            src={leaving}
            alt=""
            data-testid="leaving-image"
            className="absolute inset-0 h-full w-full object-cover"
            draggable={false}
            onLoad={startLeaving}
          />
        </React.Fragment>
      )}
      <canvas ref={overlayRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {compare && (
        <div className="absolute inset-y-0 pointer-events-none" style={{ left: `${split}%` }}>
          <div className="absolute inset-y-0 -translate-x-1/2 w-px bg-white shadow-[0_0_0_1px_rgba(30,43,41,0.2)]" />
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-full bg-paper text-sm font-semibold text-spruce shadow-[0_6px_20px_-6px_rgba(30,43,41,0.5)] ring-1 ring-line">
            ⇆
          </div>
        </div>
      )}
      {compare && (
        <>
          <span className="pointer-events-none at-tl absolute rounded-full bg-paper/90 px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.12em] text-spruce-soft">Original</span>
          <span className="pointer-events-none at-tr absolute rounded-full bg-spruce px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.12em] text-paper">Your design</span>
        </>
      )}

      {dot && dot.id === marked && !compare && (
        <span
          data-testid="click-dot"
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-spruce shadow-[0_2px_8px_rgba(30,43,41,0.5)]"
          style={{ left: `${dot.x * 100}%`, top: `${dot.y * 100}%` }}
        />
      )}

      {label && !compare && (
        <span
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-[150%] whitespace-nowrap rounded-full bg-paper/95 px-3 py-1 text-xs font-medium text-spruce shadow-[0_4px_14px_-4px_rgba(30,43,41,0.35)]"
          style={{ left: `${hover!.x * 100}%`, top: `${hover!.y * 100}%` }}
        >
          {label}
        </span>
      )}

      {rendering && (
        <div className="at-b absolute left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-paper/95 px-4 py-2 text-xs font-medium text-spruce shadow-[0_6px_20px_-8px_rgba(30,43,41,0.4)]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brass" /> Preparing your finish…
        </div>
      )}
    </div>
  );
};
