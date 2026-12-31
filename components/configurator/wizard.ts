import type { AppConfig, DesignStep, SceneGroup } from '../../apps/types';
import { materialById, materialsFor } from '../../scenes/materials';
import { optionsFor, ORIGINAL, STYLE_GROUPS } from '../../scenes/styles';
import { SCENES } from '../../scenes/scenes';
import { Scene, SceneCategory, StyleBake } from '../../scenes/types';
import { styleBake } from '../../scenes/stylesBaked';
import { lengthOptions } from './pricing';

// The wizard's steps for one scene: the app's design steps, each trimmed to what this scene can
// really show (styles generated and baked for every item of their group, finishes for items that
// are baked), then the summary. A step left with nothing to choose is dropped. Pure, unit-tested.

export interface ReadyStep extends DesignStep {
  // The style group, when its scene has at least one ready design
  styleGroup?: (typeof STYLE_GROUPS)[number];
  // The finish's baked items and the materials that fit all of them
  finishItems?: string[];
  materials?: ReturnType<typeof materialsFor>;
}

export type WizardStep =
  | ({ kind: 'design' } & ReadyStep)
  // Which scene: the app's scenes and groups ('scene'), or one of a group's scenes (its own id)
  | { kind: 'scene'; id: string; title: string; hint: string; choices: SceneOption[] }
  // How much to order, priced for the chosen design (fencing)
  | { kind: 'length'; id: string; title: string; hint: string }
  // A texture for each painted wall (the paint app); `itemIds`: the walls that can have one
  | { kind: 'texture'; id: string; title: string; hint: string; itemIds: string[] }
  | { kind: 'summary'; id: 'summary'; title: string; hint: string };

/** Whether a step is left out for the designs chosen (no colour for a wired fence). */
export const isSkipped = (step: DesignStep, styles: Record<string, string>) => !!step.skipIf && step.skipIf.options.includes(styles[step.skipIf.style] ?? '');

/** The items only skipped steps change: their finishes are dropped (a wired fence keeps no colour). */
export const skippedItems = (app: AppConfig, styles: Record<string, string>): string[] => {
  const live = new Set(app.steps.filter((s) => !isSkipped(s, styles)).flatMap((s) => s.finish?.itemIds ?? []));
  return [...new Set(app.steps.filter((s) => isSkipped(s, styles)).flatMap((s) => s.finish?.itemIds ?? []))].filter((id) => !live.has(id));
};

/** The finishes that apply under the chosen designs: those of skipped steps' items left out. */
export const liveAssignments = (app: AppConfig, styles: Record<string, string>, assignments: Record<string, string>) => {
  const skipped = skippedItems(app, styles);
  return skipped.length ? Object.fromEntries(Object.entries(assignments).filter(([id]) => !skipped.includes(id))) : assignments;
};

/** The items a colour for `itemId` goes on: it, and the one painted together with it while both are alike. */
export const paintedWith = (assignments: Record<string, string>, itemId: string, together: Record<string, string> = {}): string[] => {
  const other = together[itemId];
  return other && assignments[other] === assignments[itemId] ? [itemId, other] : [itemId];
};

/** The painted walls a texture for `itemId` goes on: it, and the one painted with it while both look the same. */
export const texturedWith = (assignments: Record<string, string>, textures: Record<string, string>, itemId: string, together: Record<string, string> = {}): string[] =>
  paintedWith(assignments, itemId, together).filter((id) => textures[id] === textures[itemId]);

/** The look after a click on an item of an `each` step: a bare one takes the colour in hand; a painted one keeps its own. */
export const paintClicked = (assignments: Record<string, string>, itemId: string, inHand: string | null, together?: Record<string, string>): Record<string, string> =>
  inHand && !assignments[itemId] ? { ...assignments, ...Object.fromEntries(paintedWith(assignments, itemId, together).map((id) => [id, inHand])) } : assignments;

/** A group's ready styles: generated, and baked for every item of the group. */
export const readyStyles = (sceneId: string, groupId: string) => {
  const group = STYLE_GROUPS.find((g) => g.id === groupId && g.sceneId === sceneId);
  if (!group) return [];
  return optionsFor(group.id)
    .map((option) => ({ option, bake: styleBake(sceneId, group.id, option.id) }))
    .filter((s): s is { option: (typeof s)['option']; bake: StyleBake } => !!s.bake && group.itemIds.every((id) => s.bake!.items[id]));
};

/** A card in a scene choice: one scene, or a group of them (opened on its first). */
export interface SceneOption {
  id: string;
  title: string;
  thumbnail: string;
  // The scene it opens, and every scene it stands for (the card is chosen while any is shown)
  sceneId: SceneCategory;
  sceneIds: SceneCategory[];
}

const sceneOption = (id: SceneCategory): SceneOption | null => {
  const s = SCENES.find((x) => x.id === id);
  return s ? { id: s.id, title: s.title, thumbnail: s.thumbnail, sceneId: s.id, sceneIds: [s.id] } : null;
};

/** The group a scene is chosen in, if any. */
export const groupOf = (app: AppConfig, sceneId: string): SceneGroup | undefined => app.sceneChoice?.groups?.find((g) => g.sceneIds.includes(sceneId as SceneCategory));

/** The front page's cards and the first step's: each scene of the app, a group as one card where its first scene stands. */
export const frontChoices = (app: AppConfig): SceneOption[] =>
  app.sceneIds.flatMap((id): SceneOption[] => {
    const group = groupOf(app, id);
    if (!group) return [sceneOption(id)].filter((o): o is SceneOption => !!o);
    if (group.sceneIds.find((g) => app.sceneIds.includes(g)) !== id) return [];
    const scenes = group.sceneIds.filter((g) => app.sceneIds.includes(g)).map(sceneOption).filter((o): o is SceneOption => !!o);
    return scenes.length ? [{ id: group.id, title: group.title, thumbnail: scenes[0].thumbnail, sceneId: scenes[0].sceneId, sceneIds: scenes.map((s) => s.sceneId) }] : [];
  });

/** How an app with several scenes asks which one (the kitchens: their layout). */
export const sceneChoice = (app: AppConfig) => app.sceneChoice ?? { title: 'Choose your layout', hint: 'Pick the one closest to yours. We measure properly on the visit.' };

export const wizardSteps = (app: AppConfig, scene: Scene, isBaked: (itemId: string) => boolean, sceneCount = 1, styles: Record<string, string> = {}): WizardStep[] => {
  const steps: WizardStep[] = [];
  if (sceneCount > 1) {
    const { title, hint } = sceneChoice(app);
    steps.push({ kind: 'scene', id: 'scene', title, hint, choices: frontChoices(app) });
    // A scene of a group: which of the group's scenes, next
    const group = groupOf(app, scene.id);
    if (group) {
      const choices = group.sceneIds.filter((id) => app.sceneIds.includes(id)).map(sceneOption).filter((o): o is SceneOption => !!o);
      steps.push({ kind: 'scene', id: group.step.id, title: group.step.title, hint: group.step.hint, choices });
    }
  }
  for (const step of app.steps) {
    if (isSkipped(step, styles) || step.skipScenes?.includes(scene.id)) continue;
    if (step.length) {
      if (lengthOptions(app).length) steps.push({ kind: 'length', id: step.id, title: step.title, hint: step.hint });
      continue;
    }
    if (step.texture) {
      const paintable = steps.flatMap((s) => (s.kind === 'design' && s.finish?.each ? (s.finishItems ?? []) : []));
      const itemIds = paintable.filter((id) => scene.items.find((i) => i.id === id)?.role === 'wall');
      if (itemIds.length) steps.push({ kind: 'texture', id: step.id, title: step.title, hint: step.hint, itemIds });
      continue;
    }
    const ready: ReadyStep = { ...step };
    if (step.style && readyStyles(scene.id, step.style).length) ready.styleGroup = STYLE_GROUPS.find((g) => g.id === step.style && g.sceneId === scene.id);
    if (step.finish) {
      const items = scene.items.filter((i) => step.finish!.itemIds.includes(i.id) && isBaked(i.id));
      // Each with its own row and button: in the step's order (the fireplace after its wall)
      if (step.finish.each) items.sort((a, b) => step.finish!.itemIds.indexOf(a.id) - step.finish!.itemIds.indexOf(b.id));
      const materials = materialsFor(scene.collection ?? scene.id, [...new Set(items.map((i) => i.role))]).filter((m) => !step.finish!.exclude?.includes(m.category) && !step.finish!.exclude?.includes(m.id));
      if (items.length && materials.length) Object.assign(ready, { finishItems: items.map((i) => i.id), materials });
    }
    if (ready.styleGroup || ready.finishItems) steps.push({ kind: 'design', ...ready });
  }
  steps.push({ kind: 'summary', id: 'summary', title: 'Your design', hint: app.quoteForm ? 'Add your details and ask us for a quote.' : 'Download it, or ask us for a quote.' });
  return steps;
};

/** The finish chosen for a step: the one its items share, else null (none yet, or mixed). */
export const stepMaterial = (step: ReadyStep, assignments: Record<string, string>) => {
  const ids = new Set((step.finishItems ?? []).map((i) => assignments[i]));
  return ids.size === 1 ? (materialById([...ids][0] ?? '') ?? null) : null;
};

/** The style chosen for a step, as its label (absent = as designed). */
export const stepStyle = (step: ReadyStep, styles: Record<string, string>) => {
  const id = step.styleGroup && styles[step.styleGroup.id];
  return id && id !== ORIGINAL ? (optionsFor(step.styleGroup!.id).find((o) => o.id === id) ?? null) : null;
};

/** The few words on the preview: each step's chosen design and finish ("Slab · Midnight Navy · Thick stone"). */
export const lookLabel = (steps: WizardStep[], styles: Record<string, string>, assignments: Record<string, string>, max = 3): string => {
  const parts: string[] = [];
  for (const s of steps) {
    if (s.kind !== 'design') continue;
    const style = stepStyle(s, styles);
    if (style) parts.push(style.label);
    const materials = s.finish?.each ? (s.finishItems ?? []).map((i) => materialById(assignments[i] ?? '')) : [stepMaterial(s, assignments)];
    for (const material of materials) if (material) parts.push(`${material.name.replace(/ (Lacquer|Veneer)$/, '')}${s.finish?.noun ? ` ${s.finish.noun}` : ''}`);
  }
  // The same finish on two steps (doors and panels both Burgundy) is named once
  return [...new Set(parts)].slice(0, max).join(' · ');
};

/** The step that changes an item (a click on the picture jumps there). */
export const stepOfItem = (steps: WizardStep[], itemId: string): number =>
  steps.findIndex((s) => s.kind === 'design' && (s.finishItems?.includes(itemId) || s.styleGroup?.itemIds.includes(itemId)));

/** The items a step changes, outlined while it is open. */
export const stepItems = (step: WizardStep | undefined): string[] =>
  step?.kind === 'design' ? [...new Set([...(step.styleGroup?.itemIds ?? []), ...(step.finishItems ?? [])])] : [];
