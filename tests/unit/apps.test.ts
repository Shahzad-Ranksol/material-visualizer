import { describe, expect, it } from 'vitest';
import { APPS, appFor } from '../../apps/registry';
import { SCENES } from '../../scenes/scenes';
import { BAKED } from '../../scenes/baked';
import { optionsFor, STYLE_GROUPS } from '../../scenes/styles';
import { frontChoices, liveAssignments, lookLabel, skippedItems, stepItems, stepOfItem, wizardSteps } from '../../components/configurator/wizard';
import { formatPrice, fromPerMetre, lengthById, pricedDesign, priceFor } from '../../components/configurator/pricing';

const sceneOf = (id: string) => SCENES.find((s) => s.id === id)!;
const steps = (appId: keyof typeof APPS) => {
  const scene = sceneOf(APPS[appId].sceneIds[0]);
  return wizardSteps(APPS[appId], scene, (i) => !!BAKED[scene.id]?.items[i]);
};

describe('apps', () => {
  it('picks the app by id and refuses unknown ones', () => {
    expect(appFor(undefined).id).toBe('kitchen');
    expect(appFor('fencing').id).toBe('fencing');
    expect(() => appFor('garage')).toThrow(/Unknown VITE_APP/);
  });

  it('every step names style groups and items of the app’s own scenes, and every item has a step', () => {
    for (const app of Object.values(APPS)) {
      const scenes = app.sceneIds.map((id) => SCENES.find((s) => s.id === id)).filter((s): s is (typeof SCENES)[number] => !!s);
      if (!scenes.length) continue; // not delivered yet (the bathroom)
      for (const step of app.steps) {
        if (step.style) expect(STYLE_GROUPS.some((g) => g.id === step.style && app.sceneIds.includes(g.sceneId)), `${app.id}/${step.id}`).toBe(true);
        for (const id of step.finish?.itemIds ?? []) expect(scenes.some((s) => s.items.some((i) => i.id === id)), `${app.id}/${step.id}/${id}`).toBe(true);
      }
      // Every item can be reached from some step (a click on it jumps there), but those left as shown
      for (const scene of scenes) {
        const ws = wizardSteps(app, scene, () => true);
        // (an item whose steps are all left out on this scene, the farm fences', stays as drawn)
        const leftOut = (id: string) => app.steps.filter((st) => st.finish?.itemIds.includes(id)).every((st) => st.skipScenes?.includes(scene.id));
        for (const item of scene.items) if (!app.fixedItems?.includes(item.id) && !leftOut(item.id)) expect(stepOfItem(ws, item.id), `${app.id}/${scene.id}/${item.id}`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('fencing asks design, colour and length; the herringbone has no colour step', () => {
    const scene = sceneOf('fencing');
    const all = () => true;
    // The designs are only offered once generated; the colour and length steps are there regardless
    expect(wizardSteps(APPS.fencing, scene, all).map((s) => s.id)).toEqual(expect.arrayContaining(['colour', 'length', 'summary']));
    const ws = wizardSteps(APPS.fencing, scene, all, 1, { fence: 'wired' });
    const colour = ws.find((s) => s.id === 'colour');
    expect(colour?.kind === 'design' && colour.finishItems).toEqual(['left-fence', 'right-fence']);
    expect(colour?.kind === 'design' && colour.materials?.map((m) => m.name)).toEqual(['White', 'Black', 'Western Red Cedar']);
    expect(ws.find((s) => s.id === 'length')?.kind).toBe('length');
    // Herringbone (one colourway): no colour step, and any colour chosen before is dropped
    const herringbone = wizardSteps(APPS.fencing, scene, all, 1, { fence: 'herringbone' });
    expect(herringbone.some((s) => s.id === 'colour')).toBe(false);
    expect(herringbone.slice(-2).map((s) => s.id)).toEqual(['length', 'summary']);
    expect(skippedItems(APPS.fencing, { fence: 'herringbone' })).toEqual(['left-fence', 'right-fence']);
    expect(liveAssignments(APPS.fencing, { fence: 'herringbone' }, { 'left-fence': 'fen-white' })).toEqual({});
    expect(liveAssignments(APPS.fencing, { fence: 'wired' }, { 'left-fence': 'fen-white' })).toEqual({ 'left-fence': 'fen-white' });
  });

  it("the privacy fence asks its posts, then its boards: only the combinations the client pictured", () => {
    const garden = sceneOf('fencing-garden');
    const ws = wizardSteps(APPS.fencing, garden, (i) => !!BAKED[garden.id]?.items[i], 2);
    expect(ws.map((s) => s.id)).toEqual(['scene', 'fence-style', 'posts', 'boards', 'length', 'summary']);
    expect(ws[0].title).toBe('Choose your fence');
    const materials = (id: string) => {
      const s = ws.find((w) => w.id === id);
      return s?.kind === 'design' ? (s.materials ?? []).map((m) => m.id) : [];
    };
    // No cedar posts; the front garden's colours step has no espresso
    expect(materials('posts').sort()).toEqual(['fen-black', 'fen-espresso', 'fen-white']);
    expect(materials('boards').sort()).toEqual(['fen-black', 'fen-cedar', 'fen-espresso', 'fen-white']);
    const front = wizardSteps(APPS.fencing, sceneOf('fencing'), () => true, 2);
    expect(front.map((s) => s.id)).not.toContain('posts');
    expect(front.find((s) => s.id === 'colour')?.kind === 'design' && (front.find((s) => s.id === 'colour') as { materials: { id: string }[] }).materials.map((m) => m.id)).not.toContain('fen-espresso');
    // The look names what each finish is on; priced as one design under the scene's id
    expect(lookLabel(ws, {}, { posts: 'fen-white', boards: 'fen-black' })).toBe('White posts · Black boards');
    expect(pricedDesign(APPS.fencing, {}, 'fencing-garden')).toBe('fencing-garden');
    expect(pricedDesign(APPS.fencing, { fence: 'wired' }, 'fencing')).toBe('wired');
    for (const l of APPS.fencing.pricing!.lengths) expect(priceFor(APPS.fencing, 'fencing-garden', l.id)).toBeGreaterThan(0);
  });

  it("the back garden's other designs ask one colour each, in the four the client pictured, each priced", () => {
    const ALL = ['fen-black', 'fen-cedar', 'fen-espresso', 'fen-white'];
    for (const [id, step] of [['fencing-slat', 'fence-colour'], ['fencing-mesh', 'mesh-posts'], ['fencing-trellis', 'fence-colour'], ['fencing-rustic', 'fence-colour'], ...['fencing-patio', 'fencing-patio-vertical', 'fencing-patio-wall', 'fencing-patio-louvre'].map((i) => [i, 'fence-colour'])]) {
      const scene = sceneOf(id);
      expect(APPS.fencing.sceneIds).toContain(id);
      const ws = wizardSteps(APPS.fencing, scene, (i) => !!BAKED[scene.id]?.items[i], APPS.fencing.sceneIds.length);
      expect(ws.map((s) => s.id), id).toEqual(['scene', 'fence-style', step, 'length', 'summary']);
      const s = ws[2];
      expect(s.kind === 'design' ? (s.materials ?? []).map((m) => m.id).sort() : [], id).toEqual(ALL);
      expect(pricedDesign(APPS.fencing, {}, id)).toBe(id);
      for (const l of APPS.fencing.pricing!.lengths) expect(priceFor(APPS.fencing, id, l.id), `${id}/${l.id}`).toBeGreaterThan(0);
    }
    // The farm fences: no colour step (the client's request), straight from the design to the length
    for (const id of ['fencing-farm-board', 'fencing-farm-wire', 'fencing-farm-rail', 'fencing-farm-cross', 'fencing-farm-vinyl', 'fencing-farm-split', 'fencing-farm-four']) {
      const scene = sceneOf(id);
      expect(wizardSteps(APPS.fencing, scene, (i) => !!BAKED[scene.id]?.items[i], APPS.fencing.sceneIds.length).map((s) => s.id), id).toEqual(['scene', 'fence-style', 'length', 'summary']);
      for (const l of APPS.fencing.pricing!.lengths) expect(priceFor(APPS.fencing, id, l.id), `${id}/${l.id}`).toBeGreaterThan(0);
    }
    // The privacy fence and the front garden don't get these steps
    expect(wizardSteps(APPS.fencing, sceneOf('fencing-garden'), () => true, 6).map((s) => s.id)).not.toContain('fence-colour');
    expect(wizardSteps(APPS.fencing, sceneOf('fencing'), () => true, 6).map((s) => s.id)).not.toContain('mesh-posts');
  });

  it('the front page offers the front garden and the privacy fence; the privacy fence its six designs next', () => {
    const front = frontChoices(APPS.fencing);
    expect(front.map((c) => c.title)).toEqual(['Front garden fence', 'Privacy fence', 'Patio fence', 'Farm fence']);
    expect(front[1].sceneId).toBe('fencing-garden');
    expect(front.slice(1).map((c) => c.sceneIds.length)).toEqual([5, 4, 7]);
    const pick = wizardSteps(APPS.fencing, sceneOf('fencing-mesh'), () => true, APPS.fencing.sceneIds.length)[1];
    expect(pick.id).toBe('fence-style');
    expect(pick.title).toBe('Pick your fence');
    expect(pick.kind === 'scene' && pick.choices.map((c) => c.title)).toEqual(['Privacy fence', 'Vertical fence', 'Mesh panel fence', 'Square fence', 'Rustic pole fence']);
    // The patio's and the farm's designs, in their own "Pick your fence"
    const patio = wizardSteps(APPS.fencing, sceneOf('fencing-patio-wall'), () => true, APPS.fencing.sceneIds.length)[1];
    expect(patio.kind === 'scene' && patio.choices.map((c) => c.title)).toEqual(['Horizontal screen', 'Vertical slat screen', 'Solid board wall', 'Louvre screen']);
    const farm = wizardSteps(APPS.fencing, sceneOf('fencing-farm-split'), () => true, APPS.fencing.sceneIds.length)[1];
    expect(farm.kind === 'scene' && farm.choices.map((c) => c.sceneId)).toEqual(['fencing-farm-board', 'fencing-farm-wire', 'fencing-farm-rail', 'fencing-farm-cross', 'fencing-farm-vinyl', 'fencing-farm-split', 'fencing-farm-four']);
    // The front garden has no such step (its designs are its own "Pick your fence")
    expect(wizardSteps(APPS.fencing, sceneOf('fencing'), () => true, APPS.fencing.sceneIds.length).map((s) => s.id)).not.toContain('fence-style');
    // The kitchens: one card per layout, no groups
    expect(frontChoices(APPS.kitchen).map((c) => c.sceneId)).toEqual(APPS.kitchen.sceneIds);
  });

  it('prices every fence design over every length', () => {
    const pricing = APPS.fencing.pricing!;
    const fence = STYLE_GROUPS.find((g) => g.id === pricing.styleGroup)!;
    for (const design of ['original', ...optionsFor(fence.id).map((o) => o.id)])
      for (const l of pricing.lengths) expect(priceFor(APPS.fencing, design, l.id), `${design}/${l.id}`).toBeGreaterThan(0);
    expect(pricedDesign(APPS.fencing, {})).toBe('original');
    expect(pricedDesign(APPS.fencing, { fence: 'wired' })).toBe('wired');
    // From the cheaper rate per metre (1000 m), formatted in pounds
    expect(fromPerMetre(APPS.fencing, 'original')).toBe(92);
    expect(formatPrice(APPS.fencing, 6500)).toBe('$6,500');
    expect(formatPrice(APPS.fencing, 40.5, true)).toBe('$40.50');
    expect(lengthById(APPS.fencing, '1000m')?.metres).toBe(1000);
    expect(lengthById(APPS.fencing, 'nope')).toBeNull();
    // The kitchen sells no lengths: no length step
    expect(wizardSteps(APPS.kitchen, sceneOf('kitchen'), () => true).some((s) => s.kind === 'length')).toBe(false);
  });

  it('kitchen asks design and finish, ending on the summary; each layout has its own steps', () => {
    const ws = steps('kitchen');
    // No splashback or floor step (the client keeps them as shown)
    expect(ws.map((s) => s.id)).toEqual(['doors', 'colour', 'worktop', 'summary']);
    // The Modern kitchen has no generated door styles yet, and oak panels the others lack
    const modern = sceneOf('kitchen-modern');
    expect(wizardSteps(APPS.kitchen, modern, (i) => !!BAKED[modern.id]?.items[i], 3).map((s) => s.id)).toEqual(['scene', 'colour', 'panels', 'worktop', 'summary']);
    expect(stepItems(ws[1])).toContain('island');
    expect(stepOfItem(ws, 'worktop')).toBe(2);
    expect(lookLabel(ws, { 'kitchen-doors': 'slab' }, { island: 'kit-navy-lacquer', 'wall-cabinets': 'kit-navy-lacquer', 'tall-units': 'kit-navy-lacquer', canopy: 'kit-navy-lacquer', 'base-cabinets': 'kit-navy-lacquer' })).toBe('Slab · Midnight Navy');
  });

  it('the kitchen colour step offers the same paints on all three layouts, and no woods', () => {
    const offered = APPS.kitchen.sceneIds.map((id) => {
      const scene = sceneOf(id);
      const colour = wizardSteps(APPS.kitchen, scene, (i) => !!BAKED[scene.id]?.items[i], 3).find((s) => s.id === 'colour');
      return colour?.kind === 'design' ? (colour.materials ?? []).map((m) => m.id) : [];
    });
    expect(offered[0].length).toBeGreaterThan(10);
    for (const ids of offered) expect(ids).toEqual(offered[0]);
    expect(offered[0].some((id) => /walnut|oak/.test(id))).toBe(false);
  });

  it('names a finish used on two steps once', () => {
    const modern = sceneOf('kitchen-modern');
    const ws = wizardSteps(APPS.kitchen, modern, () => true, 3);
    const all = Object.fromEntries(modern.items.filter((i) => i.role === 'front').map((i) => [i.id, 'kit-burgundy']));
    expect(lookLabel(ws, {}, all)).toBe('Burgundy');
  });

  it('drops a step with nothing to choose', () => {
    const scene = sceneOf('kitchen');
    const ws = wizardSteps(APPS.kitchen, scene, (i) => i !== 'floor');
    expect(ws.some((s) => s.id === 'floor')).toBe(false);
  });
});
