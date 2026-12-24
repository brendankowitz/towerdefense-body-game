import { callUp } from './arrivals';
import { CASE_BY_ID } from './content/cases';
import { DEFENDERS, DEFENDER_ORDER } from './content/defenders';
import { maturedFormOf, type MaturedForm } from './content/maturation';
import { MUTATIONS } from './content/mutations';
import { twistOf } from './content/twists';
import {
  BODY_TEMPERATURE, FEVER_BREAK_SLOW, FEVER_LEFT, FEVER_LEFT_MAX, NAP_SECONDS, NAP_WAIT_SECONDS,
  REABSORB_REFUND, SPAWN_FIRST_DELAY, TISSUE_PIPS, TOWER_MAX_HP,
} from './content/rules';
import { createSimState, defaultSelection, hasRule } from './state';
import { resolveDeaths } from './systems/deaths';
import { sumOf } from './systems/effects';
import { canBreakFever, feverPayout, feverShare, rewardBreak, sweatOut } from './systems/heat';
import { buildQueue } from './systems/spawn';
import { isDigesting, maturationOffer } from './systems/stats';
import type { DefenderKind, MutationId, Phase, SimState, Tower } from './types';

/**
 * When the board may be rearranged. Placing, reabsorbing and maturing all answer to this, and
 * so does picking a cell up off the dock: a cell placed mid-wave is an emergency buy no rule
 * grants, and one pulled out mid-wave would be free to farm and replace. Neither is a decision,
 * and placing is the half that adds power — the wound rule's "energy drains until a clot exists"
 * only forces an opening purchase if the purchase cannot be deferred into the wave.
 *
 * Takes the phase rather than the state so the HUD snapshot satisfies it too — the rule is
 * stated once and the chrome cannot drift out of step with what the commands will accept.
 */
export function isBuildPhase(state: { readonly phase: Phase }): boolean {
  return state.phase === 'build' || state.phase === 'built';
}

export function isUnlocked(state: SimState, kind: DefenderKind): boolean {
  return state.day - 1 >= DEFENDERS[kind].unlock;
}

/** Why this cell cannot be placed at all just now, whatever it costs, or null. */
export type Refusal = 'locked' | 'banned' | 'used' | 'full';

export function refusalOf(state: SimState, kind: DefenderKind): Refusal | null {
  if (!isUnlocked(state, kind)) return 'locked';
  const { without, oneOfEach, cells } = twistOf(state);
  if (without === kind) return 'banned';
  if (oneOfEach === true && state.towers.some((tower) => tower.kind === kind)) return 'used';
  if (cells !== undefined && state.towers.length >= cells) return 'full';
  return null;
}

export function unlockedDefenders(state: SimState): readonly DefenderKind[] {
  return DEFENDER_ORDER.filter((kind) => isUnlocked(state, kind));
}

export function selectDefender(state: SimState, kind: DefenderKind): void {
  if (!isBuildPhase(state)) return;
  const refusal = refusalOf(state, kind);
  // With the board full a cell can still be picked, to see how far it would reach.
  if (refusal !== null && refusal !== 'full') return;
  state.selected = state.selected === kind ? null : kind;
}

function createTower(kind: DefenderKind, spotIndex: number, x: number, y: number): Tower {
  const base = { spotIndex, x, y, hp: TOWER_MAX_HP, stun: 0, nap: 0, matured: false };
  switch (kind) {
    case 'phago': return { ...base, kind, holdingEnemyId: null, digested: 0, rest: 0 };
    case 'clot': return { ...base, kind };
    case 'anti': return { ...base, kind, cooldown: 0 };
    case 'nk': return { ...base, kind, cooldown: 0 };
    case 'mast': return { ...base, kind, cooldown: 0, flash: 0 };
    case 'mem': return { ...base, kind, cooldown: 0, xp: 0 };
  }
}

/** Returns true when a defender was actually placed. Build phase only. */
export function placeDefender(state: SimState, spotIndex: number): boolean {
  if (!isBuildPhase(state)) return false;

  const kind = state.selected;
  if (kind === null || refusalOf(state, kind) !== null) return false;

  const spot = CASE_BY_ID[state.caseId].spots[spotIndex];
  if (spot === undefined) return false;
  if (state.towers.some((tower) => tower.spotIndex === spotIndex)) return false;

  const stats = DEFENDERS[kind];
  if (state.energy < stats.cost) return false;

  state.towers.push(createTower(kind, spotIndex, spot[0], spot[1]));
  state.energy -= stats.cost;
  // That was the only one of its kind, so there is nothing left in hand to place.
  if (refusalOf(state, kind) === 'used') state.selected = null;
  return true;
}

export function towerAt(state: SimState, spotIndex: number): Tower | null {
  return state.towers.find((tower) => tower.spotIndex === spotIndex) ?? null;
}

/** Everything paid for this cell so far: its placement, plus its maturation if it was grown. */
function totalSpent(tower: Tower): number {
  const form = tower.matured ? maturedFormOf(tower.kind) : null;
  return DEFENDERS[tower.kind].cost + (form?.cost ?? 0);
}

/**
 * The refund rule on its own. Whole units only, and never more than went in: energy is spent
 * and displayed in whole units everywhere else, so a refund fraction that lands off one would
 * otherwise leave a fractional balance behind the moment a cost is retuned.
 */
export function refundOf(spent: number): number {
  return Math.floor(spent * REABSORB_REFUND);
}

/** What the body gets back for reabsorbing this cell. */
export function reabsorbValue(tower: Tower): number {
  return refundOf(totalSpent(tower));
}

/** The form the cell on this spot can still be grown into, or null. */
export function maturationAt(state: SimState, spotIndex: number): MaturedForm | null {
  const tower = towerAt(state, spotIndex);
  return tower === null || twistOf(state).noGrowing === true ? null : maturationOffer(tower, state.day - 1);
}

/** Returns true when a cell was actually taken back. Build phase only. */
export function reabsorbDefender(state: SimState, spotIndex: number): boolean {
  if (!isBuildPhase(state)) return false;

  const index = state.towers.findIndex((tower) => tower.spotIndex === spotIndex);
  const tower = state.towers[index];
  if (tower === undefined || twistOf(state).noTakeBacks === true) return false;

  state.towers.splice(index, 1);
  state.energy += reabsorbValue(tower);
  return true;
}

/** Returns true when a cell was actually grown. Build phase only, and only ever once. */
export function matureDefender(state: SimState, spotIndex: number): boolean {
  if (!isBuildPhase(state)) return false;

  const tower = towerAt(state, spotIndex);
  const form = maturationAt(state, spotIndex);
  if (tower === null || form === null) return false;
  if (state.energy < form.cost) return false;

  tower.matured = true;
  state.energy -= form.cost;
  return true;
}

/**
 * Whether a tap would send this cell to sleep now. A clot does nothing it could leave off, and a cell
 * already sleeping off a meal would only waste its nap.
 */
export function canNap(state: SimState, tower: Tower): boolean {
  return state.phase === 'wave' && hasRule(state, 'allergy')
    && tower.kind !== 'clot' && tower.nap <= 0 && !isDigesting(state, tower);
}

/**
 * Sends a cell to sleep for a moment. Only where killing is what costs the player: cells choose their
 * own targets, so without this the rule could be understood and still not be acted on. Anywhere else
 * a stray tap would only lose a fight.
 *
 * A mouthful is let go rather than finished, because finishing it is the kill the player is refusing.
 */
export function takeNap(state: SimState, spotIndex: number): boolean {
  const tower = towerAt(state, spotIndex);
  if (tower === null || !canNap(state, tower)) return false;

  tower.nap = NAP_SECONDS + NAP_WAIT_SECONDS;
  if (tower.kind === 'phago') tower.holdingEnemyId = null;
  return true;
}

export function startWave(state: SimState): void {
  if (!isBuildPhase(state)) return;

  state.queue = buildQueue(state);
  state.spawnTimer = SPAWN_FIRST_DELAY;
  state.phase = 'wave';
  state.selected = null;
  state.fever = 0;
  state.waveKills = 0;
  state.waveLeaks = 0;
  state.result = null;
  callUp(state);
  if (state.heat !== null) {
    const warm = BODY_TEMPERATURE + sumOf(state.heat, (effects) => effects.warmStart);
    state.heat.temperature = Math.max(state.heat.temperature, warm);
  }
}

/**
 * "Next wave" from the result sheet. Only a held wave has a next one — a finished case is over,
 * and a running wave has not been held yet. Unspent energy carries over untouched.
 */
export function advanceToNextWave(state: SimState): void {
  if (state.phase !== 'built') return;
  if (state.heat !== null && state.heat.offer.length > 0) return;

  state.waveIndex += 1;
  state.phase = 'build';
  state.result = null;
  const first = defaultSelection(state);
  state.selected = refusalOf(state, first) === 'used' ? null : first;
}

/** "Try this case again" — a fresh board, keeping nothing but what the profile already holds. */
export function restartCase(state: SimState): SimState {
  return createSimState({
    caseId: state.caseId,
    immunity: state.immunity,
    day: state.day,
    totalKills: state.totalKills,
    twist: state.twist,
    ...(state.heat === null ? {} : {
      heat: {
        seed: state.heat.seed, patient: state.heat.patient, kept: state.heat.kept, toughness: state.heat.toughness ?? 0,
      },
    }),
  });
}

/**
 * Cashes the fever in: energy, a few seconds of slowed bodies that the cells work at full speed
 * through, and an overreaction calmed. Most of the warmth goes, and has to be earned again.
 * Returns what it paid, zero when there was no fever worth breaking.
 */
export function breakFever(state: SimState): number {
  if (state.heat === null || !canBreakFever(state)) return 0;

  const over = state.heat.temperature - BODY_TEMPERATURE;
  const payout = feverPayout(state.heat.temperature);
  // The hotter it was, the more of an overreaction goes with it.
  const calm = 1 - feverShare(state.heat.temperature);
  // Settled here rather than left for the next step, which moves bodies before it buries them: a
  // spore would regenerate out of its own death and a body near the end would still leak. Done
  // while the fever is still up, so what these kills are worth in warmth goes with it.
  state.heat.breaks += 1;
  rewardBreak(state);
  sweatOut(state);
  resolveDeaths(state, new Set());
  state.energy += payout;
  // Never shorter than what is left of the last one: with Embers a second break can follow at once.
  state.fever = Math.max(state.fever, FEVER_BREAK_SLOW * over * over);
  state.heat.temperature = BODY_TEMPERATURE
    + Math.max(Math.min(FEVER_LEFT * over, FEVER_LEFT_MAX), over * sumOf(state.heat, (effects) => effects.embers));
  state.heat.burnTimer = 0;
  state.inflammation = Math.floor(state.inflammation * calm);
  return payout;
}

/** Takes one of the picks on offer and discards the rest. The next wave waits on this. */
export function takeMutation(state: SimState, id: MutationId): boolean {
  const { heat } = state;
  if (heat === null || !heat.offer.includes(id)) return false;

  const mutation = MUTATIONS[id];
  heat.mutations = [...heat.mutations, id];
  heat.offer = [];
  state.energy += mutation.energy ?? 0;
  state.tissue = Math.min(TISSUE_PIPS, state.tissue + (mutation.tissue ?? 0));
  return true;
}

export function toggleSpeed(state: SimState): void {
  state.fast = !state.fast;
}
