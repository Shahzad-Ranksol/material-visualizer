import React from 'react';
import { ChevronRight, Download, RotateCcw, Ruler } from 'lucide-react';
import { APP } from '../../apps';
import { Scene, StudioMaterial } from '../../scenes/types';
import { BAKED } from '../../scenes/baked';
import { materialById } from '../../scenes/materials';
import { textureById, textureSwatch } from '../../scenes/paintTextures';
import { ORIGINAL } from '../../scenes/styles';
import { styleBake } from '../../scenes/stylesBaked';
import { formatPrice, lengthById, pricedDesign, priceFor } from './pricing';
import { Contact, quoteText } from './quote';
import { previewBackground } from './StyleChoices';
import { readyStyles, stepMaterial, stepStyle, WizardStep } from './wizard';

interface Props {
  scene: Scene;
  steps: WizardStep[];
  styles: Record<string, string>;
  assignments: Record<string, string>;
  // The length chosen (fencing), priced for the design
  length?: string;
  renderUrl: string | null;
  // Painted walls' textures, by item (the paint app)
  textures?: Record<string, string>;
  onEdit: (stepIndex: number) => void;
  onReset: () => void;
  // The customer's details, under the choices (an app with `quoteForm`)
  children?: React.ReactNode;
}

type Row = { id: string; title: string; value: string; material?: StudioMaterial | null; groupId?: string; index: number; length?: true; thumb?: string; texture?: string };

// The length row: how much, and its price for the chosen design ("100 m · $4,500")
const lengthRow = (step: Extract<WizardStep, { kind: 'length' }>, index: number, styles: Record<string, string>, length: string | undefined, sceneId: string): Row => {
  const option = lengthById(APP, length);
  const total = option && priceFor(APP, pricedDesign(APP, styles, sceneId), option.id);
  return {
    id: step.id,
    title: 'Length',
    value: option ? [option.label, total !== null && total !== undefined ? formatPrice(APP, total) : 'Price on request'].join(' · ') : 'Not chosen yet',
    index,
    length: true,
  };
};

// The design's choices, one row per design step: what it is and what was chosen
const summaryRows = (scene: Scene, steps: WizardStep[], styles: Record<string, string>, assignments: Record<string, string>, length?: string, textures: Record<string, string> = {}): Row[] =>
  steps
    .map((s, index) => ({ s, index }))
    // A group's scene step (the privacy fence's design) is a choice; the first scene step isn't
    .filter((r): r is { s: Extract<WizardStep, { kind: 'design' | 'length' | 'scene' }>; index: number } => r.s.kind === 'design' || r.s.kind === 'length' || (r.s.kind === 'scene' && r.s.id !== 'scene'))
    .flatMap(({ s, index }): Row | Row[] => {
      if (s.kind === 'scene') return { id: s.id, title: s.title.replace(/^(Pick|Choose) (your |a )?/i, ''), value: scene.title, thumb: scene.thumbnail, index };
      if (s.kind === 'length') return lengthRow(s, index, styles, length, scene.id);
      // A step whose items each have their own finish: a row for each
      if (s.finish?.each)
        return (s.finishItems ?? []).map((id) => {
          const material = materialById(assignments[id] ?? '');
          return { id, title: scene.items.find((i) => i.id === id)!.label, value: material ? [material.name, material.code, textureById(textures[id])?.name].filter(Boolean).join(' · ') : 'As shown', material, texture: textures[id], index };
        });
      const style = stepStyle(s, styles);
      // A pictured item not chosen yet is in the photo's finish (the privacy fence's Espresso posts)
      const shown = scene.pictures && s.finishItems?.length === 1 ? materialById(scene.pictures.shown[s.finishItems[0]] ?? '') : null;
      const material = stepMaterial(s, assignments) ?? shown;
      // The photo's own design by its name, where the group has one ("Picket")
      const value = [style?.label ?? (s.styleGroup && !material ? s.styleGroup.baseLabel : undefined), material && [material.name, material.code].filter(Boolean).join(' · ')].filter(Boolean).join(' · ') || 'As shown';
      return {
        id: s.id,
        title: s.title.replace(/^(Pick|Choose|Add|Finish) (your |a |an |the )?/i, ''),
        value,
        material,
        groupId: s.styleGroup?.id,
        index,
      };
    });

/** A design row's thumbnail: the middle of the design's area, in the chosen design (or as shown). */
const DesignThumb: React.FC<{ scene: Scene; groupId: string; optionId: string }> = ({ scene, groupId, optionId }) => {
  const baked = BAKED[scene.id];
  const area = readyStyles(scene.id, groupId)[0]?.bake.rect;
  if (!baked || !area) return <span className="h-10 w-10 shrink-0 rounded-lg bg-mist ring-1 ring-black/5" />;
  const side = Math.min(area.w, area.h);
  const frame = { x: area.x + (area.w - side) / 2, y: area.y + (area.h - side) / 2, w: side, h: side };
  const bake = optionId === ORIGINAL ? null : (styleBake(scene.id, groupId, optionId) ?? null);
  return <span className="h-10 w-10 shrink-0 rounded-lg bg-no-repeat ring-1 ring-black/10" style={previewBackground(scene.photo, baked.width, baked.height, frame, bake)} />;
};

/** Request a quote: the choices, the design's link and the customer's details, as text and as an email to the showroom. */
export const quoteRequest = (scene: Scene, steps: WizardStep[], styles: Record<string, string>, assignments: Record<string, string>, shareUrl: string, length?: string, contact?: Contact, textures?: Record<string, string>) => {
  const text = quoteText(APP.noun, scene.title, summaryRows(scene, steps, styles, assignments, length, textures), shareUrl, contact);
  return { text, href: `mailto:${APP.quoteEmail ?? ''}?subject=${encodeURIComponent(`Quote request: ${APP.brand} ${APP.product}`)}&body=${encodeURIComponent(text)}` };
};

/**
 * The last step: the design's choices as a specification (each one a tap to change it), with
 * Download and Start over under them. Its one clear action, Request a quote, sits at the foot of
 * the card where Next is on the other steps (`quoteRequest`), so the whole step fits without scrolling.
 */
export const SummaryStep: React.FC<Props> = ({ scene, steps, styles, assignments, length, textures, renderUrl, onEdit, onReset, children }) => {
  const rows = summaryRows(scene, steps, styles, assignments, length, textures);
  const changed = Object.keys(styles).length > 0 || Object.keys(assignments).length > 0 || !!length;

  return (
    <section aria-label="Your design">
      <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-spruce-soft">{scene.title}</h2>
      <ul className="overflow-hidden rounded-xl border border-line bg-white" data-testid="design-summary">
        {rows.map((r, k) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onEdit(r.index)}
              aria-label={`${r.title}: ${r.value}. Change`}
              className={`group flex w-full items-center gap-3.5 px-4 ${children ? 'py-2 lg:py-1.5' : 'py-3'} text-left transition hover:bg-mist/50 ${k ? 'border-t border-line' : ''}`}
            >
              {r.thumb ? (
                <img src={r.thumb} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-black/10" />
              ) : r.texture && r.material ? (
                <span className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-black/10" style={textureSwatch(r.material.thumbnail, textureById(r.texture), '110px')} />
              ) : r.material ? (
                <img src={r.material.thumbnail} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-black/10" />
              ) : r.length ? (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-mist ring-1 ring-black/5">
                  <Ruler className="h-4 w-4 text-spruce-soft" />
                </span>
              ) : r.groupId ? (
                <DesignThumb scene={scene} groupId={r.groupId} optionId={styles[r.groupId] ?? ORIGINAL} />
              ) : (
                <span className="h-10 w-10 shrink-0 rounded-lg bg-mist ring-1 ring-black/5" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-medium uppercase tracking-[0.12em] text-spruce-soft">{r.title}</span>
                <span className={`mt-0.5 block truncate text-[15px] font-medium ${r.value === 'As shown' || r.value === 'Not chosen yet' ? 'text-spruce-soft' : 'text-spruce'}`}>{r.value}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-spruce-soft/60 transition group-hover:translate-x-0.5 group-hover:text-spruce" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <div className={`flex items-center justify-between gap-3 px-1 ${children ? 'mt-3' : 'mt-4'}`}>
        <a
          href={renderUrl ?? undefined}
          download={`${scene.id}-design.png`}
          aria-disabled={!renderUrl}
          data-testid="download"
          className={`flex items-center gap-1.5 text-[14px] font-medium text-spruce underline-offset-4 transition ${renderUrl ? 'hover:underline' : 'pointer-events-none opacity-40'}`}
        >
          <Download className="h-4 w-4" /> Download image
        </a>
        {changed && (
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-1.5 text-[14px] text-spruce-soft underline-offset-4 transition hover:text-spruce hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Start over
          </button>
        )}
      </div>
      {children}
    </section>
  );
};
