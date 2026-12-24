import { PATHOGENS } from './content/pathogens';
import {
  FEVER_BREAK_FROM, FEVER_BURN_AT, SCORE_PER_ENERGY, SCORE_PER_REWARD, SCORE_PER_TISSUE, TISSUE_PIPS,
} from './content/rules';
import type { PathogenKind, SimState } from './types';

/**
 * The daily's score. Holding a fever at the edge is the risk this game is about, so that is what pays:
 * a kill counts for more the hotter the body is. A case sends a fixed set of germs, so there is nothing
 * to be had by dragging a wave out.
 */

/** What a kill's worth is multiplied by at this temperature. */
export function heatMultiplier(temperature: number): 1 | 2 | 3 {
  if (temperature >= FEVER_BURN_AT) return 3;
  return temperature >= FEVER_BREAK_FROM ? 2 : 1;
}

export function killPoints(kind: PathogenKind, temperature: number): number {
  return PATHOGENS[kind].reward * SCORE_PER_REWARD * heatMultiplier(temperature);
}

export interface Score {
  readonly kills: number;
  readonly tissue: number;
  readonly energy: number;
  readonly total: number;
}

/** What a fight that is over came to. */
export function scoreOf(state: SimState): Score {
  const kills = state.heat?.points ?? 0;
  const tissue = Math.min(TISSUE_PIPS, Math.max(0, state.tissue)) * SCORE_PER_TISSUE;
  const energy = Math.max(0, Math.floor(state.energy)) * SCORE_PER_ENERGY;
  return { kills, tissue, energy, total: kills + tissue + energy };
}
