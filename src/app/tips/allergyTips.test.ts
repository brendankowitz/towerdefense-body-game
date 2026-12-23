import { describe, expect, it } from 'vitest';
import { breakFever, startWave } from '@game/commands';
import { FEVER_BREAK_FROM, INFLAMMATION_PER_PIP, NAP_SECONDS } from '@game/content/rules';
import { createFreshProfile } from '@game/progression';
import { createSimState } from '@game/state';
import { applyInflammation } from '@game/systems/hazards';
import { addTower } from '@game/testing';
import type { SimState } from '@game/types';
import { ALLERGY_TIPS } from './allergyTips';
import { lesson, type Lesson } from './lesson';
import { FEVER_TIP_FROM } from './tips';

function hayFever(): SimState {
  const { immunity } = createFreshProfile();
  return createSimState({
    caseId: 'sinus', immunity, day: 5, totalKills: 0, heat: { seed: 1, patient: 'ordinary', kept: [] },
  });
}

/** Kills until the count stands here, looking after each as the screen does. */
function countTo(from: Lesson, state: SimState, count: number): Lesson {
  let now = from;
  while (state.inflammation !== count) {
    applyInflammation(state);
    now = now.notice(state);
  }
  return now;
}

function heatTo(state: SimState, temperature: number): void {
  if (state.heat === null) throw new Error('no fever in this case');
  state.heat.temperature = temperature;
}

describe('the tips of a first allergy', () => {
  it('opens with what is backwards about it, until the first wave starts', () => {
    const state = hayFever();
    const start = lesson(ALLERGY_TIPS);
    expect(start.tip(state)?.text).toContain('Pollen is harmless');
    startWave(state);
    expect(start.notice(state)).toBe(start);
    expect(start.tip(state)).toBeNull();
    expect(start.isLearned).toBe(false);
  });

  it('does not open again once the first wave is held', () => {
    const state = hayFever();
    startWave(state);
    state.phase = 'built';
    expect(lesson(ALLERGY_TIPS).tip(state)).toBeNull();
  });

  it('points at the count from the first kill, and then it is learned', () => {
    const state = hayFever();
    startWave(state);
    const now = countTo(lesson(ALLERGY_TIPS), state, 1);
    expect(now.tip(state)?.target).toEqual({ on: 'count' });
    // Nothing here could nap, a clot included, so it is not asked for.
    addTower(state, 'clot', 0);
    expect(now.tip(state)?.text).toContain(`At ${String(INFLAMMATION_PER_PIP)}`);
    addTower(state, 'anti', 1);
    expect(now.tip(state)?.text).toContain(`naps ${String(NAP_SECONDS)} seconds`);
    expect(now.isLearned).toBe(true);
    expect(now.isOver).toBe(false);
  });

  it('says nothing over the count once it has cost tissue', () => {
    const state = hayFever();
    startWave(state);
    const now = countTo(countTo(lesson(ALLERGY_TIPS), state, INFLAMMATION_PER_PIP - 1), state, 0);
    expect(state.losses.overreaction).toBe(1);
    expect(now.tip(state)).toBeNull();
  });

  it('points at the fever only when it is hot and the count is high, and is over when it is broken', () => {
    const state = hayFever();
    startWave(state);
    let now = countTo(lesson(ALLERGY_TIPS), state, INFLAMMATION_PER_PIP / 2);
    heatTo(state, FEVER_TIP_FROM);
    now = now.notice(state);
    expect(now.tip(state)?.target).toEqual({ on: 'count' });

    now = countTo(now, state, INFLAMMATION_PER_PIP / 2 + 1);
    expect(now.tip(state)?.target).toEqual({ on: 'fever' });
    // It could be broken here, but it would calm next to nothing.
    heatTo(state, FEVER_BREAK_FROM);
    expect(now.notice(state).tip(state)?.target).toEqual({ on: 'count' });

    now = countTo(now, state, 0);
    now = countTo(now, state, INFLAMMATION_PER_PIP - 1);
    heatTo(state, FEVER_TIP_FROM);
    now = now.notice(state);
    expect(now.tip(state)?.target).toEqual({ on: 'fever' });
    breakFever(state);
    now = now.notice(state);
    expect(now.isOver).toBe(true);
    expect(now.tip(state)).toBeNull();
  });
});
