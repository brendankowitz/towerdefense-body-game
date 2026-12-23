import { describe, expect, it } from 'vitest';
import { hashState } from '@game/hash';
import { createSimState } from '@game/state';
import { addEnemy, addTower, simFor } from '@game/testing';
import type { SimState } from '@game/types';
import { Director } from '../acting/Director';
import { blankArt, shown } from '../art/testing';
import { SPLAT_SECONDS } from '../effects';
import type { Motion } from '../motion';
import { SplatLayer } from './SplatLayer';

/** One frame at a plausible rate. Long enough to be visible, short enough to age slowly. */
const FRAME = 1 / 60;

/** The layer and the director it takes its cue from, run together the way the board runs them. */
function stage() {
  const layer = new SplatLayer(blankArt());
  const director = new Director();
  return {
    layer,
    director,
    draw: (state: SimState, seconds = FRAME, motion: Motion = 'full'): void => {
      director.observe(state, seconds, motion);
      layer.draw(state, director, seconds, motion);
    },
  };
}

function killAll(state: SimState): void {
  state.waveKills += state.enemies.length;
  state.enemies = [];
}

/** The middle of what is on show, which for a splash is where the germ stood. */
function centre(layer: SplatLayer): { x: number; y: number } {
  const ring = shown(layer.container).find((sprite) => sprite.texture.label === 'ring');
  if (ring === undefined) throw new Error('Nothing burst');
  return { x: ring.position.x, y: ring.position.y };
}

describe('SplatLayer', () => {
  it('splashes where a germ fell', () => {
    const state = simFor();
    const { layer, draw } = stage();
    addEnemy(state, 'staph', { x: 120, y: 80 });
    draw(state);
    expect(shown(layer.container)).toHaveLength(0);

    killAll(state);
    draw(state);

    expect(centre(layer)).toEqual({ x: 120, y: 80 });
    layer.destroy();
  });

  it.each(['kissOfDeath', 'contagion'] as const)('shows how far a tagged death reaches with %s', (mutation) => {
    const ringsAfter = (tag: number): number => {
      const state = createSimState({
        caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: 10, totalKills: 0,
        heat: { seed: 1, kept: [mutation] },
      });
      const { layer, draw } = stage();
      addEnemy(state, 'staph', { x: 120, y: 80, tag });
      draw(state);
      killAll(state);
      draw(state);
      return shown(layer.container).filter((sprite) => sprite.texture.label === 'ring').length;
    };
    expect(ringsAfter(5)).toBeGreaterThan(ringsAfter(0));
  });

  it('says nothing about a germ that got through', () => {
    const state = simFor();
    const { layer, draw } = stage();
    addEnemy(state, 'staph', { distance: state.path.total });
    draw(state);

    state.enemies = [];
    state.waveLeaks += 1;
    state.tissue -= 1;
    draw(state);

    expect(shown(layer.container)).toHaveLength(0);
    layer.destroy();
  });

  it('spreads and fades, and is then gone', () => {
    const state = simFor();
    const { layer, draw } = stage();
    addEnemy(state, 'staph', { x: 120, y: 80 });
    draw(state);
    killAll(state);
    draw(state);

    const spread = (): number => Math.max(...shown(layer.container)
      .map((sprite) => Math.hypot(sprite.position.x - 120, sprite.position.y - 80)));
    const strength = (): number => Math.max(...shown(layer.container).map((sprite) => sprite.alpha));
    const opening = { spread: spread(), strength: strength() };

    draw(state, SPLAT_SECONDS / 2);
    expect(spread()).toBeGreaterThan(opening.spread);
    expect(strength()).toBeLessThan(opening.strength);

    draw(state, SPLAT_SECONDS);
    expect(shown(layer.container)).toHaveLength(0);
    layer.destroy();
  });

  it('bursts nothing in the vessel when the germ went down a phagocyte', () => {
    const state = simFor();
    const { layer, draw } = stage();
    const cell = addTower(state, 'phago', 0, 100, 100);
    cell.holdingEnemyId = addEnemy(state, 'staph', { x: 160, y: 100 }).id;
    draw(state);

    killAll(state);
    cell.holdingEnemyId = null;
    draw(state);

    const crumbs = shown(layer.container);
    expect(crumbs.length).toBeGreaterThan(0);
    for (const crumb of crumbs) {
      const toCell = Math.hypot(crumb.position.x - cell.x, crumb.position.y - cell.y);
      const toGerm = Math.hypot(crumb.position.x - 160, crumb.position.y - 100);
      expect(toCell).toBeLessThan(toGerm);
    }
    layer.destroy();
  });

  it('draws nothing at all when the player has asked for less motion', () => {
    const state = simFor();
    const { layer, draw } = stage();
    addEnemy(state, 'staph', { x: 120, y: 80 });
    draw(state, FRAME, 'reduced');
    killAll(state);
    draw(state, FRAME, 'reduced');

    expect(shown(layer.container)).toHaveLength(0);
    layer.destroy();
  });

  /** A wave kills dozens. What it keeps has to settle at what is alive at once, not the body count. */
  it('reuses its sprites rather than building more for every kill', () => {
    const state = simFor();
    const { layer, draw } = stage();
    let afterFirst = 0;
    for (let i = 0; i < 30; i += 1) {
      addEnemy(state, 'staph', { x: 60, y: 40 });
      draw(state);
      killAll(state);
      draw(state);
      if (i === 0) afterFirst = layer.container.children.length;
      draw(state, SPLAT_SECONDS);
    }
    expect(layer.container.children.length).toBe(afterFirst);
    layer.destroy();
  });

  it('takes the last run\'s splashes off the board with the run', () => {
    const state = simFor();
    const { layer, draw } = stage();
    addEnemy(state, 'staph', { x: 60, y: 40 });
    draw(state);
    killAll(state);
    draw(state);
    expect(shown(layer.container).length).toBeGreaterThan(0);

    draw(simFor());
    expect(shown(layer.container)).toHaveLength(0);
    layer.destroy();
  });

  /** The simulation removed the germ exactly as it always did. Drawing it may put nothing back. */
  it('changes nothing about the simulation it is handed', () => {
    const state = simFor();
    const { layer, draw } = stage();
    addEnemy(state, 'staph', { x: 120, y: 80 });
    draw(state);
    killAll(state);
    const before = hashState(state);

    draw(state);
    draw(state);

    expect(hashState(state)).toBe(before);
    layer.destroy();
  });
});
