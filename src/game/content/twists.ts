import type { CaseId, DefenderKind, MutationId, TwistId } from '../types';
import { MUTATIONS } from './mutations';

/**
 * The daily fight's rules: each takes away something a player leans on, so that yesterday's way of winning
 * is not today's. One to a day, and only there. A run never has one.
 */
export interface Twist {
  readonly id: TwistId;
  readonly name: string;
  /** One sentence, for the day's own screen. */
  readonly text: string;
  /** A cell that cannot be placed. */
  readonly without?: DefenderKind;
  /** The most cells that can stand at once. */
  readonly cells?: number;
  /** No two cells of a kind. */
  readonly oneOfEach?: true;
  readonly noGrowing?: true;
  readonly noTakeBacks?: true;
  /** Everything there is to spend, from the first wave: neither a kill nor a held wave pays. */
  readonly budget?: number;
  /** The fever cannot be broken at all. */
  readonly noBreaks?: true;
  /**
   * Cases it is never played on. Random boards won about one in 50 of them under it, or fewer,
   * on `tests/sweep/daily.sweep.ts`; or, for sinus, the case's own advice is what the rule forbids.
   */
  readonly avoid?: readonly CaseId[];
}

export const TWISTS: Readonly<Record<TwistId, Twist>> = {
  noPhagocytes: {
    id: 'noPhagocytes', name: 'No phagocytes',
    text: 'The cell everybody starts with is off today. Find another way to clear the vessel.',
    without: 'phago',
    avoid: ['sinus'],
  },
  threeCells: {
    id: 'threeCells', name: 'Three cells',
    text: 'Only three cells can stand at once. Choose which, and at which junctions.',
    cells: 3,
    avoid: ['relapse', 'measles', 'stomach', 'bronchitis'],
  },
  oneOfEach: {
    id: 'oneOfEach', name: 'One of each',
    text: 'No two cells the same.',
    oneOfEach: true,
    avoid: ['measles', 'blister'],
  },
  noGrowing: {
    id: 'noGrowing', name: 'No growing',
    text: 'Cells stay as you placed them. None can be grown.',
    noGrowing: true,
  },
  noTakeBacks: {
    id: 'noTakeBacks', name: 'No take-backs',
    text: 'A cell you place is there to stay. None can be reabsorbed.',
    noTakeBacks: true,
  },
  fixedBudget: {
    id: 'fixedBudget', name: 'Fixed budget',
    text: 'All your energy comes at the start. Kills and held waves pay nothing; only breaking the fever does.',
    budget: 600,
  },
  stubbornFever: {
    id: 'stubbornFever', name: 'Stubborn fever',
    text: 'The fever cannot be broken. Go easy on the kills, or burn.',
    noBreaks: true,
    avoid: ['sinus'],
  },
};

export const TWIST_ORDER = Object.keys(TWISTS) as readonly TwistId[];

const NO_TWIST: Partial<Twist> = {};

/** The rule a fight is played under. Empty for every fight but a daily. */
export function twistOf(state: { readonly twist: TwistId | null }): Partial<Twist> {
  return state.twist === null ? NO_TWIST : TWISTS[state.twist];
}

/** Whether a mutation goes with a rule: neither blank under it nor a way round it. */
export function worksUnder({ noBreaks, without, budget }: Partial<Twist>, id: MutationId): boolean {
  const { needs, afterBreak, bounty, energy } = MUTATIONS[id];
  if (noBreaks === true && afterBreak === true) return false;
  if (budget !== undefined && (bounty !== undefined || energy !== undefined)) return false;
  return without === undefined || needs === undefined || needs.some((kind) => kind !== without);
}
