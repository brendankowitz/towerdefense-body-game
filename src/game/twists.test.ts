import { describe, expect, it } from 'vitest';
import {
  advanceToNextWave, breakFever, matureDefender, maturationAt, placeDefender, reabsorbDefender, refusalOf, restartCase,
  selectDefender,
} from './commands';
import { DEFENDER_ORDER } from './content/defenders';
import { MUTATION_ORDER, MUTATIONS } from './content/mutations';
import { FEVER_BREAK_FROM, FEVER_BURN_AT } from './content/rules';
import { TWISTS, worksUnder } from './content/twists';
import { heatMultiplier, killPoints, scoreOf } from './score';
import { createSimState } from './state';
import { resolveDeaths } from './systems/deaths';
import { addEnemy } from './testing';
import type { DefenderKind, SimState, TwistId } from './types';

function fight(twist: TwistId | null): SimState {
  const state = createSimState({
    caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: 20, totalKills: 0, twist, heat: { seed: 1 },
  });
  if (twist !== 'fixedBudget') state.energy = 5000;
  return state;
}

function place(state: SimState, kind: DefenderKind, spot: number): boolean {
  state.selected = kind;
  return placeDefender(state, spot);
}

describe('a daily rule', () => {
  it('can take a cell away, and does not leave it picked', () => {
    const state = fight('noPhagocytes');
    expect(state.selected).not.toBe('phago');
    selectDefender(state, 'phago');
    expect(state.selected).not.toBe('phago');
    expect(place(state, 'phago', 0)).toBe(false);
    expect(place(state, 'anti', 0)).toBe(true);
    state.phase = 'built';
    advanceToNextWave(state);
    expect(state.selected).not.toBe('phago');
  });

  it('can cap how many cells stand, and gives the place back with the cell', () => {
    const state = fight('threeCells');
    const { cells = 0 } = TWISTS.threeCells;
    for (let spot = 0; spot < cells; spot += 1) expect(place(state, 'phago', spot)).toBe(true);
    expect(place(state, 'phago', cells)).toBe(false);
    expect(refusalOf(state, 'phago')).toBe('full');
    reabsorbDefender(state, 0);
    expect(place(state, 'phago', cells)).toBe(true);
  });

  it('can allow one of each kind', () => {
    const state = fight('oneOfEach');
    expect(place(state, 'phago', 0)).toBe(true);
    expect(state.selected).toBeNull();
    expect(place(state, 'phago', 1)).toBe(false);
    expect(refusalOf(state, 'phago')).toBe('used');
    expect(place(state, 'anti', 1)).toBe(true);
    state.phase = 'built';
    advanceToNextWave(state);
    expect(state.selected).toBeNull();
  });

  it('can stop growing, and taking back', () => {
    const plain = fight(null);
    const spot = 0;
    const kind = DEFENDER_ORDER.find((each) => {
      plain.towers = [];
      return place(plain, each, spot) && maturationAt(plain, spot) !== null;
    });
    if (kind === undefined) throw new Error('Nothing grows');

    const still = fight('noGrowing');
    place(still, kind, spot);
    expect(maturationAt(still, spot)).toBeNull();
    expect(matureDefender(still, spot)).toBe(false);

    const stuck = fight('noTakeBacks');
    place(stuck, kind, spot);
    expect(reabsorbDefender(stuck, spot)).toBe(false);
    expect(stuck.towers).toHaveLength(1);
  });

  it('can pay everything at the start, and then only for breaking the fever', () => {
    const state = fight('fixedBudget');
    expect(state.energy).toBe(TWISTS.fixedBudget.budget);
    state.phase = 'wave';
    addEnemy(state, 'staph', { hp: 0 });
    resolveDeaths(state, new Set());
    expect(state.energy).toBe(TWISTS.fixedBudget.budget);
    expect(state.heat?.points).toBeGreaterThan(0);
    if (state.heat !== null) state.heat.temperature = 40;
    expect(breakFever(state)).toBeGreaterThan(0);
  });

  it('can keep the fever from being broken', () => {
    const state = fight('stubbornFever');
    state.phase = 'wave';
    if (state.heat !== null) state.heat.temperature = FEVER_BURN_AT;
    expect(breakFever(state)).toBe(0);
  });

  it('knows which mutations it leaves with nothing to do', () => {
    expect(worksUnder(TWISTS.fixedBudget, 'rushHour')).toBe(false);
    expect(worksUnder(TWISTS.fixedBudget, 'stemCells')).toBe(false);
    expect(worksUnder(TWISTS.noPhagocytes, 'bottomless')).toBe(false);
    expect(MUTATION_ORDER.filter((id) => worksUnder(TWISTS.stubbornFever, id) && MUTATIONS[id].afterBreak === true)).toEqual([]);
    expect(MUTATION_ORDER.every((id) => worksUnder({}, id))).toBe(true);
  });

  it('is still there after starting again', () => {
    expect(restartCase(fight('oneOfEach')).twist).toBe('oneOfEach');
  });
});

describe('the score', () => {
  it('pays more for a kill the hotter the body is', () => {
    expect([37, FEVER_BREAK_FROM, FEVER_BURN_AT].map(heatMultiplier)).toEqual([1, 2, 3]);
    expect(killPoints('staph', FEVER_BURN_AT)).toBe(3 * killPoints('staph', 37));
  });

  it('counts a kill at the heat it was made in, and adds what was kept', () => {
    const state = fight(null);
    state.phase = 'wave';
    const kept = scoreOf(state).total;
    if (state.heat !== null) state.heat.temperature = FEVER_BURN_AT;
    addEnemy(state, 'staph', { hp: 0 });
    resolveDeaths(state, new Set());
    expect(scoreOf(state).kills).toBe(killPoints('staph', FEVER_BURN_AT));
    expect(scoreOf(state).total).toBeGreaterThan(kept);
    state.tissue -= 1;
    expect(scoreOf(state).tissue).toBeLessThan(kept);
  });
});
