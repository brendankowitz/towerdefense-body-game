import { isBuildPhase, isUnlocked } from '@game/commands';
import { CASE_BY_ID } from '@game/content/cases';
import { DEFENDERS } from '@game/content/defenders';
import { FEVER_BREAKS_PER_WAVE, FEVER_BURN_AT } from '@game/content/rules';
import { positionAt } from '@game/path';
import { canBreakFever } from '@game/systems/heat';
import { boardStats } from '@game/systems/stats';
import { isTagged } from '@game/systems/targeting';
import type { DefenderKind, SimState } from '@game/types';
import type { TipSet } from './lesson';

/** What a new player has done so far in their first fight. Each stays done, even once the board no longer shows it. */
export interface TipsDone {
  readonly placed: boolean;
  readonly tagged: boolean;
  readonly broke: boolean;
  /** Not a thing done, and it does not stay: whether this fever has been worth breaking and still is. */
  readonly feverish: boolean;
}

export const NOTHING_DONE: TipsDone = { placed: false, tagged: false, broke: false, feverish: false };

/** The one thing on the screen a tip is about. */
export type TipTarget =
  | { readonly on: 'spot'; readonly spot: number }
  | { readonly on: 'card'; readonly kind: DefenderKind }
  | { readonly on: 'start' }
  | { readonly on: 'fever' }
  /** The count a case rule keeps, in the strip the tip itself is in. */
  | { readonly on: 'count' }
  | { readonly on: 'board' };

export interface Tip {
  readonly text: string;
  readonly target: TipTarget;
}

/**
 * Degrees. A fever can be broken well before this, but for next to nothing: the payout is cubed, so a
 * player told at the first chance would learn to throw it away.
 */
export const FEVER_TIP_FROM = FEVER_BURN_AT - 1;

/** Degrees the fever falls before that tip goes again, or a body hovering at the mark would blink it. */
export const FEVER_TIP_SLACK = 0.5;

/** How finely the vessel is measured, in board units. Far less than any cell's reach. */
const PATH_STEP = 4;

/** How much of the vessel a cell of this kind would reach from here, in board units. */
function vesselInReach(state: SimState, kind: DefenderKind, matured: boolean, x: number, y: number): number {
  const { range } = boardStats(state, { kind, matured });
  let covered = 0;
  for (let along = 0; along <= state.path.total; along += PATH_STEP) {
    const [px, py] = positionAt(state.path, along);
    if (Math.hypot(px - x, py - y) <= range) covered += PATH_STEP;
  }
  return covered;
}

/** The free spot this kind reaches the most vessel from, or null when none reaches any. */
export function bestSpot(state: SimState, kind: DefenderKind): number | null {
  let best: number | null = null;
  let most = 0;
  CASE_BY_ID[state.caseId].spots.forEach(([x, y], spot) => {
    if (state.towers.some((tower) => tower.spotIndex === spot)) return;
    const covered = vesselInReach(state, kind, false, x, y);
    if (covered <= most) return;
    most = covered;
    best = spot;
  });
  return best;
}

/** Whether a cell stands where it can reach the vessel. */
function reaches(state: SimState, only?: DefenderKind): boolean {
  return state.towers.some(({ kind, matured, x, y }) => (
    (only === undefined || kind === only) && vesselInReach(state, kind, matured, x, y) > 0
  ));
}

export function isFeverish(done: { readonly feverish: boolean }, state: SimState): boolean {
  if (state.heat === null || !canBreakFever(state)) return false;
  return state.heat.temperature >= FEVER_TIP_FROM - (done.feverish ? FEVER_TIP_SLACK : 0);
}

/** Adds what the state shows was done. Hands back the same object when that is nothing new. */
export function noticeDone(done: TipsDone, state: SimState): TipsDone {
  const placed = done.placed || reaches(state);
  const tagged = done.tagged || state.enemies.some(isTagged);
  const broke = done.broke || state.fever > 0;
  const feverish = isFeverish(done, state);
  if (placed === done.placed && tagged === done.tagged && broke === done.broke && feverish === done.feverish) {
    return done;
  }
  return { placed, tagged, broke, feverish };
}

export function isAllDone(done: TipsDone): boolean {
  return done.placed && done.tagged && done.broke;
}

function placeTip(state: SimState): Tip | null {
  const { selected } = state;
  if (selected === null || state.energy < DEFENDERS[selected].cost) {
    if (state.energy < DEFENDERS.phago.cost) return null;
    return { text: 'Pick a cell to place.', target: { on: 'card', kind: 'phago' } };
  }
  const spot = bestSpot(state, selected);
  if (spot === null) return null;
  return { text: 'Tap the glowing spot: from there this cell reaches the vessel.', target: { on: 'spot', spot } };
}

function tagTip(state: SimState): Tip | null {
  if (reaches(state, 'anti')) {
    const canAdd = state.energy >= DEFENDERS.phago.cost && bestSpot(state, 'phago') !== null;
    return {
      text: canAdd ? 'Spend what is left on more cells, then start the wave.' : 'Start the wave when you are ready.',
      target: { on: 'start' },
    };
  }
  const spot = bestSpot(state, 'anti');
  if (spot === null || !isUnlocked(state, 'anti') || state.energy < DEFENDERS.anti.cost) return null;
  return state.selected === 'anti'
    ? { text: 'Place it where its circle covers the vessel.', target: { on: 'spot', spot } }
    : {
      // By the name on its card, which is what the player is looking for.
      text: `Pick ${DEFENDERS.anti.label}: germs it marks pay more and lose armour.`,
      target: { on: 'card', kind: 'anti' },
    };
}

/** The one tip that is both true and possible to follow right now, or null. */
export function tipFor(done: TipsDone, state: SimState): Tip | null {
  if (isBuildPhase(state)) {
    if (!done.placed) return placeTip(state);
    return done.tagged ? null : tagTip(state);
  }
  if (done.broke || !isFeverish(done, state)) return null;
  return {
    text: `Break the fever for energy before it burns tissue at ${String(FEVER_BURN_AT)}°. Each wave brings ${String(FEVER_BREAKS_PER_WAVE)} breaks, and you can save them.`,
    target: { on: 'fever' },
  };
}

export const FIRST_FIGHT: TipSet<TipsDone> = {
  start: NOTHING_DONE, notice: noticeDone, tip: tipFor, isLearned: isAllDone, isOver: isAllDone,
};
