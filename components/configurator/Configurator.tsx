import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { APP } from '../../apps';
import { APP_SCENES } from '../../scenes/appScenes';
import { BAKED } from '../../scenes/baked';
import { materialById } from '../../scenes/materials';
import { decodeLook, encodeLook, initialStudioState, studioReducer } from '../../scenes/studioState';
import { optionsFor, ORIGINAL, STYLE_GROUPS } from '../../scenes/styles';
import { styleBake } from '../../scenes/stylesBaked';
import { fitPictures, pictureOffers } from '../../scenes/scenePictures';
import { liveTextures, textureById } from '../../scenes/paintTextures';
import { SceneCategory } from '../../scenes/types';
import { SceneCanvas } from '../studio/SceneCanvas';
import { useComposedScene } from '../studio/useComposedScene';
import { useLookRender } from '../studio/useLookRender';
import { useSceneMasks } from '../studio/useSceneMasks';
import { BrandBar } from './BrandBar';
import { PAIR_ITEM, PAIR_LABEL, PAIR_THUMB, revealCard, SWIPE_ITEM } from './swipeRow';
import { FitGrid, PairGrid } from './fitGrid';
import { PictureFrame, pageGrid, sceneAspect, sceneWhole } from './PictureFrame';
import { FinishChoices } from './FinishChoices';
import { PaintByClick } from './PaintByClick';
import { StyleChoices } from './StyleChoices';
import { TextureChoices } from './TextureChoices';
import { NO_CONTACT } from './quote';
import { QUOTE_FORM, QuoteForm } from './QuoteForm';
import { quoteRequest, SummaryStep } from './SummaryStep';
import { LengthChoices } from './LengthChoices';
import { formatPrice, fromPerMetre, lengthById, pricedDesign } from './pricing';
import { liveAssignments, lookLabel, paintClicked, paintedWith, skippedItems, stepMaterial, texturedWith, wizardSteps } from './wizard';

// No outline is ever drawn over the picture (the client found borders on it unprofessional)
const NO_OUTLINE: string[] = [];

// A look shared by link (?scene=…&styles=…&look=…&step=…), else the app's first scene, step 0
const initialLook = () => {
  const shared = decodeLook(
    window.location.search,
    (id) => APP_SCENES.some((s) => s.id === id),
    (sceneId, itemId) => !APP.fixedItems?.includes(itemId) && !!APP_SCENES.find((s) => s.id === sceneId)?.items.some((i) => i.id === itemId),
    (id) => !!materialById(id),
    (sceneId, groupId, optionId) => !!styleBake(sceneId, groupId, optionId),
    (id) => !!lengthById(APP, id),
    (sceneId, itemId, textureId) => APP.steps.some((s) => s.texture) && !!textureById(textureId) && APP_SCENES.find((s) => s.id === sceneId)?.items.find((i) => i.id === itemId)?.role === 'wall'
  );
  // A combination the client has no picture of (an edited link) keeps only what was pictured
  const sharedScene = shared && APP_SCENES.find((s) => s.id === shared.sceneId);
  return {
    state: shared ? initialStudioState(shared.sceneId, fitPictures(sharedScene!, liveAssignments(APP, shared.styles, shared.assignments), []), shared.styles, shared.length, shared.textures) : initialStudioState(APP_SCENES[0].id),
    step: shared?.step ?? 0,
  };
};

/**
 * The configurator: the scene pinned on top (or on the left on wide screens), one question per
 * step below it, and Back / Next. Each answer is rendered on the real photo straight away —
 * designs from the baked AI styles, finishes by the WebGL renderer — so the customer watches
 * their room change as they go. The look and step live in the URL: that's the share link.
 */
export const Configurator: React.FC = () => (APP_SCENES.length ? <Wizard /> : <Navigate to="/" replace />);

const Wizard: React.FC = () => {
  const initial = useMemo(initialLook, []);
  const [state, dispatch] = useReducer(studioReducer, initial.state);
  const scene = APP_SCENES.find((s) => s.id === state.sceneId)!;
  const baked = BAKED[scene.id];
  // Steps follow the designs chosen (a wired fence has no colour step)
  const steps = useMemo(() => wizardSteps(APP, scene, (id) => !!baked?.items[id], APP_SCENES.length, state.styles), [scene, baked, state.styles]);
  const [index, setIndex] = useState(() => Math.min(initial.step, steps.length - 1));
  const step = steps[Math.min(index, steps.length - 1)];
  const last = steps.length - 1;
  const [compare, setCompare] = useState(false);

  // A step painted by clicking (`finish.each`): the item being painted, and the colour last picked,
  // which a click puts on a bare wall straight away
  const clicks = step.kind === 'design' && !!step.finish?.each && !!step.finishItems;
  const [target, setTarget] = useState<string | null>(null);
  // The texture step: the wall clicked last if it is painted, else the first painted one
  const textures = liveTextures(state.textures ?? {}, state.assignments);
  const paintedWalls = step.kind === 'texture' ? step.itemIds.filter((id) => state.assignments[id]) : [];
  const textureTarget = target && paintedWalls.includes(target) ? target : (paintedWalls[0] ?? null);
  const together = steps.flatMap((s) => (s.kind === 'design' && s.finish?.together ? [s.finish.together] : []))[0];
  const [inHand, setInHand] = useState<string | null>(() => Object.values(initial.state.assignments).at(-1) ?? null);
  const clickItem = (itemId: string | null) => {
    if (itemId && paintedWalls.includes(itemId)) return setTarget(itemId);
    if (!itemId || step.kind !== 'design' || !step.finishItems?.includes(itemId)) return;
    setTarget(itemId);
    if (paintClicked(state.assignments, itemId, inHand) !== state.assignments) dispatch({ type: 'assign', itemIds: paintedWith(state.assignments, itemId, step.finish?.together), materialId: inHand! });
  };

  // The picture and the styles really drawn in it: masks follow those, never a style still loading
  const { url: photoUrl, drawn, error: styleError, bakedLight } = useComposedScene(scene, state.styles, state.assignments);
  const light = new URLSearchParams(window.location.search).get('light') === 'recovered' ? undefined : bakedLight;
  const masks = useSceneMasks(scene, drawn);
  const { url: renderUrl, rendering, error: renderError } = useLookRender(scene, state.assignments, drawn, photoUrl, light, textures);
  // The design the price is for, and what it is called ("Picket", "Chevron"; a scene priced as one
  // design, the privacy fence, by its title)
  const design = pricedDesign(APP, state.styles, scene.id);
  const designGroup = APP.pricing && STYLE_GROUPS.find((g) => g.id === APP.pricing!.styleGroup && g.sceneId === scene.id);
  const designName = design === scene.id ? scene.title : designGroup && (design === ORIGINAL ? (designGroup.baseLabel ?? 'As shown') : optionsFor(designGroup.id).find((o) => o.id === design)?.label);
  const perMetre = fromPerMetre(APP, design);
  const error = renderError ?? styleError;

  const query = encodeLook({ ...state, step: index });
  useEffect(() => window.history.replaceState(null, '', `${window.location.pathname}?${query}`), [query]);
  // The share link opens on the summary
  const shareUrl = `${window.location.origin}${window.location.pathname}?${encodeLook({ ...state, step: last })}`;

  // Kept here, so going back to change a colour loses nothing typed
  const [contact, setContact] = useState(NO_CONTACT);
  const quote = quoteRequest(scene, steps, state.styles, state.assignments, shareUrl, state.length, APP.quoteForm && contact, textures);

  const panel = useRef<HTMLDivElement>(null);
  const go = (to: number) => {
    setCompare(false);
    setIndex(Math.max(0, Math.min(last, to)));
    panel.current?.scrollTo?.({ top: 0 });
    // On phones the panel is below the picture: bring the new question into view
    if (window.innerWidth < 1024) panel.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  };

  const pickScene = (id: SceneCategory) => {
    dispatch({ type: 'scene', sceneId: id });
    setTarget(null);
  };

  const look = lookLabel(steps, state.styles, state.assignments);
  // The items the steps before this one change (a pictured scene's earlier choices hold)
  const earlierItems = steps.slice(0, index).flatMap((s) => (s.kind === 'design' ? (s.finishItems ?? []) : []));

  return (
    <div className="app-scale min-h-[calc(100vh/var(--app-zoom,1))] bg-paper font-grotesk text-spruce">
      <BrandBar note={`Step ${index + 1} of ${steps.length}`} progress={{ at: index, of: steps.length }} />

      <main
        className={`mx-auto grid max-w-[1600px] grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-32 pt-2 sm:px-8 lg:gap-10 lg:pb-6 lg:pt-4 ${pageGrid(scene.id).className}`}
        style={pageGrid(scene.id).style}
      >
        {/* The picture: pinned under the header on phones, sticky on the left on wide screens */}
        <div className="sticky top-[76px] z-20 -mx-4 self-start bg-paper px-4 pb-2 sm:mx-0 sm:px-0 lg:top-24 lg:pb-0">
          {/* One frame for the front page, every step and layout */}
          <PictureFrame aspect={sceneAspect(scene.id)} whole={sceneWhole(scene.id)}>
            <SceneCanvas
              scene={scene}
              renderUrl={renderUrl}
              masks={masks}
              selected={NO_OUTLINE}
              rendering={rendering}
              compare={compare}
              onSelect={clicks || paintedWalls.length ? clickItem : undefined}
              marked={clicks ? target : textureTarget}
              transition={APP.transition}
            />
            {!compare && (
              <span data-testid="look-chip" className="pointer-events-none at-tl absolute max-w-[62%] truncate rounded-full bg-paper/95 px-2.5 py-1 text-[12px] font-medium sm:max-w-[70%] sm:px-3.5 sm:py-1.5 sm:text-[12.5px] text-spruce shadow-[0_4px_14px_-6px_rgba(30,43,41,0.4)]">
                {look || `${scene.title} · as shown`}
              </span>
            )}
            {/* The design and its price, as on the client's reference site */}
            {!compare && designName && perMetre !== null && step.id !== 'scene' && (
              <span data-testid="price-chip" className="pointer-events-none at-bl absolute max-w-[58%] rounded-xl bg-spruce/90 px-3 py-1.5 text-paper shadow-[0_6px_18px_-8px_rgba(30,43,41,0.6)] backdrop-blur-sm sm:px-3.5 sm:py-2">
                <span className="block truncate font-serif text-[14px] leading-tight sm:text-[16px]">{designName}</span>
                <span className="block truncate text-[11.5px] text-paper/80 sm:text-[12.5px]">from {formatPrice(APP, perMetre, true)} per metre</span>
              </span>
            )}
            <button
              type="button"
              data-testid="compare-toggle"
              onClick={() => setCompare((c) => !c)}
              disabled={!renderUrl}
              aria-pressed={compare}
              className={`at-br absolute rounded-full px-3 py-1.5 text-[12px] font-medium sm:px-3.5 sm:py-2 sm:text-[13px] shadow-[0_4px_14px_-6px_rgba(30,43,41,0.45)] transition disabled:hidden ${
                compare ? 'bg-spruce text-paper' : 'bg-paper/95 text-spruce hover:bg-paper'
              }`}
            >
              {compare ? 'Done' : 'Before / after'}
            </button>
          </PictureFrame>
          {error && <p className="mt-2 text-sm text-[#9b3d33]">{error}</p>}
          {scene.source === 'unsplash' && <p className="mt-1.5 hidden text-[11px] text-spruce-soft/80 lg:block">Photo by {scene.credit.replace(/ \(.*\)$/, '')} on Unsplash</p>}
        </div>

        {/* Wide screens (xl): the step card is exactly as tall as the picture beside it (the grid row is
            the picture's height; the card is laid over that cell) and its choices scroll inside it.
            Between lg and xl the picture is too short for that, so the card keeps its own height */}
        {/* A picture shown whole (fencing) is tall enough from lg, so there its card is laid over the cell from lg */}
        <div className={sceneWhole(scene.id) ? 'lg:relative lg:min-h-[calc(100vh/var(--app-zoom,1)_-_var(--frame-top))]' : 'xl:relative'}>
        <div ref={panel} className={`step-card scroll-mt-[60vh] lg:flex lg:flex-col lg:rounded-2xl lg:border lg:border-line lg:bg-white/60 ${sceneWhole(scene.id) ? 'lg:absolute lg:inset-0' : 'lg:sticky lg:top-24 lg:max-h-[calc(100vh/var(--app-zoom,1)_-_7rem)] xl:absolute xl:inset-0 xl:max-h-none'}`}>
          <div key={step.id} data-fit-area className="motion-safe:animate-[pop-in_220ms_ease-out] lg:flex-1 lg:overflow-y-auto lg:p-6">
            <h1 className="font-serif text-[28px] leading-[1.1] text-spruce sm:text-[32px]">{step.title}</h1>
            <p className="mt-1.5 text-[15px] leading-relaxed text-spruce-soft">{step.hint}</p>

            <div className="mt-5 space-y-6">
              {step.kind === 'scene' && (
                <SceneCards whole={sceneWhole(scene.id)} count={step.choices.length}>
                  {step.choices.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={s.sceneIds.includes(scene.id)}
                      data-testid="scene-choice"
                      data-scene={s.id}
                      onClick={(e) => {
                        // A group's card while one of its scenes is shown keeps that one
                        if (!s.sceneIds.includes(scene.id)) pickScene(s.sceneId);
                        revealCard(e.currentTarget);
                      }}
                      className={`${sceneWhole(scene.id) ? PAIR_ITEM : SWIPE_ITEM} rounded-xl border bg-white p-2 text-left transition ${s.sceneIds.includes(scene.id) ? 'border-spruce' : 'border-line hover:border-spruce/40'}`}
                    >
                      <img data-fit-thumb src={s.thumbnail} alt="" className={`${sceneWhole(s.sceneId) ? 'aspect-square' : 'aspect-[4/3]'} w-full rounded-lg object-cover ${sceneWhole(scene.id) ? PAIR_THUMB : ''}`} />
                      <span className={`mt-1.5 block px-1 pb-0.5 text-[13px] font-semibold leading-snug sm:mt-2 sm:text-[14px] ${sceneWhole(scene.id) ? PAIR_LABEL : ''}`}>{s.title}</span>
                    </button>
                  ))}
                </SceneCards>
              )}

              {step.kind === 'design' && step.styleGroup && baked && (
                <div>
                  {step.finishItems && <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-spruce-soft">Design</h2>}
                  <StyleChoices
                    scene={scene}
                    group={step.styleGroup}
                    width={baked.width}
                    height={baked.height}
                    activeId={state.styles[step.styleGroup.id] ?? ORIGINAL}
                    onPick={(optionId) => {
                      setCompare(false);
                      dispatch({ type: 'style', groupId: step.styleGroup!.id, optionId });
                      // A design without a colour step (a wired fence) keeps no colour
                      for (const itemId of skippedItems(APP, { ...state.styles, [step.styleGroup!.id]: optionId })) dispatch({ type: 'remove', itemId });
                    }}
                  />
                </div>
              )}

              {step.kind === 'texture' && (
                <TextureChoices
                  walls={step.itemIds.map((id) => scene.items.find((i) => i.id === id)!)}
                  assignments={state.assignments}
                  textures={textures}
                  target={textureTarget}
                  onTarget={clickItem}
                  onPick={(textureId) => {
                    setCompare(false);
                    dispatch({ type: 'texture', itemIds: texturedWith(state.assignments, textures, textureTarget!, together), textureId });
                  }}
                  onTextureAll={() => {
                    setCompare(false);
                    dispatch({ type: 'texture', itemIds: paintedWalls, textureId: textures[textureTarget!] ?? null });
                  }}
                  onBack={() => go(index - 1)}
                />
              )}

              {clicks && step.kind === 'design' && (
                <PaintByClick
                  items={step.finishItems!.map((id) => scene.items.find((i) => i.id === id)!)}
                  together={step.finish?.together}
                  materials={step.materials!}
                  assignments={state.assignments}
                  target={target}
                  inHand={inHand}
                  onTarget={clickItem}
                  onPick={(materialId) => {
                    setCompare(false);
                    if (materialId) setInHand(materialId);
                    if (!target) {
                      if (!materialId) setInHand(null);
                    } else if (materialId) dispatch({ type: 'assign', itemIds: paintedWith(state.assignments, target, step.finish?.together), materialId });
                    else for (const itemId of paintedWith(state.assignments, target, step.finish?.together)) dispatch({ type: 'remove', itemId });
                  }}
                  onPaintAll={(itemIds, materialId) => dispatch({ type: 'assign', itemIds, materialId })}
                />
              )}

              {!clicks && step.kind === 'design' && step.finishItems && step.materials && (
                <div>
                  {step.styleGroup && <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-spruce-soft">{step.finish?.label ?? 'Finish'}</h2>}
                  <FinishChoices
                    // A pictured scene offers only what the client pictured with the earlier steps' choices
                    materials={step.materials.filter((m) => pictureOffers(scene, step.finishItems!, m.id, state.assignments, earlierItems))}
                    activeId={stepMaterial(step, state.assignments)?.id ?? null}
                    onPick={(materialId) => {
                      setCompare(false);
                      if (materialId) {
                        dispatch({ type: 'assign', itemIds: step.finishItems!, materialId });
                        // …and a later step's choice with no picture alongside this one goes (Black
                        // posts: no White boards)
                        const next = { ...state.assignments, ...Object.fromEntries(step.finishItems!.map((id) => [id, materialId])) };
                        const fitted = fitPictures(scene, next, [...earlierItems, ...step.finishItems!]);
                        for (const itemId of Object.keys(next)) if (!(itemId in fitted)) dispatch({ type: 'remove', itemId });
                      } else {
                        for (const itemId of step.finishItems!) dispatch({ type: 'remove', itemId });
                      }
                    }}
                  />
                </div>
              )}

              {step.kind === 'length' && (
                <LengthChoices
                  design={design}
                  activeId={state.length ?? null}
                  onPick={(lengthId) => dispatch({ type: 'length', lengthId })}
                />
              )}

              {step.kind === 'summary' && (
                <SummaryStep
textures={textures}                   scene={scene}
                  steps={steps}
                  styles={state.styles}
                  assignments={state.assignments}
                  length={state.length}
                  renderUrl={renderUrl}
                  onEdit={go}
                  onReset={() => {
                    dispatch({ type: 'reset' });
                    setTarget(null);
                    setInHand(null);
                    go(0);
                  }}
                >
                  {APP.quoteForm && <QuoteForm contact={contact} onChange={setContact} {...quote} />}
                </SummaryStep>
              )}
            </div>
          </div>

          {/* Back / Next: fixed to the bottom on phones, the foot of the panel on wide screens */}
          <nav
            aria-label="Steps"
            className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur lg:static lg:rounded-b-2xl lg:bg-white/80 lg:px-6 lg:pb-5"
          >
            <div className="mx-auto flex max-w-[1600px] items-center gap-3">
              {step.kind !== 'summary' && (
                <p className="min-w-0 flex-1 truncate text-[13px] leading-tight text-spruce-soft">
                  {clicks ? (target ? `Painting: ${scene.items.find((i) => i.id === target)!.label}` : look ? 'Your design so far' : 'Click a wall in the picture') : step.kind === 'design' ? (look ? 'Your design so far' : 'Pick one, or skip with Next') : step.kind === 'length' ? (look ? 'Your design so far' : '') : ''}
                  {look && <span className="mt-0.5 block truncate text-[14px] font-medium text-spruce">{look}</span>}
                </p>
              )}
              <button
                type="button"
                data-testid="back"
                aria-label="Back"
                onClick={() => go(index - 1)}
                disabled={index === 0}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line bg-white text-spruce transition hover:border-spruce/40 disabled:opacity-35"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              {index < last && (
                <button
                  type="button"
                  data-testid="next"
                  onClick={() => go(index + 1)}
                  className="h-11 shrink-0 rounded-full bg-spruce px-7 text-sm font-semibold text-paper transition hover:bg-[#2a3a37]"
                >
                  {index === last - 1 ? 'See my design' : 'Next'}
                </button>
              )}
              {/* The last step's one action, where Next is on the others */}
              {step.kind === 'summary' && APP.quoteForm && (
                <button
                  type="submit"
                  form={QUOTE_FORM}
                  data-testid="quote"
                  className="h-11 min-w-0 flex-1 rounded-full bg-spruce px-6 text-sm font-semibold text-paper transition hover:bg-[#2a3a37]"
                >
                  Request a quote
                </button>
              )}
              {step.kind === 'summary' && !APP.quoteForm && (
                <a
                  href={quote.href}
                  data-testid="quote"
                  className="grid h-11 min-w-0 flex-1 place-items-center rounded-full bg-spruce px-6 text-sm font-semibold text-paper transition hover:bg-[#2a3a37]"
                >
                  Request a quote
                </a>
              )}
            </div>
          </nav>
        </div>
        </div>
      </main>
    </div>
  );
};

// The fencing's scene cards two to a row on every screen (the client's request); else the fitted grid
const SceneCards: React.FC<{ whole: boolean; count: number; children: React.ReactNode }> = ({ whole, count, children }) =>
  whole ? <PairGrid count={count}>{children}</PairGrid> : <FitGrid count={count}>{children}</FitGrid>;
