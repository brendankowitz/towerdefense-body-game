import { describe, expect, it } from 'vitest';
import { breakFever, placeDefender, startWave, takeMutation } from '../commands';
import { CASE_BY_ID } from '../content/cases';
import { DEFENDERS } from '../content/defenders';
import { MUTATIONS, MUTATION_ORDER } from '../content/mutations';
import {
  BODY_TEMPERATURE, FEVER_BREAK_FROM, FEVER_BURN_AT, FEVER_BURN_INTERVAL, FEVER_HEALS_FROM,
  MUTATION_CHOICES, STEP_SECONDS, TISSUE_PIPS, WELL_FED_AT,
} from '../content/rules';
import { createSimState, distance } from '../state';
import { step } from '../step';
import { addEnemy } from '../testing';
import type { CaseId, DefenderKind, Heat, MutationId, SimState } from '../types';
import { resolveDeaths } from './deaths';
import { awardKill } from './economy';
import { applyFever, cellPace, dealMutations, loseTissue } from './heat';
import { boardStats } from './stats';

type Hot = SimState & { heat: Heat };

function placeCells(state: SimState, cells: readonly DefenderKind[]): void {
  state.energy = 5000;
  cells.forEach((kind, spot) => {
    state.selected = kind;
    placeDefender(state, spot);
  });
  state.energy = 0;
}

function play(kept: readonly MutationId[], cells: readonly DefenderKind[] = [], caseId: CaseId = 'forearm'): Hot {
  const state = createSimState({
    caseId, immunity: { staph: 0, film: 0, virus: 0 }, day: 10, totalKills: 0, heat: { seed: 1, kept },
  });
  placeCells(state, cells);
  state.phase = 'wave';
  return state as Hot;
}

/** The same thing done without the mutation and with it. */
function both<T>(id: MutationId, act: (state: Hot) => T, cells?: readonly DefenderKind[], caseId?: CaseId): readonly [T, T] {
  return [act(play([], cells, caseId)), act(play([id], cells, caseId))];
}

const SPOT = CASE_BY_ID.forearm.spots[0] ?? [0, 0];
/** How far along the vessel a body is when it is as close as it gets to the first spot. */
const BESIDE = ((): number => {
  const state = play([]);
  let best = 0;
  let nearest = Infinity;
  for (let along = 0; along < state.path.total; along += 2) {
    const body = addEnemy(state, 'staph', { distance: along });
    const away = distance(body.x, body.y, SPOT[0], SPOT[1]);
    if (away < nearest) [nearest, best] = [away, along];
  }
  return best;
})();

const breakAt = (temperature: number) => (state: Hot): Hot => {
  state.heat.temperature = temperature;
  breakFever(state);
  return state;
};

/**
 * One proof per card that it does what its text says. A table over `MutationId`, so a card added
 * without one does not compile.
 */
const PROOFS: { readonly [K in MutationId]: () => void } = {
  bottomless: () => {
    expect(boardStats(play(['bottomless']), { kind: 'phago', matured: false }).capacity).toBe(DEFENDERS.phago.capacity * 2);
  },
  longArms: () => {
    for (const kind of Object.keys(DEFENDERS) as DefenderKind[]) {
      expect(boardStats(play(['longArms']), { kind, matured: false }).range).toBeCloseTo(DEFENDERS[kind].range * 1.12);
    }
  },
  kissOfDeath: () => {
    const [without, withIt] = both('kissOfDeath', (state) => {
      addEnemy(state, 'staph', { hp: 0, tag: 1 });
      const other = addEnemy(state, 'staph');
      resolveDeaths(state, new Set());
      return other.maxHp - other.hp;
    });
    expect([without, withIt > 0]).toEqual([0, true]);
  },
  hotBlooded: () => {
    const [without, withIt] = both('hotBlooded', (state) => {
      addEnemy(state, 'staph', { hp: 0 });
      resolveDeaths(state, new Set());
      return state.heat.temperature - BODY_TEMPERATURE;
    });
    expect(withIt).toBeCloseTo(without * 1.4);
  },
  coldSweat: () => {
    const [without, withIt] = both('coldSweat', (state) => {
      const body = addEnemy(state, 'mrsa');
      breakAt(FEVER_BURN_AT)(state);
      return body.maxHp - body.hp;
    });
    expect([without, withIt > 0]).toEqual([0, true]);
  },
  triggerHappy: () => {
    for (const kind of ['nk', 'mast'] as const) {
      expect(boardStats(play(['triggerHappy']), { kind, matured: false }).rate).toBeCloseTo(DEFENDERS[kind].rate / (4 / 3));
    }
  },
  slowBurn: () => {
    expect(boardStats(play(['slowBurn']), { kind: 'anti', matured: false }).dot).toBeCloseTo(DEFENDERS.anti.dot * 1.5);
  },
  scarTissue: () => {
    const state = play([]);
    state.tissue = 2;
    state.heat.offer = ['scarTissue'];
    takeMutation(state, 'scarTissue');
    expect(state.tissue).toBe(3);
    state.heat.temperature = FEVER_BURN_AT + 0.8;
    for (let t = 0; t < FEVER_BURN_INTERVAL + STEP_SECONDS; t += STEP_SECONDS) applyFever(state, STEP_SECONDS);
    expect(state.tissue).toBe(3);
  },
  stemCells: () => {
    const state = play([]);
    state.heat.offer = ['stemCells'];
    takeMutation(state, 'stemCells');
    expect(state.energy).toBe(110);
  },
  secondWind: () => {
    const tired = (state: Hot): number => {
      for (const tower of state.towers) {
        tower.stun = 1;
        if (tower.kind === 'phago') [tower.rest, tower.digested] = [3, 50];
        if (tower.kind === 'nk') tower.cooldown = 2;
      }
      breakAt(FEVER_BURN_AT)(state);
      expect(state.heat.secondWinds).toBe(state.heat.mutations.length);
      return state.towers.reduce((sum, tower) => sum + tower.stun
        + (tower.kind === 'phago' ? tower.rest + tower.digested : 0) + (tower.kind === 'nk' ? tower.cooldown : 0), 0);
    };
    const [without, withIt] = both('secondWind', tired, ['phago', 'nk']);
    expect([without > 0, withIt]).toEqual([true, 0]);
  },
  trueColours: () => {
    const [without, withIt] = both('trueColours', (state) => {
      const bodies = [addEnemy(state, 'staph'), addEnemy(state, 'mrsa')];
      breakAt(FEVER_BURN_AT)(state);
      return bodies.map((body) => body.tag);
    });
    expect(without).toEqual([0, 0]);
    expect(withIt).toEqual([DEFENDERS.anti.tag, 0]);
  },
  embers: () => {
    const [without, withIt] = both('embers', breakAt(FEVER_BURN_AT));
    expect(without.heat.temperature).toBeLessThan(FEVER_BREAK_FROM);
    // A third of it goes, as the card says.
    expect(withIt.heat.temperature).toBeCloseTo(FEVER_BURN_AT - (FEVER_BURN_AT - BODY_TEMPERATURE) / 3);
    // Breaking what is left again at once must not cut short the slow the first one bought.
    const slowed = withIt.fever;
    expect(breakFever(withIt)).toBeGreaterThan(0);
    expect(withIt.fever).toBe(slowed);
  },
  convalescence: () => {
    const heal = (temperature: number, tissue: number) => (state: Hot): number => {
      state.tissue = tissue;
      breakAt(temperature)(state);
      expect(state.heat.tissueRegrown).toBe(state.tissue - tissue);
      return state.tissue;
    };
    expect(both('convalescence', heal(FEVER_HEALS_FROM, 2))).toEqual([2, 3]);
    expect(both('convalescence', heal(FEVER_HEALS_FROM - 0.1, 2))).toEqual([2, 2]);
    expect(both('convalescence', heal(FEVER_HEALS_FROM, TISSUE_PIPS))).toEqual([TISSUE_PIPS, TISSUE_PIPS]);
  },
  runningWarm: () => {
    const start = (from: number) => (state: Hot): number => {
      state.phase = 'build';
      state.heat.temperature = from;
      startWave(state);
      return state.heat.temperature;
    };
    expect(both('runningWarm', start(BODY_TEMPERATURE))).toEqual([BODY_TEMPERATURE, 39]);
    expect(both('runningWarm', start(40))).toEqual([40, 40]);
  },
  boilingPoint: () => {
    const hurt = (temperature: number) => (state: Hot): boolean => {
      const body = addEnemy(state, 'mrsa');
      state.heat.temperature = temperature;
      step(state, STEP_SECONDS);
      return body.hp < body.maxHp;
    };
    expect(both('boilingPoint', hurt(40.5))).toEqual([false, true]);
    expect(both('boilingPoint', hurt(39.5))).toEqual([false, false]);
  },
  lastStand: () => {
    const pace = (tissue: number) => (state: Hot): number => {
      state.tissue = tissue;
      return cellPace(state);
    };
    expect(both('lastStand', pace(1))).toEqual([1, 1.6]);
    expect(both('lastStand', pace(2))).toEqual([1, 1]);
  },
  wellFed: () => {
    const pace = (energy: number) => (state: Hot): number => {
      state.energy = energy;
      return cellPace(state);
    };
    expect(both('wellFed', pace(WELL_FED_AT))).toEqual([1, 1.4]);
    expect(both('wellFed', pace(WELL_FED_AT * 3))).toEqual([1, 1.4]);
    expect(both('wellFed', pace(WELL_FED_AT / 2))).toEqual([1, 1.2]);
    expect(both('wellFed', pace(0))).toEqual([1, 1]);
  },
  fatReserves: () => {
    const lose = (state: Hot): readonly number[] => {
      state.energy = 200;
      loseTissue(state, 2, 'through');
      return [state.tissue, state.energy, state.heat.reservesSpent, state.losses.through];
    };
    // A pip that energy paid for is not one the case has cost.
    expect(both('fatReserves', lose)).toEqual([[TISSUE_PIPS - 2, 200, 0, 2], [TISSUE_PIPS - 1, 50, 1, 1]]);

    // And everything that costs tissue asks for it: a leak, a burn and an overreaction.
    const leak = (state: Hot): void => { addEnemy(state, 'staph', { distance: state.path.total - 0.01 }); step(state, STEP_SECONDS); };
    const burn = (state: Hot): void => {
      state.heat.temperature = FEVER_BURN_AT + 0.8;
      for (let t = 0; t < FEVER_BURN_INTERVAL + STEP_SECONDS; t += STEP_SECONDS) applyFever(state, STEP_SECONDS);
    };
    const inflame = (state: Hot): void => {
      for (let n = 0; n < 12; n += 1) addEnemy(state, 'staph', { hp: 0 });
      resolveDeaths(state, new Set());
    };
    for (const [cost, caseId] of [[leak, 'forearm'], [burn, 'forearm'], [inflame, 'sinus']] as const) {
      const after = both('fatReserves', (state) => { state.energy = 1000; cost(state); return state.tissue; }, [], caseId);
      expect(after).toEqual([TISSUE_PIPS - 1, TISSUE_PIPS]);
    }
  },
  calledUp: () => {
    const start = (energy: number) => (state: Hot): readonly unknown[] => {
      state.phase = 'build';
      state.energy = energy;
      startWave(state);
      const spent = energy - state.energy;
      // No room is left, so a second wave spends nothing.
      state.phase = 'build';
      startWave(state);
      return [spent, energy - state.energy, state.arrivals.map((arrival) => arrival.kind)];
    };
    expect(both('calledUp', start(200))).toEqual([[0, 0, []], [50, 50, ['antibody', 'killer']]]);
    expect(both('calledUp', start(49))).toEqual([[0, 0, []], [0, 0, []]]);
  },
  rushHour: () => {
    const [without, withIt] = both('rushHour', (state) => {
      state.queue = ['staph', 'staph'];
      state.spawnTimer = 0;
      step(state, STEP_SECONDS);
      const before = state.energy;
      awardKill(state, addEnemy(state, 'staph', { hp: 0 }));
      return { gap: state.spawnTimer, paid: state.energy - before };
    });
    expect(withIt.gap).toBeCloseTo(without.gap * 0.65);
    expect(withIt.paid).toBe(without.paid * 1.5);
  },
  openMind: () => {
    const offered = (state: Hot): number => { dealMutations(state); return state.heat.offer.length; };
    expect(both('openMind', offered)).toEqual([MUTATION_CHOICES, MUTATION_CHOICES + 1]);
  },
  messyEater: () => {
    const [without, withIt] = both('messyEater', (state) => {
      const prey = addEnemy(state, 'mrsa', { distance: BESIDE });
      const near = addEnemy(state, 'staph', { distance: BESIDE - 5 });
      step(state, STEP_SECONDS);
      const [tower] = state.towers;
      expect(tower?.kind === 'phago' ? tower.holdingEnemyId : null).toBe(prey.id);
      return near.maxHp - near.hp;
    }, ['phago']);
    expect(without).toBe(0);
    expect(withIt).toBeCloseTo(DEFENDERS.phago.dps * STEP_SECONDS * 0.5);
  },
  barbedClots: () => {
    const hurt = (along: number) => (state: Hot): boolean => {
      const body = addEnemy(state, 'mrsa', { distance: along });
      step(state, STEP_SECONDS);
      return body.hp < body.maxHp;
    };
    expect(both('barbedClots', hurt(BESIDE), ['clot'])).toEqual([false, true]);
    expect(both('barbedClots', hurt(BESIDE))).toEqual([false, false]);
  },
  ironClots: () => {
    const [without, withIt] = both('ironClots', (state) => {
      addEnemy(state, 'mrsa', { distance: BESIDE });
      step(state, STEP_SECONDS);
      return state.towers[0]?.hp;
    }, ['clot']);
    expect(without).toBeLessThan(withIt ?? 0);
    expect(withIt).toBe(100);
  },
  contagion: () => {
    const [without, withIt] = both('contagion', (state) => {
      addEnemy(state, 'staph', { hp: 0, tag: 1, distance: 100 });
      const bodies = [
        addEnemy(state, 'staph', { distance: 95 }),
        addEnemy(state, 'staph', { distance: 95, tag: 9 }),
        addEnemy(state, 'mrsa', { distance: 95 }),
        addEnemy(state, 'staph', { distance: state.path.total - 1 }),
      ];
      resolveDeaths(state, new Set());
      return bodies.map((body) => body.tag);
    });
    expect(without).toEqual([0, 9, 0, 0]);
    expect(withIt).toEqual([6, 9, 0, 0]);
  },
  masterKey: () => {
    for (const kind of ['mrsa', 'vesper'] as const) {
      const tagged = (state: Hot): boolean => {
        const body = addEnemy(state, kind, { distance: BESIDE });
        step(state, STEP_SECONDS);
        return body.tag > 0;
      };
      expect(both('masterKey', tagged, ['anti']), kind).toEqual([false, true]);
    }
    // The tag holds, and does not burn.
    const state = play(['masterKey']);
    const body = addEnemy(state, 'mrsa', { tag: 9 });
    step(state, STEP_SECONDS);
    expect(body.hp).toBe(body.maxHp);
  },
  killingSpree: () => {
    const wait = (hp: number) => (state: Hot): number => {
      addEnemy(state, 'mrsa', { distance: BESIDE, hp });
      step(state, STEP_SECONDS);
      const [tower] = state.towers;
      return tower?.kind === 'nk' ? tower.cooldown : -1;
    };
    const { rate } = DEFENDERS.nk;
    expect(both('killingSpree', wait(1), ['nk'])).toEqual([rate, rate / 4]);
    expect(both('killingSpree', wait(150), ['nk'])).toEqual([rate, rate]);
  },
  mercy: () => {
    const [without, withIt] = both('mercy', (state) => {
      const body = addEnemy(state, 'mrsa', { distance: BESIDE });
      body.hp = body.maxHp * 0.49;
      step(state, STEP_SECONDS);
      return body.hp;
    }, ['nk']);
    expect(without).toBeGreaterThan(0);
    expect(withIt).toBe(0);
  },
  shove: () => {
    const moved = (cells: readonly DefenderKind[]): readonly [number, number] => both('shove', (state) => {
      const body = addEnemy(state, 'mrsa', { distance: BESIDE });
      step(state, STEP_SECONDS);
      return body.distance - BESIDE;
    }, cells);
    const [without, withIt] = moved(['mast']);
    expect(without - withIt).toBeCloseTo(12);
    // Except out of the grip of what is eating it.
    expect(moved(['mast', 'phago', 'phago', 'phago', 'phago'])).toEqual([0, 0]);
  },
  totalRecall: () => {
    const [without, withIt] = both('totalRecall', (state) => {
      const far = [0, state.path.total - 1].map((along) => addEnemy(state, 'staph', { distance: along, hp: 0 }))
        .sort((a, b) => distance(b.x, b.y, SPOT[0], SPOT[1]) - distance(a.x, a.y, SPOT[0], SPOT[1]))[0];
      state.enemies = far === undefined ? [] : [far];
      resolveDeaths(state, new Set());
      const [tower] = state.towers;
      return tower?.kind === 'mem' ? tower.xp : -1;
    }, ['mem']);
    expect([without, withIt]).toEqual([0, DEFENDERS.mem.learn]);
  },
};

describe('every mutation does what its card says', () => {
  it.each(MUTATION_ORDER)('%s', (id) => { PROOFS[id](); });

  it('is dealt from one list with all of them on it, once each', () => {
    expect([...MUTATION_ORDER].sort()).toEqual(Object.keys(MUTATIONS).sort());
    expect(new Set(Object.values(MUTATIONS).map((mutation) => mutation.name)).size).toBe(MUTATION_ORDER.length);
  });

  it('offers Master key only while something nothing binds to is still to come', () => {
    const everOffered = (caseId: CaseId, waveIndex: number): boolean => Array.from({ length: 200 }, (_, seed) => {
      const state = createSimState({
        caseId, immunity: { staph: 0, film: 0, virus: 0 }, day: 10, totalKills: 0, heat: { seed },
      });
      state.waveIndex = waveIndex;
      placeCells(state, ['anti']);
      dealMutations(state);
      return state.heat?.offer.includes('masterKey') === true;
    }).some(Boolean);
    expect(everOffered('vesper', 0)).toBe(true);
    expect(everOffered('forearm', 0)).toBe(false);
  });

  /** Every card that could be dealt to this board now. */
  const pool = (cells: readonly DefenderKind[], day: number, broken: boolean): ReadonlySet<MutationId> => {
    const seen = new Set<MutationId>();
    for (let seed = 0; seed < 300; seed += 1) {
      const state = createSimState({
        caseId: 'forearm', immunity: { staph: 0, film: 0, virus: 0 }, day, totalKills: 0, heat: { seed },
      });
      placeCells(state, cells);
      state.phase = 'wave';
      if (broken) breakAt(FEVER_BURN_AT)(state as Hot);
      dealMutations(state);
      for (const id of state.heat?.offer ?? []) seen.add(id);
    }
    return seen;
  };

  it('offers a card about one cell only to a board that has that cell', () => {
    const cards = (cells: readonly DefenderKind[]): boolean => pool(cells, 10, true).has('ironClots');
    expect([cards(['phago']), cards(['phago', 'clot'])]).toEqual([false, true]);
  });

  it('holds back what heats the body or pays for breaking until a fever has been broken', () => {
    const late = MUTATION_ORDER.filter((id) => MUTATIONS[id].afterBreak === true);
    const [before, after] = [pool(['phago'], 10, false), pool(['phago'], 10, true)];
    expect(late.length).toBeGreaterThan(0);
    expect(late.filter((id) => before.has(id))).toEqual([]);
    expect(late.filter((id) => !after.has(id))).toEqual([]);
  });

  it('still has plenty to deal in the very first draft', () => {
    for (const cells of [['phago'], ['clot'], ['anti'], ['phago', 'clot']] as const) {
      expect(pool(cells, 1, false).size, cells.join()).toBeGreaterThanOrEqual((MUTATION_CHOICES + 1) * 2);
    }
  });
});
