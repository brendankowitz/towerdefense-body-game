import type { PatientId, StrainId } from '../types';
import type { Effects } from './mutations';

/**
 * Whose body a run is fought in. A patient is the same season with one thing better and one thing
 * worse, and lasts for the whole run.
 *
 * `effects` reach the simulation, through the same functions as a mutation's. The rest belongs to
 * the run: what the body already remembers, how much it learns, and what it starts with in the bank.
 */
export interface Patient {
  readonly id: PatientId;
  readonly name: string;
  readonly text: string;
  /** The part of `text` that matters to one fight by itself, where the rest is about the run. */
  readonly inOneFight?: string;
  readonly effects: Effects;
  /** What a new body has already earned of each strain, on the scale `IMMUNITY_MAX` ends. */
  readonly immunity: Readonly<Record<StrainId, number>>;
  /** Immunity a clear is worth. */
  readonly learns: number;
  /** What the run opens with. Absent is `FRESH_PROFILE.bank`. */
  readonly bank?: number;
}

const NOTHING_LEARNED = { staph: 0, film: 0, virus: 0 } as const;

/** One factor for everything a cell does over time: a wait this much longer, a bite this much weaker. */
const SLOWER = 1.1;

export const PATIENTS: { readonly [K in PatientId]: Patient } = {
  ordinary: {
    id: 'ordinary', name: 'Ordinary body',
    text: 'Nothing special, and nothing wrong with it.',
    effects: {},
    immunity: NOTHING_LEARNED,
    learns: 1,
  },
  marathoner: {
    id: 'marathoner', name: 'Marathoner',
    text: 'Kills raise the fever 60% faster. It also fades twice as fast between them.',
    effects: { warmth: 1.6, cooling: 2 },
    immunity: NOTHING_LEARNED,
    learns: 1,
  },
  toddler: {
    id: 'toddler', name: 'Toddler',
    text: 'Every clear teaches twice as much. Every case starts with one tissue already lost.',
    inOneFight: 'Starts with one tissue already lost.',
    effects: { tissue: -1 },
    immunity: NOTHING_LEARNED,
    learns: 2,
  },
  grandparent: {
    id: 'grandparent', name: 'Grandparent',
    text: 'Remembers a little of every strain from the first day. Every cell that attacks is slower.',
    effects: {
      stats: {
        phago: { dps: 1 / SLOWER },
        anti: { rate: SLOWER },
        nk: { rate: SLOWER },
        mast: { rate: SLOWER },
        mem: { rate: SLOWER },
      },
    },
    immunity: { staph: 1, film: 1, virus: 1 },
    learns: 1,
  },
};

export const PATIENT_ORDER: readonly PatientId[] = ['ordinary', 'marathoner', 'toddler', 'grandparent'];
