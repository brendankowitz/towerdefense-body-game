import { describe, expect, it } from 'vitest';
import type { Container } from 'pixi.js';
import { CASE_BY_ID } from '@game/content/cases';
import { DEFENDERS } from '@game/content/defenders';
import { PATHOGENS } from '@game/content/pathogens';
import { FEVER_SCALDS_FROM } from '@game/content/rules';
import { createSimState } from '@game/state';
import { step } from '@game/step';
import { addEnemy, addTower, addTowerOnPath, simFor } from '@game/testing';
import type { MutationId, PathogenKind, SimState } from '@game/types';
import { Director } from '../acting/Director';
import { SPREAD } from '../art/stencils';
import { blankArt, shown, shownNames } from '../art/testing';
import type { Motion } from '../motion';
import { EnemyLayer } from './EnemyLayer';
import { ShotLayer } from './ShotLayer';
import { SpotLayer } from './SpotLayer';
import { TetherLayer } from './TetherLayer';

/** The layers that show one moment between two characters, which only means anything together. */

const FRAME = 1 / 60;

function stage() {
  const art = blankArt();
  const director = new Director();
  const enemies = new EnemyLayer(art);
  const shots = new ShotLayer(art);
  const tethers = new TetherLayer(art);
  return {
    director, enemies, shots, tethers,
    draw: (state: SimState, motion: Motion = 'full', seconds = FRAME): void => {
      director.observe(state, seconds, motion);
      enemies.draw(state, director, seconds, motion);
      shots.draw(director, motion);
      tethers.draw(state, director);
    },
  };
}

/** A case played with a fever, and with this mutation already in the body. */
function keeping(mutation: MutationId) {
  const state = createSimState({
    caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: 10, totalKills: 0,
    heat: { seed: 1, kept: [mutation] },
  });
  const { heat } = state;
  if (heat === null) throw new Error('Expected a case played with a fever');
  return { state, heat };
}

function rootOf(layer: EnemyLayer): Container {
  const [root, ...rest] = layer.container.children.filter((child) => child.visible);
  if (root === undefined || rest.length > 0) throw new Error('Expected exactly one germ on show');
  return root;
}

describe('germs', () => {
  it.each(Object.keys(PATHOGENS) as PathogenKind[])('draws a %s as itself, with a face', (kind) => {
    const state = simFor();
    const board = stage();
    addEnemy(state, kind, { x: 100, y: 100 });
    board.draw(state);
    const names = shownNames(board.enemies.container);
    expect(names.filter((name) => name?.startsWith('germ-'))).toEqual([`germ-${kind}`]);
    expect(names.some((name) => name?.startsWith('eye-'))).toBe(true);
    expect(names.some((name) => name?.startsWith('mouth-'))).toBe(true);
  });

  it('sticks a tag on a marked germ and takes it off when the mark runs out', () => {
    const state = simFor();
    const board = stage();
    const enemy = addEnemy(state, 'staph', { x: 100, y: 100, tag: 1 });
    board.draw(state);
    expect(shownNames(board.enemies.container)).toContain('tag');
    enemy.tag = 0;
    board.draw(state);
    expect(shownNames(board.enemies.container)).not.toContain('tag');
  });

  it.each(['full', 'reduced'] as const)('boils a loose germ in a fever that scalds, with %s motion', (motion) => {
    const { state, heat } = keeping('boilingPoint');
    state.phase = 'wave';
    const board = stage();
    addEnemy(state, 'staph', { x: 100, y: 100 });
    heat.temperature = FEVER_SCALDS_FROM;
    board.draw(state, motion);
    const names = shownNames(board.enemies.container);
    expect(names).toContain('bubble');
    // Behind the body, so never over the face.
    expect(names.lastIndexOf('bubble')).toBeLessThan(names.indexOf('germ-staph'));

    heat.temperature = FEVER_SCALDS_FROM - 1;
    board.draw(state, motion);
    expect(shownNames(board.enemies.container)).not.toContain('bubble');
  });

  it('draws it closer to the mouth the more of it is gone', () => {
    const state = simFor();
    const board = stage();
    const cell = addTower(state, 'phago', 0, 100, 100);
    const enemy = addEnemy(state, 'staph', { x: 150, y: 100 });
    cell.holdingEnemyId = enemy.id;
    const settle = (): number => {
      for (let i = 0; i < 60; i += 1) board.draw(state);
      return Math.hypot(rootOf(board.enemies).x - cell.x, rootOf(board.enemies).y - cell.y);
    };
    const caught = settle();
    enemy.hp /= 2;
    const halfway = settle();
    enemy.hp = 0.01;
    expect(halfway).toBeLessThan(caught);
    expect(settle()).toBeLessThan(halfway);
  });

  /** Nothing is dragged about, so the bar has to say what the shrinking would have. */
  it('leaves a held germ where it is under reduced motion, and shows what is left of it', () => {
    const state = simFor();
    const board = stage();
    const cell = addTower(state, 'phago', 0, 100, 100);
    const enemy = addEnemy(state, 'staph', { x: 150, y: 100 });
    cell.holdingEnemyId = enemy.id;
    enemy.hp /= 2;
    for (let i = 0; i < 30; i += 1) board.draw(state, 'reduced');

    expect(rootOf(board.enemies).position).toMatchObject({ x: 150, y: 100 });
    expect(shownNames(board.enemies.container)).toContain('bar-fill');
    expect(shownNames(board.tethers.container)).toContain('draught');
  });
});

describe('what cells do to them', () => {
  it('breathes in only while there is something to breathe in', () => {
    const state = simFor();
    const board = stage();
    const cell = addTower(state, 'phago', 0, 100, 100);
    board.draw(state);
    expect(shown(board.tethers.container)).toHaveLength(0);

    cell.holdingEnemyId = addEnemy(state, 'staph', { x: 150, y: 100 }).id;
    board.draw(state);
    expect(shownNames(board.tethers.container)).toContain('draught');
  });

  it('ties a clot to what it is slowing', () => {
    const state = simFor();
    const board = stage();
    addTower(state, 'clot', 0, 100, 100);
    addEnemy(state, 'staph', { x: 130, y: 100 });
    addEnemy(state, 'staph', { x: 100 + DEFENDERS.clot.range * 2, y: 100 });
    board.draw(state);
    expect(shownNames(board.tethers.container)).toEqual(['fibrin']);
  });

  it('puts barbs on the strands of a clot that hurts what it slows', () => {
    const { state } = keeping('barbedClots');
    const board = stage();
    addTower(state, 'clot', 0, 100, 100);
    addEnemy(state, 'staph', { x: 130, y: 100 });
    board.draw(state);
    expect(new Set(shownNames(board.tethers.container))).toEqual(new Set(['fibrin', 'streak']));
  });

  it.each([
    ['anti', /^bolt-/], ['nk', /^laser$/], ['mem', /^scan$/],
  ] as const)('gives %s an attack of its own, with or without motion', (kind, looksLike) => {
    for (const motion of ['full', 'reduced'] as const) {
      const state = simFor();
      const board = stage();
      addTowerOnPath(state, kind, 100);
      addEnemy(state, 'film', { distance: 110, tag: kind === 'anti' ? 0 : 5 });
      board.draw(state, motion);
      expect(shown(board.shots.container)).toHaveLength(0);
      step(state, FRAME);
      board.draw(state, motion);
      expect(shownNames(board.shots.container).some((name) => looksLike.test(name ?? ''))).toBe(true);
    }
  });

  /** A player reads the ring for who was hit, so it may not promise a germ the burst never touched. */
  it('stops a sneeze exactly where the burst stopped', () => {
    const state = simFor();
    const board = stage();
    const cell = addTower(state, 'mast', 0, 100, 100);
    board.draw(state);
    cell.flash = 0.18;
    let widest = 0;
    let previous = 0;
    for (let i = 0; i < 60; i += 1) {
      board.draw(state);
      const ring = shown(board.shots.container).find((sprite) => sprite.texture.label === 'ring');
      if (ring === undefined) continue;
      const radius = ring.scale.x * SPREAD;
      expect(radius).toBeGreaterThanOrEqual(previous);
      previous = radius;
      widest = Math.max(widest, radius);
    }
    expect(widest).toBeLessThanOrEqual(DEFENDERS.mast.range);
    expect(widest).toBeGreaterThan(DEFENDERS.mast.range * 0.9);
  });
});

describe('SpotLayer', () => {
  const spots = CASE_BY_ID.forearm.spots.length;
  const sockets = (layer: SpotLayer): number => shownNames(layer.container).filter((name) => name === 'socket').length;

  it('marks every spot still free, and stops when one is taken', () => {
    const state = simFor();
    state.phase = 'build';
    const layer = new SpotLayer(blankArt(), 'forearm');
    layer.draw(state, 0);
    expect(sockets(layer)).toBe(spots);
    addTower(state, 'phago', 0);
    layer.draw(state, 0);
    expect(sockets(layer)).toBe(spots - 1);
  });

  it('dims them while nothing can be built', () => {
    const state = simFor();
    const layer = new SpotLayer(blankArt(), 'forearm');
    const strength = (): number => Math.max(...shown(layer.container).map((sprite) => sprite.alpha));
    state.phase = 'build';
    layer.draw(state, 0);
    const open = strength();
    state.phase = 'wave';
    layer.draw(state, 0);
    expect(strength()).toBeLessThan(open);
    expect(strength()).toBeGreaterThan(0);
  });
});
