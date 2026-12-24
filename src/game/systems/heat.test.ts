import { describe, expect, it } from 'vitest';
import {
  advanceToNextWave, breakFever, placeDefender, restartCase, startWave, takeMutation,
} from '../commands';
import { MUTATIONS, MUTATION_ORDER } from '../content/mutations';
import { PATHOGENS } from '../content/pathogens';
import { PATIENTS, PATIENT_ORDER } from '../content/patients';
import {
  BODY_TEMPERATURE, FEVER_AFTER_BURN, FEVER_BREAK_FROM, FEVER_BURN_AT, FEVER_BURN_INTERVAL,
  FEVER_BREAKS_PER_WAVE, FEVER_MAX, IMMUNITY_MAX, MUTATION_CHOICES, SPLIT_COUNT, SPLIT_HP_FRACTION, STEP_SECONDS, TISSUE_PIPS,
} from '../content/rules';
import { hashState } from '../hash';
import { createSimState } from '../state';
import { step } from '../step';
import { addEnemy } from '../testing';
import type { DefenderKind, Heat, MutationId, PathogenKind, PatientId, SimState } from '../types';
import { resolveDeaths } from './deaths';
import { awardKill } from './economy';
import { applyFever, bodyHealth, breaksLeft, canBreakFever, dealMutations, feverPace, feverPayout } from './heat';
import { boardStats, statsFor } from './stats';

function hot(
  options: { day?: number; seed?: number; patient?: PatientId; kept?: readonly MutationId[] } = {},
): SimState & { heat: Heat } {
  const state = createSimState({
    caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: options.day ?? 3, totalKills: 0,
    heat: {
      seed: options.seed ?? 1,
      ...(options.patient === undefined ? {} : { patient: options.patient }),
      ...(options.kept === undefined ? {} : { kept: options.kept }),
    },
  });
  state.phase = 'wave';
  return state as SimState & { heat: Heat };
}

describe('the fever', () => {
  it('is warmed by a kill and not by a leak', () => {
    const state = hot();
    const leaked = addEnemy(state, 'staph', { hp: 0 });
    resolveDeaths(state, new Set([leaked.id]));
    expect(state.heat.temperature).toBe(BODY_TEMPERATURE);

    addEnemy(state, 'staph', { hp: 0 });
    resolveDeaths(state, new Set());
    expect(state.heat.temperature).toBeGreaterThan(BODY_TEMPERATURE);
  });

  it('speeds cells up, and most of it comes late', () => {
    const state = hot();
    expect(feverPace(state)).toBe(1);
    const at = (temperature: number): number => { state.heat.temperature = temperature; return feverPace(state); };
    const middle = (BODY_TEMPERATURE + FEVER_BURN_AT) / 2;
    expect(at(FEVER_BURN_AT) - at(middle)).toBeGreaterThan(at(middle) - at(BODY_TEMPERATURE));
  });

  it('burns one pip and falls back under the line, rather than burning the case down', () => {
    const state = hot();
    state.heat.temperature = FEVER_BURN_AT + 0.5;
    for (let t = 0; t < FEVER_BURN_INTERVAL + STEP_SECONDS; t += STEP_SECONDS) applyFever(state, STEP_SECONDS);
    expect(state.tissue).toBe(TISSUE_PIPS - 1);
    expect(state.losses).toEqual({ through: 0, overreaction: 0, burn: 1 });
    expect(state.heat.temperature).toBeLessThanOrEqual(FEVER_AFTER_BURN);
  });

  it('never takes the last pip, so only germs end a case', () => {
    const state = hot();
    state.tissue = 1;
    state.heat.temperature = FEVER_BURN_AT + 0.5;
    for (let t = 0; t < FEVER_BURN_INTERVAL + STEP_SECONDS; t += STEP_SECONDS) applyFever(state, STEP_SECONDS);
    expect(state.tissue).toBe(1);
    expect(state.heat.temperature).toBeLessThanOrEqual(FEVER_AFTER_BURN);
  });

  it('pays for being broken, more than proportionally for waiting, and only once', () => {
    const state = hot();
    state.heat.temperature = FEVER_BREAK_FROM - 0.1;
    expect(breakFever(state)).toBe(0);

    state.heat.temperature = 40;
    const before = state.energy;
    const paid = breakFever(state);
    expect(paid).toBe(feverPayout(40));
    expect(state.energy).toBe(before + paid);
    expect(state.fever).toBeGreaterThan(0);
    expect(breakFever(state)).toBe(0);
    expect(feverPayout(41)).toBeGreaterThan(2 * feverPayout(39));
  });

  it('can be broken only so often in a wave, and the next wave adds to what was saved', () => {
    const state = hot();
    const breakAgain = (): number => { state.heat.temperature = FEVER_BURN_AT; return breakFever(state); };
    expect(breaksLeft(state)).toBe(FEVER_BREAKS_PER_WAVE);
    breakAgain();
    state.waveIndex += 1;
    expect(breaksLeft(state)).toBe(2 * FEVER_BREAKS_PER_WAVE - 1);

    while (breaksLeft(state) > 0) expect(breakAgain()).toBeGreaterThan(0);
    const { energy } = state;
    expect(breakAgain()).toBe(0);
    expect(state.energy).toBe(energy);
    expect(state.heat.temperature).toBe(FEVER_BURN_AT);
  });

  it('calms an overreaction when it is broken, all of it only at its hottest', () => {
    const leftAt = (temperature: number): number => {
      const state = hot();
      state.inflammation = 11;
      state.heat.temperature = temperature;
      breakFever(state);
      return state.inflammation;
    };
    expect(leftAt(FEVER_BREAK_FROM)).toBeLessThan(11);
    expect(leftAt(FEVER_BREAK_FROM)).toBeGreaterThan(leftAt(40));
    expect(leftAt(FEVER_BURN_AT)).toBe(0);
  });

  it('keeps the cells fast for as long as breaking it slows the germs, and no longer', () => {
    const state = hot();
    state.heat.temperature = 40;
    const before = feverPace(state);
    breakFever(state);
    expect(feverPace(state)).toBeGreaterThanOrEqual(before);
    state.fever = 0;
    expect(feverPace(state)).toBeLessThan(before);
    expect(feverPace(state)).toBeGreaterThan(1);
  });

  it('leaves some warmth, but never a fever that can be broken again at once', () => {
    for (const temperature of [FEVER_BREAK_FROM, 40, FEVER_BURN_AT, FEVER_MAX]) {
      const state = hot();
      state.heat.temperature = temperature;
      breakFever(state);
      expect(state.heat.temperature).toBeGreaterThan(BODY_TEMPERATURE);
      expect(canBreakFever(state)).toBe(false);
    }
  });

  it('buries what Cold sweat kills on the spot, and is left cooler by it', () => {
    const state = hot();
    state.heat.mutations = ['coldSweat'];
    state.heat.temperature = FEVER_BURN_AT;
    // One that heals and one a step from the way out: either would get away if it had to wait.
    addEnemy(state, 'spore', { hp: 1 });
    addEnemy(state, 'staph', { hp: 1, distance: state.path.total - 0.01 });

    breakFever(state);
    expect(state.enemies).toHaveLength(0);
    expect(state.waveKills).toBe(2);
    expect(state.heat.temperature).toBeLessThan(FEVER_BREAK_FROM);
    step(state, STEP_SECONDS);
    expect(state.tissue).toBe(TISSUE_PIPS);
  });
});

describe('what a fever costs in return', () => {
  it('sends tougher bodies every wave, and leaves the first wave and a case without one alone', () => {
    const state = hot();
    const plain = createSimState({ caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: 3, totalKills: 0 });
    expect(bodyHealth(state, 'staph')).toBe(PATHOGENS.staph.hp);

    const healths = Array.from({ length: state.waveCount }, (_, wave) => {
      state.waveIndex = wave;
      plain.waveIndex = wave;
      expect(bodyHealth(plain, 'staph')).toBe(PATHOGENS.staph.hp);
      return bodyHealth(state, 'staph');
    });
    for (let wave = 1; wave < healths.length; wave += 1) {
      expect(healths[wave]).toBeGreaterThan(healths[wave - 1] ?? Infinity);
    }
  });

  it('prices what a body leaves behind on the same scale as the body', () => {
    const state = hot();
    state.waveIndex = state.waveCount - 1;
    addEnemy(state, 'virus', { hp: 0 });
    resolveDeaths(state, new Set());
    expect(state.enemies).toHaveLength(SPLIT_COUNT);
    for (const child of state.enemies) expect(child.maxHp).toBe(bodyHealth(state, 'virus') * SPLIT_HP_FRACTION);
  });

  it('pays less for a kill than a case without one, and never nothing', () => {
    const state = hot();
    const plain = createSimState({ caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day: 3, totalKills: 0 });
    for (const kind of Object.keys(PATHOGENS) as PathogenKind[]) {
      const earned = [state, plain].map((s) => {
        const before = s.energy;
        awardKill(s, addEnemy(s, kind, { hp: 0 }));
        return s.energy - before;
      });
      expect(earned[0], kind).toBeGreaterThan(0);
      expect(earned[0], kind).toBeLessThan(earned[1] ?? 0);
    }
  });
});

describe('a last stand', () => {
  it('gives every germ its extra health, and only when the case is told to', () => {
    const health = (toughness?: number): number => bodyHealth(createSimState({
      caseId: 'heart', immunity: { staph: 0, film: 0, virus: 0 }, day: 1, totalKills: 0,
      heat: { seed: 1, ...(toughness === undefined ? {} : { toughness }) },
    }), 'staph');
    expect(health()).toBe(PATHOGENS.staph.hp);
    expect(health(0)).toBe(PATHOGENS.staph.hp);
    expect(health(0.5)).toBeCloseTo(PATHOGENS.staph.hp * 1.5);
  });

  it('is as hard again after a restart', () => {
    const state = createSimState({
      caseId: 'heart', immunity: { staph: 0, film: 0, virus: 0 }, day: 1, totalKills: 0, heat: { seed: 1, toughness: 0.5 },
    });
    expect(bodyHealth(restartCase(state), 'staph')).toBe(bodyHealth(state, 'staph'));
  });
});

describe('the draft', () => {
  const dealt = (state: SimState & { heat: Heat }): readonly MutationId[] => {
    dealMutations(state);
    return state.heat.offer;
  };

  it('deals distinct picks that differ between seeds and repeat within one', () => {
    const offers = [1, 2, 3, 4, 5, 6].map((seed) => dealt(hot({ seed })).join());
    expect(new Set(offers).size).toBeGreaterThan(1);
    expect(dealt(hot({ seed: 2 })).join()).toBe(offers[1]);
    expect(new Set(dealt(hot())).size).toBe(MUTATION_CHOICES);
  });

  it('never offers a pick for cells that are not on the board, or one already taken', () => {
    for (let seed = 0; seed < 40; seed += 1) {
      const state = hot({ day: 1, seed });
      state.heat.mutations = ['longArms'];
      expect(dealt(state)).not.toContain('triggerHappy');
      expect(state.heat.offer).not.toContain('longArms');
    }
  });

  it('holds the next wave until one is taken, and refuses one that was not offered', () => {
    const state = hot();
    state.phase = 'built';
    state.heat.offer = ['stemCells', 'slowBurn'];
    advanceToNextWave(state);
    expect(state.phase).toBe('built');
    expect(takeMutation(state, 'longArms')).toBe(false);

    const before = state.energy;
    expect(takeMutation(state, 'stemCells')).toBe(true);
    expect(state.energy).toBeGreaterThan(before);
    advanceToNextWave(state);
    expect(state.phase).toBe('build');
  });

  it('changes the cells it names on this board and never the tables', () => {
    const state = hot();
    const cell = { kind: 'phago', matured: false } as const;
    const base = { ...statsFor(cell) };
    expect(boardStats(state, cell)).toBe(statsFor(cell));
    state.heat.mutations = ['bottomless'];
    expect(boardStats(state, cell).capacity).toBeGreaterThan(base.capacity);
    expect(statsFor(cell)).toEqual(base);
  });

  it('names only stats the cell has, so no card is a silent dud', () => {
    const sources = [...MUTATION_ORDER.map((id) => MUTATIONS[id]), ...PATIENT_ORDER.map((id) => PATIENTS[id])];
    for (const source of sources) {
      const { id } = source;
      const { stats } = 'effects' in source ? source.effects : source;
      for (const [kind, factors] of Object.entries(stats ?? {})) {
        for (const field of Object.keys(factors)) {
          expect(statsFor({ kind: kind as DefenderKind, matured: false }), `${id}: ${kind}.${field}`).toHaveProperty(field);
        }
      }
    }
  });

  it('finishes a chain of bursts in one pass, and only through tagged bodies', () => {
    const state = hot();
    state.heat.mutations = ['kissOfDeath'];
    addEnemy(state, 'staph', { x: 0, y: 0, hp: 0, tag: 1 });
    addEnemy(state, 'staph', { x: 60, y: 0, hp: 1, tag: 0 });
    addEnemy(state, 'staph', { x: 30, y: 0, hp: 1, tag: 1 });
    resolveDeaths(state, new Set());
    expect(state.enemies).toHaveLength(0);
    expect(state.waveKills).toBe(3);
  });
});

describe('mutations kept from earlier cases', () => {
  it('are in effect from the first wave, are never offered again, and come back on a restart', () => {
    for (let seed = 0; seed < 40; seed += 1) {
      const state = hot({ seed, kept: ['bottomless', 'longArms'] });
      dealMutations(state);
      expect(state.heat.offer).toHaveLength(MUTATION_CHOICES);
      expect(state.heat.offer).not.toContain('bottomless');
      expect(state.heat.offer).not.toContain('longArms');
    }

    const state = hot({ patient: 'marathoner', kept: ['bottomless'] });
    const cell = { kind: 'phago', matured: false } as const;
    expect(boardStats(state, cell).capacity).toBeGreaterThan(statsFor(cell).capacity);
    state.heat.offer = ['slowBurn'];
    takeMutation(state, 'slowBurn');
    const again = restartCase(state);
    expect(again.heat?.mutations).toEqual(['bottomless']);
    expect(again.heat?.patient).toBe('marathoner');
  });

  it('cannot be a grant, which would be paid for again or not at all', () => {
    for (const id of MUTATION_ORDER) {
      const { energy, tissue, keepable } = MUTATIONS[id];
      expect(keepable, id).toBe(energy === undefined && tissue === undefined);
    }
  });
});

describe('patients', () => {
  /** What holds the golden run and every measured clear rate to the game a new player meets. */
  it('leaves an ordinary body exactly as the game was before there were patients', () => {
    expect(PATIENTS.ordinary.effects).toEqual({});
    expect(PATIENTS.ordinary.immunity).toEqual({ staph: 0, film: 0, virus: 0 });
    expect(PATIENTS.ordinary.learns).toBe(1);
    expect(PATIENTS.ordinary.bank).toBeUndefined();
    expect(hot().heat.patient).toBe('ordinary');
  });

  it('starts every patient inside the limits a profile is held to', () => {
    for (const id of PATIENT_ORDER) {
      const { immunity, learns } = PATIENTS[id];
      for (const held of Object.values(immunity)) {
        expect(held, id).toBeGreaterThanOrEqual(0);
        expect(held, id).toBeLessThan(IMMUNITY_MAX);
      }
      expect(Number.isInteger(learns) && learns >= 1, id).toBe(true);
      expect(hot({ patient: id }).tissue, id).toBeGreaterThan(1);
    }
  });

  it('heats and cools a marathoner faster than an ordinary body', () => {
    const [ordinary, marathoner] = [hot(), hot({ patient: 'marathoner' })];
    for (const state of [ordinary, marathoner]) {
      addEnemy(state, 'staph', { hp: 0 });
      resolveDeaths(state, new Set());
    }
    expect(marathoner.heat.temperature).toBeGreaterThan(ordinary.heat.temperature);

    for (const state of [ordinary, marathoner]) {
      state.heat.temperature = 40;
      applyFever(state, 1);
    }
    expect(marathoner.heat.temperature).toBeLessThan(ordinary.heat.temperature);
  });

  it('opens a toddler\'s case short of tissue, and slows a grandparent\'s cells under a mutation too', () => {
    expect(hot({ patient: 'toddler' }).tissue).toBeLessThan(TISSUE_PIPS);

    const cell = { kind: 'nk', matured: false } as const;
    const quick = hot({ kept: ['triggerHappy'] });
    const slow = hot({ patient: 'grandparent', kept: ['triggerHappy'] });
    expect(boardStats(slow, cell).rate).toBeGreaterThan(boardStats(quick, cell).rate);
  });
});

it('replays a whole feverish case from its seed and the same decisions', () => {
  const play = (): SimState => {
    const state = hot({ seed: 9 });
    state.phase = 'build';
    for (let wave = 0; wave < 5 && (state.phase as string) === 'build'; wave += 1) {
      (['anti', 'phago', 'phago', 'phago', 'phago'] as const).forEach((kind, spot) => {
        state.selected = kind;
        placeDefender(state, spot);
      });
      startWave(state);
      for (let n = 0; n < 60_000 && (state.phase as string) === 'wave'; n += 1) {
        step(state, STEP_SECONDS);
        if (state.heat.temperature > 40.5) breakFever(state);
      }
      const [first] = state.heat.offer;
      if (first !== undefined) takeMutation(state, first);
      advanceToNextWave(state);
    }
    return state;
  };
  const run = play();
  expect(run.waveKills).toBeGreaterThan(0);
  expect(hashState(run)).toBe(hashState(play()));
});
