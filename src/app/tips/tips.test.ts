import { describe, expect, it } from 'vitest';
import { breakFever, placeDefender, selectDefender, startWave } from '@game/commands';
import { DEFENDERS } from '@game/content/defenders';
import { createFreshProfile } from '@game/progression';
import { createSimState } from '@game/state';
import { addEnemy } from '@game/testing';
import type { SimState } from '@game/types';
import { bestSpot, FEVER_TIP_FROM, FEVER_TIP_SLACK, isAllDone, noticeDone, NOTHING_DONE, tipFor, type TipsDone } from './tips';

/** The fight a new player opens: the first case, on the first day. */
function firstFight(): SimState {
  const { immunity } = createFreshProfile();
  return createSimState({
    caseId: 'forearm', immunity, day: 1, totalKills: 0, heat: { seed: 1, patient: 'ordinary', kept: [] },
  });
}

const PLACED: TipsDone = { ...NOTHING_DONE, placed: true };

describe('the first cell', () => {
  it('points at the free spot this cell reaches the most vessel from', () => {
    const state = firstFight();
    expect(tipFor(NOTHING_DONE, state)?.target).toEqual({ on: 'spot', spot: 0 });
    placeDefender(state, 0);
    expect(bestSpot(state, 'phago')).toBe(1);
  });

  it('points at the dock when no cell is in hand', () => {
    const state = firstFight();
    selectDefender(state, 'phago');
    expect(state.selected).toBeNull();
    expect(tipFor(NOTHING_DONE, state)?.target).toEqual({ on: 'card', kind: 'phago' });
  });

  it('is done by a cell that reaches the vessel, and stays done without it', () => {
    const state = firstFight();
    expect(noticeDone(NOTHING_DONE, state)).toBe(NOTHING_DONE);
    placeDefender(state, 1);
    const done = noticeDone(NOTHING_DONE, state);
    expect(done).toEqual(PLACED);
    state.towers = [];
    expect(noticeDone(done, state)).toBe(done);
  });
});

describe('the antibody', () => {
  it('goes from the card to the spot to the wave', () => {
    const state = firstFight();
    placeDefender(state, 0);
    expect(tipFor(PLACED, state)?.target).toEqual({ on: 'card', kind: 'anti' });
    selectDefender(state, 'anti');
    const target = tipFor(PLACED, state)?.target;
    if (target?.on !== 'spot') throw new Error('expected a spot');
    placeDefender(state, target.spot);
    expect(tipFor(PLACED, state)?.target).toEqual({ on: 'start' });
    startWave(state);
    expect(tipFor(PLACED, state)).toBeNull();
  });

  it('stops asking for more cells once none can be bought', () => {
    const state = firstFight();
    selectDefender(state, 'anti');
    placeDefender(state, 0);
    expect(tipFor(PLACED, state)?.text).toContain('Spend what is left');
    state.energy = DEFENDERS.phago.cost - 1;
    expect(tipFor(PLACED, state)?.text).not.toContain('Spend');
  });

  it('is not asked for while it cannot be paid for', () => {
    const state = firstFight();
    state.energy = DEFENDERS.anti.cost - 1;
    expect(tipFor(PLACED, state)).toBeNull();
  });

  it('is done when a germ is tagged, not when the cell is placed', () => {
    const state = firstFight();
    selectDefender(state, 'anti');
    placeDefender(state, 0);
    expect(noticeDone(PLACED, state).tagged).toBe(false);
    addEnemy(state, 'staph', { tag: 1 });
    const done = noticeDone(PLACED, state);
    expect(done.tagged).toBe(true);
    expect(tipFor(done, state)).toBeNull();
  });
});

describe('the fever', () => {
  function feverish(temperature: number): SimState {
    const state = firstFight();
    startWave(state);
    if (state.heat === null) throw new Error('no fever in this case');
    state.heat.temperature = temperature;
    return state;
  }

  it('waits until breaking it pays, whatever else was ignored', () => {
    expect(tipFor(NOTHING_DONE, feverish(FEVER_TIP_FROM - 0.1))).toBeNull();
    expect(tipFor(NOTHING_DONE, feverish(FEVER_TIP_FROM))?.target).toEqual({ on: 'fever' });
  });

  it('does not blink for a body that hovers at the mark', () => {
    const shown = noticeDone(NOTHING_DONE, feverish(FEVER_TIP_FROM));
    const dip = feverish(FEVER_TIP_FROM - 0.1);
    expect(tipFor(noticeDone(shown, dip), dip)?.target).toEqual({ on: 'fever' });

    // Gone once it has clearly fallen, and then it has to climb all the way back.
    const fallen = noticeDone(shown, feverish(FEVER_TIP_FROM - FEVER_TIP_SLACK - 0.1));
    expect(tipFor(fallen, dip)).toBeNull();
  });

  it('does not carry over to the next wave', () => {
    const between = feverish(FEVER_TIP_FROM);
    const shown = noticeDone(NOTHING_DONE, between);
    between.phase = 'build';
    expect(noticeDone(shown, between).feverish).toBe(false);
  });

  it('is done when a fever is broken, which with the rest is everything', () => {
    const state = feverish(FEVER_TIP_FROM);
    breakFever(state);
    const done = noticeDone({ ...NOTHING_DONE, placed: true, tagged: true }, state);
    expect(isAllDone(done)).toBe(true);
    expect(tipFor(done, state)).toBeNull();
  });
});
