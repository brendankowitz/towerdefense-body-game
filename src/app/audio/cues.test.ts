import { describe, expect, it } from 'vitest';
import { breakFever, placeDefender, startWave, takeMutation } from '@game/commands';
import { BODY_TEMPERATURE, FEVER_BURN_AT, STEP_SECONDS } from '@game/content/rules';
import { createSimState } from '@game/state';
import { step } from '@game/step';
import type { CaseId, DefenderKind, SimState } from '@game/types';
import { listen, type Cue, type CueName, type Heard } from './cues';

function board(caseId: CaseId = 'forearm', heat = false): SimState {
  const state = createSimState({
    caseId,
    immunity: { staph: 0, film: 0, virus: 0 },
    day: 10,
    totalKills: 0,
    ...(heat ? { heat: { seed: 7 } } : {}),
  });
  state.energy = 10_000;
  return state;
}

/** Listens across a series of changes, the way the frame callback does. */
function ear(state: SimState) {
  let heard: Heard | null = null;
  const hear = (elapsed = STEP_SECONDS): readonly Cue[] => {
    const result = listen(heard, state, elapsed);
    heard = result.heard;
    return result.cues;
  };
  hear();
  return { hear, names: (elapsed?: number): CueName[] => hear(elapsed).map((cue) => cue.name) };
}

function place(state: SimState, kind: DefenderKind, spot: number): void {
  state.selected = kind;
  expect(placeDefender(state, spot)).toBe(true);
}

/** Plays a whole wave frame by frame and returns every cue name heard, with how often. */
function playWave(state: SimState): Map<CueName, number> {
  const { names } = ear(state);
  const count = new Map<CueName, number>();
  startWave(state);
  for (let i = 0; i < 60 * 200 && state.phase === 'wave'; i += 1) {
    step(state, STEP_SECONDS);
    for (const name of names()) count.set(name, (count.get(name) ?? 0) + 1);
  }
  return count;
}

describe('listen', () => {
  it('is silent on the first frame and on a frame in which nothing changed', () => {
    const state = board();
    place(state, 'phago', 0);
    expect(listen(null, state, 0).cues).toEqual([]);
    expect(ear(state).names()).toEqual([]);
  });

  it('never writes to the simulation it listens to', () => {
    const state = board('forearm', true);
    place(state, 'anti', 0);
    startWave(state);
    const { hear } = ear(state);
    for (let i = 0; i < 600; i += 1) step(state, STEP_SECONDS);
    const before = JSON.stringify(state);
    hear();
    expect(JSON.stringify(state)).toBe(before);
  });

  it('hears a cell being placed', () => {
    const state = board();
    const { names } = ear(state);
    place(state, 'phago', 0);
    expect(names()).toEqual(['place']);
    expect(names()).toEqual([]);
  });

  it.each<[DefenderKind, CueName]>([
    ['phago', 'phago'], ['anti', 'anti'], ['nk', 'nk'], ['mast', 'mast'], ['mem', 'mem'],
  ])('hears a %s cell act', (kind, cue) => {
    const state = board();
    for (let spot = 0; spot < 5; spot += 1) place(state, kind, spot);
    expect(playWave(state).get(cue) ?? 0).toBeGreaterThan(0);
  });

  it('hears a swallow from a phagocyte, a camera from a memory cell, and leaks getting through', () => {
    const eaters = board();
    for (let spot = 0; spot < 5; spot += 1) place(eaters, 'phago', spot);
    expect(playWave(eaters).get('gulp') ?? 0).toBeGreaterThan(0);

    const learners = board();
    for (let spot = 0; spot < 5; spot += 1) place(learners, 'mem', spot);
    expect(playWave(learners).get('snap') ?? 0).toBeGreaterThan(0);

    const nobody = playWave(board());
    expect(nobody.get('leak') ?? 0).toBeGreaterThan(0);
    expect(nobody.get('pop')).toBeUndefined();
    // However the wave ends, it is announced once.
    expect((nobody.get('waveHeld') ?? 0) + (nobody.get('caseLost') ?? 0)).toBe(1);
  });

  it('raises the pitch of a run of kills and drops back after a pause', () => {
    const state = board();
    const { hear } = ear(state);
    const pitchOfKill = (elapsed: number): number => {
      state.totalKills += 1;
      return hear(elapsed).find((cue) => cue.name === 'pop')?.pitch ?? Number.NaN;
    };
    const first = pitchOfKill(0.1);
    expect(pitchOfKill(0.1)).toBeGreaterThan(first);
    hear(5);
    expect(pitchOfKill(0.1)).toBe(first);
  });

  it('beats faster and harder the higher the fever, and not at all without one', () => {
    const beats = (temperature: number): readonly Cue[] => {
      const state = board('forearm', true);
      startWave(state);
      const { hear } = ear(state);
      if (state.heat === null) throw new Error('no heat');
      state.heat.temperature = temperature;
      return Array.from({ length: 600 }, () => hear()).flat().filter((cue) => cue.name === 'heartbeat');
    };
    const mild = beats(BODY_TEMPERATURE + 1);
    const high = beats(FEVER_BURN_AT);
    expect(beats(BODY_TEMPERATURE)).toHaveLength(0);
    expect(mild.length).toBeGreaterThan(0);
    expect(high.length).toBeGreaterThan(mild.length);
    expect(high[0]?.strength ?? 0).toBeGreaterThan(mild[0]?.strength ?? 0);
  });

  it('hears tissue burn under a fever, including on the last pip which it spares', () => {
    for (const tissue of [5, 1]) {
      const state = board('forearm', true);
      startWave(state);
      // Nothing comes, so the only thing that can happen is the burn.
      state.queue = ['staph'];
      state.spawnTimer = 1000;
      state.tissue = tissue;
      if (state.heat === null) throw new Error('no heat');
      state.heat.temperature = FEVER_BURN_AT + 0.5;
      const { names } = ear(state);
      const all: CueName[] = [];
      for (let i = 0; i < 60 * 8; i += 1) {
        step(state, STEP_SECONDS);
        all.push(...names());
      }
      expect(all.filter((name) => name === 'burn')).toHaveLength(1);
    }
  });

  it('hears energy spent in place of tissue as the burn it was', () => {
    const state = board('forearm', true);
    const { names } = ear(state);
    if (state.heat === null) throw new Error('Expected a case played with a fever');
    state.heat.reservesSpent += 1;
    expect(names()).toContain('burn');
    expect(names()).not.toContain('burn');
  });

  it('tells breaking a fever apart from burning', () => {
    const hot = board('forearm', true);
    startWave(hot);
    if (hot.heat === null) throw new Error('no heat');
    hot.heat.temperature = FEVER_BURN_AT;
    hot.heat.burnTimer = 1;
    const broken = ear(hot);
    breakFever(hot);
    // The heartbeat goes on under it: breaking a fever leaves the body warm.
    const heard = broken.names();
    expect(heard).toContain('feverBreak');
    expect(heard).not.toContain('burn');
  });

  it('hears a mutation being taken', () => {
    const state = board('forearm', true);
    if (state.heat === null) throw new Error('no heat');
    state.heat.offer = ['scarTissue'];
    const { names } = ear(state);
    expect(takeMutation(state, 'scarTissue')).toBe(true);
    expect(names()).toEqual(['mutation']);
  });

  it.each([['wave', 'waveHeld'], ['case', 'caseWon'], ['lost', 'caseLost']] as const)(
    'announces the result %s once', (result, cue) => {
      const state = board();
      const { names } = ear(state);
      state.result = result;
      expect(names()).toEqual([cue]);
      expect(names()).toEqual([]);
    },
  );
});
