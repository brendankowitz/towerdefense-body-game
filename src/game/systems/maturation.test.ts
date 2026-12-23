import { describe, expect, it } from 'vitest';
import { acquireHolds, runDefenders } from './damage';
import { resolveDeaths } from './deaths';
import { statsFor } from './stats';
import { hashState } from '../hash';
import { DEFENDERS } from '../content/defenders';
import { maturedFormOf } from '../content/maturation';
import { PATHOGENS } from '../content/pathogens';
import { STEP_SECONDS } from '../content/rules';
import { addEnemy, addTower, simFor } from '../testing';
import type { DefenderKind, SimState } from '../types';

/**
 * A grown cell has to fight differently, not just cost differently. Each case here runs the
 * same board twice — once as placed, once matured — and asserts the simulation moved by the
 * ratio content asked for. No magnitude is written down: change the numbers and these still
 * hold; stop honouring an override and they fail.
 */

/** Mirrors `step`'s two defender passes: acquisition first, then the action pass. */
function tick(state: SimState, dt: number): void {
  const held = new Set<number>();
  for (const tower of state.towers) {
    if (tower.kind === 'phago' && tower.holdingEnemyId !== null) held.add(tower.holdingEnemyId);
  }
  acquireHolds(state, held, new Set());
  runDefenders(state, dt, new Set());
}

/**
 * The value a kind's matured form gives a stat. Throws rather than skipping: an override that
 * quietly disappears would leave the case below passing while testing nothing.
 */
function override(kind: DefenderKind, field: string): number {
  const stats: Record<string, unknown> = { ...(maturedFormOf(kind)?.stats ?? {}) };
  const value = stats[field];
  if (typeof value !== 'number') {
    throw new Error(`${kind}'s matured form no longer moves ${field}; this test needs rewriting`);
  }
  return value;
}

describe('macrophage — a matured phagocyte', () => {
  it('bites harder, in proportion to the digest rate it was given', () => {
    const plain = simFor();
    addTower(plain, 'phago', 0, 0, 0);
    const plainPrey = addEnemy(plain, 'staph', { x: 10, y: 0 });

    const grown = simFor();
    addTower(grown, 'phago', 0, 0, 0, true);
    const grownPrey = addEnemy(grown, 'staph', { x: 10, y: 0 });

    tick(plain, STEP_SECONDS);
    tick(grown, STEP_SECONDS);

    const plainBite = PATHOGENS.staph.hp - plainPrey.hp;
    const grownBite = PATHOGENS.staph.hp - grownPrey.hp;

    expect(plainBite).toBeGreaterThan(0);
    expect(grownBite).toBeGreaterThan(plainBite);
    expect(grownBite / plainBite).toBeCloseTo(override('phago', 'dps') / DEFENDERS.phago.dps, 6);
  });

  it('reaches prey the cell it grew from cannot touch', () => {
    const reach = DEFENDERS.phago.range;
    const grownReach = override('phago', 'range');
    expect(grownReach).toBeGreaterThan(reach);
    const between = (reach + grownReach) / 2;

    const plain = simFor();
    const plainCell = addTower(plain, 'phago', 0, 0, 0);
    addEnemy(plain, 'staph', { x: between, y: 0 });

    const grown = simFor();
    const grownCell = addTower(grown, 'phago', 0, 0, 0, true);
    const prey = addEnemy(grown, 'staph', { x: between, y: 0 });

    acquireHolds(plain, new Set(), new Set());
    acquireHolds(grown, new Set(), new Set());

    expect(plainCell.holdingEnemyId).toBeNull();
    expect(grownCell.holdingEnemyId).toBe(prey.id);
  });

  /**
   * The whole of what growing one costs, and the reason the form is a trade at all. The pause is
   * charged once per *body*, so a stream of small ones pays it over and over where one heavy body
   * pays it once — which is what makes a macrophage the answer to a Resistant and the wrong answer
   * to a swarm. Read off the cell after a body that left it room, so it is the short pause under
   * test and not the long rest below.
   */
  it('pauses longer between bodies than the cell it grew from', () => {
    function pauseAfterBody(matured: boolean): number {
      const state = simFor();
      const cell = addTower(state, 'phago', 0, 0, 0, matured);
      const prey = addEnemy(state, 'staph', { x: 10, y: 0, hp: 0 });

      cell.holdingEnemyId = prey.id;
      resolveDeaths(state, new Set());
      return cell.rest;
    }

    expect(pauseAfterBody(false)).toBe(DEFENDERS.phago.gap);
    expect(pauseAfterBody(true)).toBe(override('phago', 'gap'));
    expect(pauseAfterBody(true)).toBeGreaterThan(pauseAfterBody(false));
  });

  it('is slower to come back once it is full, which is what it trades for the bite', () => {
    function restWhenFull(matured: boolean): number {
      const state = simFor();
      const cell = addTower(state, 'phago', 0, 0, 0, matured);
      const prey = addEnemy(state, 'staph', { x: 10, y: 0, hp: 0 });

      cell.digested = statsFor(cell).capacity;
      cell.holdingEnemyId = prey.id;
      resolveDeaths(state, new Set());
      return cell.rest;
    }

    const plainRest = restWhenFull(false);
    const grownRest = restWhenFull(true);

    expect(plainRest).toBe(DEFENDERS.phago.rest);
    expect(grownRest).toBe(override('phago', 'rest'));
    expect(grownRest).toBeGreaterThan(plainRest);
  });

  /**
   * The reason to grow one. Both cells are given the same load — everything the base can hold —
   * and only the base has to stop for it. Written as one load rather than two capacities so it
   * asserts the consequence a player feels, not the ratio the table happens to carry.
   */
  it('has room for a load that fills the cell it grew from', () => {
    function restAfterLoad(matured: boolean): number {
      const state = simFor();
      const cell = addTower(state, 'phago', 0, 0, 0, matured);
      const prey = addEnemy(state, 'staph', { x: 10, y: 0, hp: 0 });

      cell.digested = DEFENDERS.phago.capacity;
      cell.holdingEnemyId = prey.id;
      resolveDeaths(state, new Set());
      return cell.rest;
    }

    expect(override('phago', 'capacity')).toBeGreaterThan(DEFENDERS.phago.capacity);
    expect(restAfterLoad(false)).toBe(DEFENDERS.phago.rest);
    expect(restAfterLoad(true)).toBe(override('phago', 'gap'));
    // The point is which of the two pauses it takes, so they have to be different pauses.
    expect(override('phago', 'gap')).toBeLessThan(override('phago', 'rest'));
  });
});

describe('high-affinity antibody — a matured antibody', () => {
  it('lays a mark that lasts as long as the form says, and longer than the base one', () => {
    function markFor(matured: boolean): number {
      const state = simFor();
      addTower(state, 'anti', 0, 0, 0, matured);
      const enemy = addEnemy(state, 'staph', { x: 10, y: 0 });
      tick(state, STEP_SECONDS);
      return enemy.tag;
    }

    expect(markFor(false)).toBe(DEFENDERS.anti.tag);
    expect(markFor(true)).toBe(override('anti', 'tag'));
    expect(markFor(true)).toBeGreaterThan(markFor(false));
  });

  it('waits longer before it can mark again', () => {
    function cooldownFor(matured: boolean): number {
      const state = simFor();
      const cell = addTower(state, 'anti', 0, 0, 0, matured);
      addEnemy(state, 'staph', { x: 10, y: 0 });
      tick(state, STEP_SECONDS);
      return cell.cooldown;
    }

    expect(cooldownFor(false)).toBe(DEFENDERS.anti.rate);
    expect(cooldownFor(true)).toBe(override('anti', 'rate'));
    expect(cooldownFor(true)).toBeGreaterThan(cooldownFor(false));
  });

  /**
   * The defect this form was rebuilt around. Reach used to be what it paid with, and reach is the
   * one stat the geometry cannot absorb — the grown cell stood on build spots it could no longer
   * mark anything from at all. `content.invariants.test.ts` states that as a rule over the real
   * board geometry; this is the same rule as behaviour, at the base form's own edge, so it holds
   * whatever either range becomes.
   */
  it('marks everything the cell it grew from could reach, so growing never costs it a spot', () => {
    function marksAt(matured: boolean, x: number): boolean {
      const state = simFor();
      addTower(state, 'anti', 0, 0, 0, matured);
      const target = addEnemy(state, 'staph', { x, y: 0 });
      tick(state, STEP_SECONDS);
      return target.tag > 0;
    }

    const SAMPLES = 10;
    let reached = 0;
    for (let sample = 1; sample <= SAMPLES; sample += 1) {
      const x = (DEFENDERS.anti.range * sample) / SAMPLES;
      if (!marksAt(false, x)) continue;
      reached += 1;
      expect(
        marksAt(true, x),
        `a grown antibody cannot mark at ${x.toFixed(1)}, and the cell it grew from can`,
      ).toBe(true);
    }
    expect(reached, 'the base antibody marked nothing anywhere, so this asserted nothing').toBe(SAMPLES);
  });
});

describe.each(['nk', 'mast', 'mem'] as const)('a grown %s cell', (kind) => {
  /** Damage of one blow on a body too big to finish, and the wait after it. */
  function blow(matured: boolean): { readonly hurt: number; readonly wait: number } {
    const state = simFor();
    const cell = addTower(state, kind, 0, 0, 0, matured);
    const target = addEnemy(state, 'staph', { x: 10, y: 0, hp: 10_000 });
    tick(state, STEP_SECONDS);
    return { hurt: 10_000 - target.hp, wait: 'cooldown' in cell ? cell.cooldown : 0 };
  }

  it('hits harder and waits longer, and does more over time for it', () => {
    const [plain, grown] = [blow(false), blow(true)];
    expect(plain.hurt).toBeGreaterThan(0);
    expect(grown.hurt).toBeGreaterThan(plain.hurt);
    expect(grown.wait).toBeGreaterThan(plain.wait);
    expect(grown.hurt / grown.wait).toBeGreaterThan(plain.hurt / plain.wait);
  });

  it('costs more than the cell it grew from, so it comes after a full board', () => {
    expect(maturedFormOf(kind)?.cost).toBeGreaterThan(DEFENDERS[kind].cost);
  });
});

describe('the run hash', () => {
  it('tells a grown cell apart from the cell it grew from', () => {
    const plain = simFor();
    addTower(plain, 'phago', 0, 0, 0);

    const grown = simFor();
    addTower(grown, 'phago', 0, 0, 0, true);

    expect(hashState(grown)).not.toBe(hashState(plain));
  });
});
