import { afterEach, describe, expect, it } from 'vitest';
import { Graphics, type Container, type Sprite } from 'pixi.js';
import { DEFENDERS } from '@game/content/defenders';
import { maturedFormOf } from '@game/content/maturation';
import { NAP_WAIT_SECONDS, TOWER_MAX_HP } from '@game/content/rules';
import { applyDefenderTuning, applyMaturationTuning, resetTuning } from '@game/content/tuning';
import { createSimState } from '@game/state';
import { addTower } from '@game/testing';
import type { MemoryTower, PhagocyteTower, SimState, Tower } from '@game/types';
import { Director } from '../acting/Director';
import { blankArt, shown, shownNames } from '../art/testing';
import { GROWTH_SECONDS } from '../effects';
import { Lettering } from '../figures/Lettering';
import type { Motion } from '../motion';
import { TowerLayer } from './TowerLayer';

/** A frame that advances nothing. Most of these assertions are about a still picture. */
const STILL = 0;

/** The layer and the director it takes its cue from, run together the way the board runs them. */
function stage() {
  const layer = new TowerLayer(blankArt());
  const director = new Director();
  return {
    layer,
    draw: (state: SimState, seconds = STILL, motion: Motion = 'full'): void => {
      director.observe(state, seconds, motion);
      layer.draw(state, director, seconds, motion);
    },
  };
}

function boardState(): SimState {
  return createSimState({
    caseId: 'forearm',
    immunity: { staph: 0, film: 0, virus: 0 },
    day: DEFENDERS.mem.unlock + 1,
    totalKills: 0,
  });
}

function memoryCell(xp: number, spotIndex = 0): MemoryTower {
  return { kind: 'mem', spotIndex, x: 70, y: 118, hp: TOWER_MAX_HP, stun: 0, nap: 0, matured: false, cooldown: 0, xp };
}

function phagocyte(spotIndex = 1): Tower {
  return {
    kind: 'phago', spotIndex, x: 206, y: 88, hp: TOWER_MAX_HP, stun: 0, nap: 0, matured: false,
    holdingEnemyId: null, digested: 0, rest: 0,
  };
}

/** Every label the layer is currently showing, in scene-graph order. */
function visibleLabels(layer: TowerLayer): string[] {
  const labels: string[] = [];
  const walk = (node: Container): void => {
    if (!node.visible) return;
    if (node instanceof Lettering) labels.push(node.said);
    for (const child of node.children) walk(child);
  };
  walk(layer.container);
  return labels;
}

describe('TowerLayer memory-cell label', () => {
  it('prints what the cell has learned, as the bonus it adds to every hit', () => {
    const state = boardState();
    const board = stage();
    const learned = DEFENDERS.mem.learn * 3;
    state.towers = [memoryCell(learned)];

    board.draw(state);

    expect(visibleLabels(board.layer)).toEqual([`+${String(Math.round(learned))}`]);
    board.layer.destroy();
  });

  it('says nothing until the cell has learned something', () => {
    const state = boardState();
    const board = stage();
    state.towers = [memoryCell(0)];

    board.draw(state);

    expect(visibleLabels(board.layer)).toEqual([]);
    board.layer.destroy();
  });

  it('updates the bonus as the cell learns', () => {
    const state = boardState();
    const board = stage();
    const cell = memoryCell(DEFENDERS.mem.learn);
    state.towers = [cell];

    board.draw(state);
    expect(visibleLabels(board.layer)).toEqual([`+${String(Math.round(DEFENDERS.mem.learn))}`]);

    cell.xp = DEFENDERS.mem.cap;
    board.draw(state);
    expect(visibleLabels(board.layer)).toEqual([`+${String(Math.round(DEFENDERS.mem.cap))}`]);
    board.layer.destroy();
  });

  it('is the only cell on the board that carries a number', () => {
    const state = boardState();
    const board = stage();
    state.towers = [memoryCell(DEFENDERS.mem.cap), phagocyte()];

    board.draw(state);

    expect(visibleLabels(board.layer)).toEqual([`+${String(Math.round(DEFENDERS.mem.cap))}`]);
    board.layer.destroy();
  });

  it('takes the label away with the cell it belonged to', () => {
    const state = boardState();
    const board = stage();
    state.towers = [memoryCell(DEFENDERS.mem.cap)];

    board.draw(state);
    expect(visibleLabels(board.layer)).toHaveLength(1);

    state.towers = [];
    board.draw(state);
    expect(visibleLabels(board.layer)).toEqual([]);
    board.layer.destroy();
  });
});

const CELL_X = 206;
const CELL_Y = 88;

function phagocyteGrown(matured: boolean): PhagocyteTower {
  return {
    kind: 'phago', spotIndex: 1, x: CELL_X, y: CELL_Y, hp: TOWER_MAX_HP, stun: 0, nap: 0, matured,
    holdingEnemyId: null, digested: 0, rest: 0,
  };
}

/** The ring a cell's reach is drawn as. It is the one thing in the layer drawn as a shape. */
function reachOf(layer: TowerLayer): Graphics {
  const found: Graphics[] = [];
  const walk = (node: Container): void => {
    if (node instanceof Graphics && node.visible) found.push(node);
    for (const child of node.children) walk(child);
  };
  walk(layer.container);
  const [reach, ...rest] = found;
  if (reach === undefined || rest.length > 0) throw new Error(`Expected one reach, drew ${String(found.length)}`);
  return reach;
}

/** Gold rings on show: one is the collar a grown cell keeps, a second is it arriving. */
function collars(layer: TowerLayer): number {
  return shownNames(layer.container).filter((name) => name === 'collar').length;
}

/** How big what a phagocyte has eaten is drawn, across. Nothing at all is nought. */
function belly(layer: TowerLayer): number {
  const mark = shown(layer.container).find((sprite: Sprite) => sprite.texture.label === 'phago-belly');
  return mark?.scale.x ?? 0;
}

function maturedRange(): number {
  const stats: Record<string, unknown> = { ...(maturedFormOf('phago')?.stats ?? {}) };
  const range = stats.range;
  if (typeof range !== 'number') {
    throw new Error('The macrophage no longer moves its range; this test needs rewriting');
  }
  return range;
}

describe('TowerLayer naps', () => {
  /** How large and how bright the z beside a cell is, or null when there is none. */
  const zed = (nap: number): { size: number; alpha: number } | null => {
    const board = stage();
    const state = { ...boardState(), phase: 'wave' as const, rules: ['allergy' as const] };
    state.towers = [{ ...memoryCell(0), nap }];
    board.draw(state);
    const mark = shown(board.layer.container).filter((sprite) => sprite.texture.label === 'zed').at(-1);
    const seen = mark === undefined ? null : { size: mark.scale.x, alpha: mark.alpha };
    board.layer.destroy();
    return seen;
  };

  it('grow a z back through the wait, and light it when a tap would work', () => {
    const [early, late, ready] = [zed(NAP_WAIT_SECONDS * 0.9), zed(NAP_WAIT_SECONDS * 0.1), zed(0)];
    if (early === null || late === null || ready === null) throw new Error('No z');
    expect(late.size).toBeGreaterThan(early.size);
    expect(ready.size).toBeGreaterThan(late.size);
    expect(ready.alpha).toBeGreaterThan(late.alpha);
  });
});

describe('TowerLayer matured cells', () => {
  it('gives a grown cell a collar the cell it grew from does not have', () => {
    const board = stage();
    const state = boardState();
    const cell = phagocyteGrown(false);
    state.towers = [cell];
    board.draw(state);
    expect(collars(board.layer)).toBe(0);

    cell.matured = true;
    board.draw(state);
    board.draw(state, GROWTH_SECONDS);
    expect(collars(board.layer)).toBe(1);
    board.layer.destroy();
  });

  /**
   * The flourish, and the three things that make it one rather than a permanent extra ring.
   *
   * It is driven by a change the simulation records once and then keeps — `matured` is true
   * forever after — so the layer keeps the clock and these assert the clock rather than the
   * picture: it starts when the cell grows, it ends on its own, and a board that arrives already
   * grown never plays it.
   */
  it('marks the moment a cell grows, and stops on its own', () => {
    const board = stage();
    const state = boardState();
    const cell = phagocyteGrown(false);
    state.towers = [cell];

    board.draw(state);
    cell.matured = true;
    board.draw(state);
    const flourishing = collars(board.layer);

    // Past the end of the effect in one frame: what is left is the ring the cell keeps.
    board.draw(state, GROWTH_SECONDS);
    expect(flourishing, 'the growth drew nothing extra on the frame it happened')
      .toBeGreaterThan(collars(board.layer));
    board.layer.destroy();
  });

  it('never plays the flourish for a cell that was already grown when the board appeared', () => {
    const board = stage();
    const state = boardState();
    state.towers = [phagocyteGrown(true)];
    board.draw(state);
    expect(collars(board.layer)).toBe(1);
    board.layer.destroy();
  });

  it('leaves the flourish out under reduced motion, and keeps the ring', () => {
    const board = stage();
    const state = boardState();
    const cell = phagocyteGrown(false);
    state.towers = [cell];

    board.draw(state, STILL, 'reduced');
    cell.matured = true;
    board.draw(state, STILL, 'reduced');
    expect(collars(board.layer)).toBe(1);
    board.layer.destroy();
  });
});

describe('TowerLayer reach', () => {
  afterEach(() => { resetTuning(); });

  it.each([false, true])('shows the reach the cell actually fights with (matured: %s)', (matured) => {
    const board = stage();
    const state = boardState();
    state.towers = [phagocyteGrown(matured)];
    board.draw(state);

    const range = matured ? maturedRange() : DEFENDERS.phago.range;
    expect(reachOf(board.layer).getLocalBounds().width).toBeCloseTo(range * 2, 6);
    expect(reachOf(board.layer).position).toMatchObject({ x: CELL_X, y: CELL_Y });
    board.layer.destroy();
  });

  /**
   * A tuning session is a loop: move a number, watch the board. A range the board does not redraw
   * breaks the loop silently — the ring keeps its old radius until something unrelated about the
   * cell changes, and the balancer trusts a picture that is out of date.
   */
  it('redraws when a plain cell\'s range is moved under it', () => {
    const board = stage();
    const state = boardState();
    state.towers = [phagocyteGrown(false)];
    board.draw(state);

    applyDefenderTuning('phago', { range: DEFENDERS.phago.range + 40 });
    board.draw(state);

    expect(reachOf(board.layer).getLocalBounds().width).toBeCloseTo(DEFENDERS.phago.range * 2, 6);
    board.layer.destroy();
  });

  it('redraws when a grown cell\'s range is moved under it', () => {
    const board = stage();
    const state = boardState();
    state.towers = [phagocyteGrown(true)];
    board.draw(state);

    applyMaturationTuning('phago', { range: maturedRange() + 40 });
    board.draw(state);

    expect(reachOf(board.layer).getLocalBounds().width).toBeCloseTo(maturedRange() * 2, 6);
    board.layer.destroy();
  });

  /** Sixty frames a second of rebuilt geometry is what this board cannot afford on a phone. */
  it('does not redraw while nothing about it changes, whatever the cell is doing', () => {
    const board = stage();
    const state = boardState();
    const cell = phagocyteGrown(false);
    state.towers = [cell];
    board.draw(state);
    const [drawn] = reachOf(board.layer).context.instructions;

    cell.digested = 20;
    cell.stun = 1;
    cell.hp -= 5;
    board.draw(state, 0.1);

    expect(reachOf(board.layer).context.instructions[0]).toBe(drawn);
    board.layer.destroy();
  });

  it('steps back once the fight is on', () => {
    const board = stage();
    const state = boardState();
    state.towers = [phagocyteGrown(false)];
    board.draw(state);
    const building = reachOf(board.layer).alpha;
    state.phase = 'wave';
    board.draw(state);
    expect(reachOf(board.layer).alpha).toBeLessThan(building);
    expect(reachOf(board.layer).alpha).toBeGreaterThan(0);
    board.layer.destroy();
  });
});

/** How full a phagocyte is, which is the whole of what decides when it stops working. */
describe('TowerLayer fullness', () => {
  function bellyAt(cell: Partial<PhagocyteTower>): number {
    const board = stage();
    const state = boardState();
    state.towers = [{ ...phagocyteGrown(false), ...cell }];
    board.draw(state);
    const size = belly(board.layer);
    board.layer.destroy();
    return size;
  }

  it('grows with what the cell has eaten, from nothing', () => {
    const { capacity } = DEFENDERS.phago;
    const sizes = [0, capacity / 4, capacity / 2, capacity].map((digested) => bellyAt({ digested }));
    expect(sizes[0]).toBe(0);
    sizes.slice(1).forEach((size, i) => { expect(size).toBeGreaterThan(sizes[i] ?? Number.NaN); });
  });

  /**
   * The bank is emptied the instant the long rest begins. Drawn as it is, a cell would look hungry
   * and refuse to eat; going down over the rest is what says when it will be back.
   */
  it('goes down over the rest rather than vanishing as it begins', () => {
    const { rest, capacity } = DEFENDERS.phago;
    expect(bellyAt({ rest })).toBe(bellyAt({ digested: capacity }));
    expect(bellyAt({ rest: rest / 2 })).toBeLessThan(bellyAt({ rest }));
  });

  it('does not mistake the pause between two bodies for the long rest', () => {
    expect(bellyAt({ rest: DEFENDERS.phago.gap })).toBe(0);
  });
});

describe('TowerLayer states', () => {
  it('puts stars round a stunned cell, and only while it is stunned', () => {
    const board = stage();
    const state = boardState();
    const cell = addTower(state, 'anti', 1, CELL_X, CELL_Y);
    board.draw(state);
    expect(shownNames(board.layer.container)).not.toContain('star');
    cell.stun = 1;
    board.draw(state);
    expect(shownNames(board.layer.container)).toContain('star');
    cell.stun = 0;
    board.draw(state);
    expect(shownNames(board.layer.container)).not.toContain('star');
    board.layer.destroy();
  });

  it('says a full cell is asleep, with or without motion', () => {
    for (const motion of ['full', 'reduced'] as const) {
      const board = stage();
      const state = boardState();
      state.towers = [{ ...phagocyteGrown(false), rest: DEFENDERS.phago.rest }];
      board.draw(state, 0.4, motion);
      expect(shownNames(board.layer.container)).toContain('zed');
      expect(shownNames(board.layer.container)).toContain('eye-sleep');
      board.layer.destroy();
    }
  });

  it('shows health only on a cell that has lost some', () => {
    const board = stage();
    const state = boardState();
    const cell = addTower(state, 'clot', 1, CELL_X, CELL_Y);
    board.draw(state);
    expect(shownNames(board.layer.container)).not.toContain('bar-fill');
    cell.hp /= 2;
    board.draw(state);
    expect(shownNames(board.layer.container)).toContain('bar-fill');
    board.layer.destroy();
  });

  /** Five spots, so five views. Selling one cell and building another may not leave its body behind. */
  it('shows the cell that is standing on a spot and not the one that was', () => {
    const board = stage();
    const state = boardState();
    addTower(state, 'anti', 1, CELL_X, CELL_Y);
    board.draw(state);
    state.towers = [];
    addTower(state, 'nk', 1, CELL_X, CELL_Y);
    board.draw(state);
    expect(shownNames(board.layer.container).filter((name) => name?.startsWith('cell-'))).toEqual(['cell-nk']);
    board.layer.destroy();
  });
});

describe('TowerLayer second wind', () => {
  it('lights every cell behind its body, and only when a break readied them', () => {
    const state = createSimState({
      caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: 10, totalKills: 0,
      heat: { seed: 1 },
    });
    const { heat } = state;
    if (heat === null) throw new Error('Expected a case played with a fever');
    state.towers = [memoryCell(0), phagocyte()];
    const { layer, draw } = stage();
    const rays = (): number => shownNames(layer.container).filter((name) => name === 'spark').length;
    draw(state);
    expect(rays()).toBe(0);

    heat.secondWinds += 1;
    draw(state);
    expect(rays()).toBe(state.towers.length);
    expect(shownNames(layer.container).indexOf('spark')).toBeLessThan(shownNames(layer.container).indexOf('cell-mem'));
  });
});
