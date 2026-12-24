import { describe, expect, it } from 'vitest';
import { breakFever } from '@game/commands';
import { DEFENDERS } from '@game/content/defenders';
import { BODY_TEMPERATURE, FEVER_BURN_AT, FEVER_SCALDS_FROM } from '@game/content/rules';
import { hashState } from '@game/hash';
import { step } from '@game/step';
import { loseTissue } from '@game/systems/heat';
import { addEnemy, addTower, addTowerOnPath, arrivedAt, mountPosition, simFor } from '@game/testing';
import type { Heat, MutationId, SimState } from '@game/types';
import { Director, MOVE_SECONDS, SECOND_WIND_SECONDS, arrivalKey, memoryStage } from './Director';

const FRAME = 1 / 60;
const SPOT = { x: 100, y: 100 } as const;

function heated(state: SimState, temperature: number, more: Partial<Heat> = {}): void {
  state.heat = {
    temperature, burnTimer: 0, seed: 1, patient: 'ordinary', kept: [], mutations: [], offer: [],
    breaks: 0, reservesSpent: 0, tissueRegrown: 0, secondWinds: 0, points: 0, ...more,
  };
}

/** A director that has already seen this board once, so that what changes next is news. */
function watching(state: SimState): Director {
  const director = new Director();
  director.observe(state, FRAME, 'full');
  return director;
}

function kill(state: SimState, id: number): void {
  state.enemies = state.enemies.filter((enemy) => enemy.id !== id);
  state.waveKills += 1;
}

describe('Director: attacks', () => {
  /** Run against the real step rather than a hand-made beam, because the step is what it reads. */
  it.each(['anti', 'nk', 'mem'] as const)('plays one %s move for each time the simulation fires', (kind) => {
    const state = simFor();
    addTowerOnPath(state, kind, 100);
    const enemy = addEnemy(state, 'film', { distance: 110, tag: kind === 'anti' ? 0 : 5 });
    const director = watching(state);

    step(state, FRAME);
    director.observe(state, FRAME, 'full');
    expect(director.shots).toHaveLength(1);
    expect(director.shots[0]).toMatchObject({ attack: kind, performer: 0, targetId: enemy.id });
    expect(director.move(0)?.name).toBe(kind);

    // The beam outlives the frame it was made on. It is still the same shot.
    director.observe(state, FRAME, 'full');
    expect(director.shots).toHaveLength(1);

    director.observe(state, MOVE_SECONDS[kind], 'full');
    expect(director.shots).toHaveLength(0);
    expect(director.move(0)).toBeNull();
    expect(director.moveProgress(0)).toBe(1);
  });

  it('keeps a shot on the germ it hit as the germ moves on', () => {
    const state = simFor();
    addTowerOnPath(state, 'nk', 100);
    const enemy = addEnemy(state, 'film', { distance: 110, tag: 5 });
    const director = watching(state);
    step(state, FRAME);
    director.observe(state, FRAME, 'full');

    enemy.x += 9;
    director.observe(state, FRAME, 'full');
    expect(director.shots[0]?.toX).toBe(enemy.x);
    expect(director.isZapped(enemy.id)).toBe(true);
  });

  it('sneezes once per burst, exactly as far as the burst reaches', () => {
    const state = simFor();
    const cell = addTower(state, 'mast', 0, SPOT.x, SPOT.y);
    const director = watching(state);

    cell.flash = 0.18;
    director.observe(state, FRAME, 'full');
    cell.flash = 0.1;
    director.observe(state, FRAME, 'full');

    expect(director.shots).toHaveLength(1);
    expect(director.shots[0]?.reach).toBe(DEFENDERS.mast.range);
  });

  it('does not replay an attack that was over before the board was looked at', () => {
    const state = simFor();
    addTower(state, 'mast', 0, SPOT.x, SPOT.y).flash = 0.1;
    expect(watching(state).shots).toHaveLength(0);
  });

  it('points an arrival at the germ its use went on', () => {
    const state = arrivedAt(0, 'antibody');
    const { x, y } = mountPosition(state, 0);
    const near = addEnemy(state, 'film', { x: x + 20, y });
    addEnemy(state, 'film', { x: x + 25, y: y + 5, tag: 5 });
    const director = watching(state);

    near.tag = 5;
    state.arrivals = state.arrivals.map((arrival) => ({ ...arrival, uses: arrival.uses - 1 }));
    director.observe(state, FRAME, 'full');

    expect(director.shots.map((shot) => [shot.performer, shot.targetId]))
      .toEqual([[arrivalKey(0), near.id]]);
  });

  it('still shows the shot of an arrival that left the board making it', () => {
    const state = arrivedAt(0, 'killer');
    const { x, y } = mountPosition(state, 0);
    const marked = addEnemy(state, 'film', { x: x + 20, y, tag: 5 });
    state.arrivals = state.arrivals.map((arrival) => ({ ...arrival, uses: 1 }));
    const director = watching(state);

    marked.hp -= 5;
    state.arrivals = [];
    director.observe(state, FRAME, 'full');

    expect(director.shots[0]).toMatchObject({ attack: 'nk', targetId: marked.id });
  });
});

describe('Director: deaths', () => {
  it('says nothing when the board is swept at the end of a wave', () => {
    const state = simFor();
    for (const distance of [30, 60, 90]) addEnemy(state, 'staph', { distance });
    const director = watching(state);
    state.enemies = [];
    director.observe(state, FRAME, 'full');
    expect(director.kills).toHaveLength(0);
  });

  /**
   * A leak and a kill on the same frame are indistinguishable by disappearance alone, so the one
   * kill is spent on the germ nearest the start of the vessel: the other reached the end of it.
   */
  it('mourns the kill and not the leak when both leave together', () => {
    const state = simFor();
    const killed = addEnemy(state, 'staph', { distance: 30 });
    addEnemy(state, 'staph', { distance: state.path.total });
    const director = watching(state);

    state.enemies = [];
    state.waveKills += 1;
    state.waveLeaks += 1;
    director.observe(state, FRAME, 'full');

    expect(director.kills.map((entry) => entry.id)).toEqual([killed.id]);
  });

  it('reports a kill on one frame and never again', () => {
    const state = simFor();
    const enemy = addEnemy(state, 'staph', { distance: 30 });
    const director = watching(state);
    kill(state, enemy.id);
    director.observe(state, FRAME, 'full');
    expect(director.kills).toHaveLength(1);
    director.observe(state, FRAME, 'full');
    expect(director.kills).toHaveLength(0);
  });

  /** The budget is what was killed since the last frame, not what has been killed since. */
  it('does not save a kill up to spend on a leak later', () => {
    const state = simFor();
    const director = watching(state);
    state.waveKills += 1;
    director.observe(state, FRAME, 'full');
    addEnemy(state, 'staph', { distance: state.path.total });
    director.observe(state, FRAME, 'full');
    state.enemies = [];
    director.observe(state, FRAME, 'full');
    expect(director.kills).toHaveLength(0);
  });

  /** Two runs' tallies are not comparable, so a swap may never be read as a body count. */
  it('never mistakes another run\'s tally for kills of its own', () => {
    const state = simFor();
    addEnemy(state, 'staph', { distance: 30 });
    const director = watching(state);

    const other = simFor();
    other.waveKills = 40;
    const survivor = addEnemy(other, 'staph', { distance: 60 });
    director.observe(other, FRAME, 'full');
    expect(director.kills).toHaveLength(0);

    kill(other, survivor.id);
    director.observe(other, FRAME, 'full');
    expect(director.kills).toHaveLength(1);
  });

  it('gulps when what a phagocyte was holding is gone', () => {
    const state = simFor();
    const cell = addTower(state, 'phago', 0, SPOT.x, SPOT.y);
    const held = addEnemy(state, 'staph', { x: SPOT.x + 20, y: SPOT.y, distance: 90 });
    addEnemy(state, 'staph', { x: 300, y: 300, distance: 10 });
    cell.holdingEnemyId = held.id;
    const director = watching(state);
    expect(director.eaterOf(held.id)).toBe(0);

    kill(state, held.id);
    cell.holdingEnemyId = null;
    director.observe(state, FRAME, 'full');

    expect(director.kills).toMatchObject([{ id: held.id, eatenBy: 0 }]);
    expect(director.move(0)?.name).toBe('gulp');
  });

  it('counts a run of kills up, and starts again after a pause', () => {
    const state = simFor();
    const ids = [10, 20, 30, 40].map((distance) => addEnemy(state, 'staph', { distance }).id);
    const director = watching(state);
    const combos: number[] = [];
    ids.forEach((id, i) => {
      kill(state, id);
      director.observe(state, i === 3 ? 60 : FRAME, 'full');
      combos.push(...director.kills.map((entry) => entry.combo));
    });
    expect(combos).toEqual([1, 2, 3, 1]);
  });
});

describe('Director: a memory cell learning', () => {
  it('photographs what died in its reach', () => {
    const state = simFor();
    const cell = addTower(state, 'mem', 0, SPOT.x, SPOT.y);
    const enemy = addEnemy(state, 'virus', { x: SPOT.x + 20, y: SPOT.y });
    const director = watching(state);
    expect(director.flash(0)).toBe(0);

    kill(state, enemy.id);
    cell.xp += DEFENDERS.mem.learn;
    director.observe(state, FRAME, 'full');

    expect(director.snapshots).toMatchObject([{ performer: 0, kind: 'virus', fromX: enemy.x }]);
    expect(director.flash(0)).toBeGreaterThan(0);
  });

  it('only ever gets cleverer as it learns, and has somewhere to get to', () => {
    const stages = [0, 0.2, 0.4, 0.6, 0.8, 1].map(memoryStage);
    expect(stages).toEqual([...stages].sort());
    expect(new Set(stages)).toEqual(new Set([0, 1, 2]));
  });

  it('announces a promotion once', () => {
    const state = simFor();
    const cell = addTower(state, 'mem', 0, SPOT.x, SPOT.y);
    const director = watching(state);
    cell.xp = DEFENDERS.mem.cap;
    director.observe(state, FRAME, 'full');
    expect(director.news).toMatchObject([{ kind: 'rank', stage: 2 }]);
    director.observe(state, FRAME, 'full');
    expect(director.news).toHaveLength(0);
  });
});

describe('Director: the body', () => {
  it('breathes out when the player breaks the fever, and says what it paid', () => {
    const state = simFor();
    heated(state, FEVER_BURN_AT - 0.2);
    const director = watching(state);
    expect(director.relief).toBe(0);

    heated(state, 37, { breaks: 1 });
    director.observe(state, FRAME, 'full');
    expect(director.relief).toBeGreaterThan(0);
    expect(director.news).toMatchObject([{ kind: 'relief' }]);
  });

  it('does not take cooling off for either', () => {
    const state = simFor();
    heated(state, 38.5);
    const director = watching(state);
    heated(state, 38.49);
    director.observe(state, FRAME, 'full');
    expect(director.news).toHaveLength(0);
    expect(director.relief).toBe(0);
  });

  it('breathes out at a break that leaves embers, and not at a burn', () => {
    const state = simFor();
    heated(state, FEVER_BURN_AT);
    const broken = watching(state);
    const burnt = watching(state);

    heated(state, BODY_TEMPERATURE + 2);
    burnt.observe(state, FRAME, 'full');
    expect(burnt.relief).toBe(0);

    heated(state, BODY_TEMPERATURE + 2, { breaks: 1 });
    broken.observe(state, FRAME, 'full');
    expect(broken.relief).toBeGreaterThan(0);
  });

  it('breathes out again when embers are broken a second time straight after', () => {
    const state = simFor();
    state.phase = 'wave';
    heated(state, FEVER_BURN_AT, { mutations: ['embers'] });
    const director = watching(state);
    for (let time = 0; time < 2; time += 1) {
      const paid = breakFever(state);
      expect(paid).toBeGreaterThan(0);
      director.observe(state, FRAME, 'full');
      expect(director.news).toMatchObject([{ kind: 'relief', payout: paid }]);
      director.observe(state, FRAME, 'full');
      expect(director.news).toHaveLength(0);
    }
  });

  it('says a burn is a burn when energy is what paid for it', () => {
    const state = simFor();
    heated(state, FEVER_BURN_AT);
    const director = watching(state);
    heated(state, FEVER_BURN_AT - 1, { reservesSpent: 1 });
    director.observe(state, FRAME, 'full');
    expect(director.news).toMatchObject([{ kind: 'burned' }]);
  });

  it('tells an overreaction from a burn, and says both when both came at once', () => {
    const state = simFor();
    heated(state, FEVER_BURN_AT);
    const director = watching(state);
    loseTissue(state, 1, 'overreaction');
    director.observe(state, FRAME, 'full');
    expect(director.news).toEqual([{ kind: 'inflamed' }]);
    director.observe(state, FRAME, 'full');
    expect(director.news).toHaveLength(0);

    loseTissue(state, 1, 'overreaction');
    loseTissue(state, 1, 'burn');
    heated(state, FEVER_BURN_AT - 1);
    director.observe(state, FRAME, 'full');
    expect(director.news).toEqual([{ kind: 'burned' }, { kind: 'inflamed' }]);
  });

  it('says an overreaction is one when energy is what paid for it, and not when a break calmed it', () => {
    const state = simFor();
    state.inflammation = 11;
    heated(state, 39);
    const paid = watching(state);
    const calmed = watching(state);

    state.inflammation = 0;
    heated(state, 39, { reservesSpent: 1 });
    paid.observe(state, FRAME, 'full');
    expect(paid.news).toEqual([{ kind: 'inflamed' }]);

    heated(state, 37, { breaks: 1 });
    calmed.observe(state, FRAME, 'full');
    expect(calmed.news).toMatchObject([{ kind: 'relief' }]);
  });

  it('says once a case that something got out and did no harm, and never of a germ that does', () => {
    const state = simFor();
    const director = watching(state);
    const leaves = (kind: 'pollen' | 'staph'): readonly unknown[] => {
      addEnemy(state, kind, { distance: state.path.total - 1 });
      director.observe(state, FRAME, 'full');
      state.enemies = [];
      state.waveLeaks += 1;
      director.observe(state, FRAME, 'full');
      return director.news.map(({ kind: said }) => said);
    };
    expect(leaves('staph')).toEqual([]);
    expect(leaves('pollen')).toEqual(['harmless']);
    expect(leaves('pollen')).toEqual([]);
  });

  it('does not call a pollen harmless when a loss cleared it off the board', () => {
    const state = simFor('sinus');
    state.phase = 'wave';
    state.tissue = 1;
    addEnemy(state, 'pollen', { distance: 200 });
    addEnemy(state, 'staph', { distance: state.path.total - 0.01 });
    const director = watching(state);
    step(state, FRAME);
    director.observe(state, FRAME, 'full');
    expect(state.result).toBe('lost');
    expect(director.news.map(({ kind }) => kind)).not.toContain('harmless');
  });

  it('does not call a pollen harmless when it was killed as something else got out', () => {
    const state = simFor();
    addEnemy(state, 'pollen', { distance: 30 });
    addEnemy(state, 'staph', { distance: state.path.total });
    const director = watching(state);
    state.enemies = [];
    state.waveKills += 1;
    state.waveLeaks += 1;
    director.observe(state, FRAME, 'full');
    expect(director.kills).toHaveLength(1);
    expect(director.news).toEqual([]);
  });

  it('simmers only while the fever is what is hurting the germs', () => {
    const state = simFor();
    state.phase = 'wave';
    const simmeringAt = (temperature: number, mutations: MutationId[]): boolean => {
      heated(state, temperature, { mutations });
      return watching(state).simmering;
    };
    expect(simmeringAt(FEVER_SCALDS_FROM, ['boilingPoint'])).toBe(true);
    expect(simmeringAt(FEVER_SCALDS_FROM - 0.1, ['boilingPoint'])).toBe(false);
    expect(simmeringAt(FEVER_SCALDS_FROM, [])).toBe(false);
    state.phase = 'build';
    expect(simmeringAt(FEVER_SCALDS_FROM, ['boilingPoint'])).toBe(false);
  });

  it.each(['full', 'reduced'] as const)('lights the cells for one second wind and lets go, with %s motion', (motion) => {
    const state = simFor();
    heated(state, 37, { secondWinds: 1 });
    const director = new Director();
    director.observe(state, FRAME, motion);
    // One from before the board was looked at is over.
    expect(director.secondWind).toBe(0);

    heated(state, 37, { secondWinds: 2 });
    director.observe(state, FRAME, motion);
    expect(director.secondWind).toBeGreaterThan(0);
    director.observe(state, SECOND_WIND_SECONDS, motion);
    expect(director.secondWind).toBe(0);
  });

  it('jolts when tissue is lost', () => {
    const state = simFor();
    const director = watching(state);
    expect(director.jolt).toBe(0);
    state.tissue -= 1;
    director.observe(state, FRAME, 'full');
    expect(director.jolt).toBeGreaterThan(0);
  });
});

describe('Director: manners', () => {
  it('stands the idle clock still under reduced motion, and lets moves finish', () => {
    const state = simFor();
    const cell = addTower(state, 'mast', 0, SPOT.x, SPOT.y);
    const director = new Director();
    director.observe(state, FRAME, 'reduced');
    cell.flash = 0.18;
    director.observe(state, FRAME, 'reduced');
    const opening = director.moveProgress(0);
    director.observe(state, MOVE_SECONDS.mast / 2, 'reduced');

    expect(director.clock).toBe(0);
    expect(director.moveProgress(0)).toBeGreaterThan(opening);
  });

  it('reads a whole fight without leaving a mark on it', () => {
    const play = (watched: boolean): string => {
      const state = simFor();
      addTower(state, 'phago', 0, 118, 162);
      addTower(state, 'anti', 1, 170, 270);
      addTower(state, 'nk', 2, 198, 113);
      addTower(state, 'mem', 3, 240, 180);
      addTower(state, 'clot', 4, 210, 350);
      for (let i = 0; i < 8; i += 1) addEnemy(state, i % 2 === 0 ? 'staph' : 'virus', { distance: i * 25 });
      const director = new Director();
      for (let frame = 0; frame < 240; frame += 1) {
        step(state, FRAME);
        if (watched) director.observe(state, FRAME, 'full');
      }
      return hashState(state);
    };
    expect(play(true)).toBe(play(false));
  });
});
