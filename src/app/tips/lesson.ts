import type { SimState } from '@game/types';
import type { Tip } from './tips';

/** What one thing the game teaches is made of. The simulation is only ever read. */
export interface TipSet<Done> {
  readonly start: Done;
  /** Adds what the state shows. Hands back the same object when that is nothing new. */
  readonly notice: (done: Done, state: SimState) => Done;
  /** The one tip that is both true and possible to follow right now, or null. */
  readonly tip: (done: Done, state: SimState) => Tip | null;
  /** Whether it has been taught, and need not be again. */
  readonly isLearned: (done: Done) => boolean;
  /** Whether there is nothing left to say in this fight. */
  readonly isOver: (done: Done) => boolean;
}

/** A set of tips and how far through it the player is. A new one each time that changes. */
export interface Lesson {
  readonly notice: (state: SimState) => Lesson;
  readonly tip: (state: SimState) => Tip | null;
  readonly isLearned: boolean;
  readonly isOver: boolean;
}

export function lesson<Done>(set: TipSet<Done>, done: Done = set.start): Lesson {
  const self: Lesson = {
    notice: (state) => {
      const next = set.notice(done, state);
      return next === done ? self : lesson(set, next);
    },
    tip: (state) => set.tip(done, state),
    isLearned: set.isLearned(done),
    isOver: set.isOver(done),
  };
  return self;
}
