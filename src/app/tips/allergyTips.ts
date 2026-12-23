import { INFLAMMATION_PER_PIP, NAP_SECONDS } from '@game/content/rules';
import type { SimState } from '@game/types';
import type { TipSet } from './lesson';
import { isFeverish } from './tips';

/** How far a player's first allergy has got. */
export interface AllergyDone {
  /** Whether a kill has been seen to count. */
  readonly counted: boolean;
  /** Whether the count has been seen to cost tissue, which says the rest of it. */
  readonly charged: boolean;
  /** Whether a fever has been broken. */
  readonly broke: boolean;
  /** Not a thing done, and it does not stay: whether this fever is worth breaking. */
  readonly feverish: boolean;
}

/**
 * The one case where killing is what costs the player, which nothing before it has taught them to
 * expect. Learned at the first kill that counts: a player who has seen that has had all of it but the
 * way out, and the way out is said again by the strip itself whenever it applies.
 */
export const ALLERGY_TIPS: TipSet<AllergyDone> = {
  start: { counted: false, charged: false, broke: false, feverish: false },
  notice: (done, state) => {
    const counted = done.counted || state.inflammation > 0 || state.losses.overreaction > 0;
    const charged = done.charged || state.losses.overreaction > 0;
    const broke = done.broke || state.fever > 0;
    const feverish = isFeverish(done, state);
    if (counted === done.counted && charged === done.charged && broke === done.broke && feverish === done.feverish) {
      return done;
    }
    return { counted, charged, broke, feverish };
  },
  tip: (done, state) => {
    // Not once the first wave is held, which is still a time to build but is after the lesson.
    if (state.phase === 'build' && state.waveIndex === 0) return OPENING;
    if (state.phase !== 'wave') return null;
    // Only a hot fever takes much of the count with it, so not at the first chance to break one.
    if (!done.broke && done.feverish && isCountHigh(state)) {
      return { text: 'Break the fever: it calms the inflammation too.', target: { on: 'fever' } };
    }
    if (!done.counted || done.charged) return null;
    // A clot cannot nap, so a board of nothing else is told what the count is for instead.
    const canRest = state.towers.some(({ kind }) => kind !== 'clot');
    return {
      text: canRest
        ? `Each kill inflames you. Tap a cell: it naps ${String(NAP_SECONDS)} seconds.`
        : `Each kill inflames you. At ${String(INFLAMMATION_PER_PIP)} you lose tissue.`,
      target: { on: 'count' },
    };
  },
  isLearned: (done) => done.counted,
  isOver: (done) => done.charged && done.broke,
};

const OPENING = {
  text: 'Pollen is harmless. Killing it is what hurts you. Tag marks only real germs.', target: { on: 'board' },
} as const;

/** More than half way to the next pip, which is when calming it starts to be worth a fever. */
export function isCountHigh(state: SimState): boolean {
  return state.inflammation > INFLAMMATION_PER_PIP / 2;
}
