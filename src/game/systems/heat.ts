import { CASE_BY_ID } from '../content/cases';
import { MUTATIONS, MUTATION_ORDER } from '../content/mutations';
import { PATHOGENS } from '../content/pathogens';
import {
  BODY_TEMPERATURE, BURST_ON_DEATH_RADIUS, FEVER_AFTER_BURN, FEVER_BREAK_FROM, FEVER_BURN_AT,
  FEVER_BREAKS_PER_WAVE, FEVER_BURN_INTERVAL, FEVER_COOLING, FEVER_HEALS_FROM, FEVER_HEALTH_PER_WAVE, FEVER_MAX, FEVER_PACE,
  FEVER_PAYOUT, FEVER_PER_KILL, FEVER_RELIEF_PACE, FEVER_SCALDS_FROM, TISSUE_PIPS, WELL_FED_AT,
  MUTATION_CHOICES,
} from '../content/rules';
import { twistOf, worksUnder } from '../content/twists';
import { createRng, mixSeed } from '../rng';
import { distance } from '../state';
import type { LossCause, Enemy, MutationId, PathogenKind, SimState } from '../types';
import { anyOf, factorOf, sumOf } from './effects';
import { canTag, isTagged } from './targeting';

/**
 * The fever: kills raise the body's temperature, temperature speeds up every cell on the board,
 * and past `FEVER_BURN_AT` it burns the tissue the player is defending. Breaking it (`breakFever`
 * in `commands.ts`) cashes the temperature in for energy and gives the speed up.
 *
 * Every function here does nothing when `state.heat` is null, which is a case played under the
 * rules every recorded clear rate was measured with.
 */

/** How far into the fever the body is: 0 at rest, 1 where it starts to burn, and never past it. */
export function feverShare(temperature: number): number {
  return Math.min(1, (temperature - BODY_TEMPERATURE) / (FEVER_BURN_AT - BODY_TEMPERATURE));
}

/**
 * How much faster than normal every cell runs this step.
 *
 * Squared so that the last degree carries most of the speed. A straight line was tried first, and
 * when to break a fever stopped being a decision: bailing out early cost next to nothing.
 */
export function feverPace(state: SimState): number {
  if (state.heat === null) return 1;
  // The relief of a break: the cells keep their speed for as long as the germs are slowed.
  const share = Math.max(feverShare(state.heat.temperature), state.fever > 0 ? FEVER_RELIEF_PACE : 0);
  return 1 + share * share * FEVER_PACE;
}

/**
 * How fast every cell runs this step, with everything that hurries all of them at once. The shares
 * multiply the fever's pace, so what they are worth grows with it.
 */
export function cellPace(state: SimState): number {
  const fed = Math.min(1, state.energy / WELL_FED_AT) * sumOf(state.heat, (effects) => effects.wellFed);
  const cornered = state.tissue === 1 ? sumOf(state.heat, (effects) => effects.lastStand) : 0;
  return feverPace(state) * (1 + fed) * (1 + cornered);
}

/**
 * Takes tissue, or the energy that stands in for it (`Effects.tissuePrice`). Everything that costs
 * a pip goes through here, so what pays for one pays for all of them.
 */
export function loseTissue(state: SimState, pips: number, cause: LossCause): void {
  const price = sumOf(state.heat, (effects) => effects.tissuePrice);
  for (let lost = 0; lost < pips; lost += 1) {
    if (state.heat !== null && price > 0 && state.energy >= price) {
      state.energy -= price;
      state.heat.reservesSpent += 1;
    } else {
      // Several germs can arrive on the step that ends the case. Only tissue that was there is lost.
      if (state.tissue > 0) state.losses[cause] += 1;
      state.tissue -= 1;
    }
  }
}

/**
 * The health a body arrives with. Everything that puts one on the board asks here — the queue, a
 * split and a relapse — so a germ and what it leaves behind are never priced on different scales.
 */
export function bodyHealth(state: SimState, kind: PathogenKind): number {
  if (state.heat === null) return PATHOGENS[kind].hp;
  return PATHOGENS[kind].hp * (1 + state.waveIndex * FEVER_HEALTH_PER_WAVE) * (1 + (state.heat.toughness ?? 0));
}

/** Energy for breaking a fever here. Cubed, for the same reason the pace is squared. */
export function feverPayout(temperature: number): number {
  const over = Math.max(0, temperature - BODY_TEMPERATURE);
  return Math.round(FEVER_PAYOUT * over * over * over);
}

/** Fevers the player can still break before the next wave brings more. */
export function breaksLeft(state: SimState): number {
  if (state.heat === null || twistOf(state).noBreaks === true) return 0;
  return Math.max(0, FEVER_BREAKS_PER_WAVE * (state.waveIndex + 1) - state.heat.breaks);
}

export function canBreakFever(state: SimState): boolean {
  return state.heat !== null && state.phase === 'wave' && state.heat.temperature >= FEVER_BREAK_FROM
    && breaksLeft(state) > 0;
}

/** One kill's worth of warmth. Called from `resolveDeaths`, so a leak warms nothing (D11). */
export function warmFromKill(state: SimState): void {
  const { heat } = state;
  if (heat === null) return;
  const gain = FEVER_PER_KILL * factorOf(heat, (effects) => effects.warmth);
  heat.temperature = Math.min(FEVER_MAX, heat.temperature + gain);
}

/**
 * Cooling, and the bill for staying too hot. A burn takes one pip and drops the temperature back
 * under the line, so a player who has not understood the gauge is charged in instalments.
 *
 * It never takes the last pip. Without that, the board the first case is meant to be won on lost
 * about a quarter of its games with nothing getting through at all, to a player whose only mistake
 * was not knowing what the gauge was for. A fever brings a body to the brink; germs end the case.
 */
export function applyFever(state: SimState, dt: number): void {
  const { heat } = state;
  if (heat === null) return;

  const cooling = FEVER_COOLING * factorOf(heat, (effects) => effects.cooling);
  heat.temperature = Math.max(BODY_TEMPERATURE, heat.temperature - cooling * dt);
  if (heat.temperature < FEVER_BURN_AT) return;

  heat.burnTimer += dt;
  if (heat.burnTimer < FEVER_BURN_INTERVAL * factorOf(heat, (effects) => effects.burnInterval)) return;

  heat.burnTimer = 0;
  heat.temperature = FEVER_AFTER_BURN;
  if (state.tissue > 1) loseTissue(state, 1, 'burn');
}

/**
 * Damage a tagged body throws at its neighbours as it dies. Returns whether it hurt anything, so
 * `resolveDeaths` knows to look again: a chain has to finish on the step that started it, or a
 * body killed by one would get a step of regeneration to climb back out of its own death.
 */
export function burstOnDeath(state: SimState, enemy: Enemy, dead: ReadonlySet<number>): boolean {
  if (state.heat === null || !isTagged(enemy)) return false;
  const damage = sumOf(state.heat, (effects) => effects.burstOnDeath);
  if (damage === 0) return false;

  let hurt = false;
  for (const other of state.enemies) {
    if (dead.has(other.id)) continue;
    if (distance(enemy.x, enemy.y, other.x, other.y) > BURST_ON_DEATH_RADIUS) continue;
    other.hp -= damage;
    hurt = true;
  }
  return hurt;
}

/** Breaking a fever with Cold sweat taken: the hotter it was, the harder it lands. */
export function sweatOut(state: SimState): void {
  if (state.heat === null) return;
  const damage = sumOf(state.heat, (effects) => effects.sweat) * feverShare(state.heat.temperature);
  if (damage === 0) return;
  for (const enemy of state.enemies) enemy.hp -= damage;
}

/** Tags every body that can carry one, for at least this long. */
function tagEverything(state: SimState, seconds: number): void {
  for (const enemy of state.enemies) {
    if (canTag(state, enemy)) enemy.tag = Math.max(enemy.tag, seconds);
  }
}

/** Wakes, empties and readies every cell, as if each had just been placed. What it learned stays. */
function readyCells(state: SimState): void {
  for (const tower of state.towers) {
    tower.stun = 0;
    if (tower.kind === 'phago') {
      tower.rest = 0;
      tower.digested = 0;
    } else if (tower.kind !== 'clot') {
      tower.cooldown = 0;
    }
  }
}

/** Everything else that breaking a fever has been given to do, while it is still up. */
export function rewardBreak(state: SimState): void {
  const { heat } = state;
  if (heat === null) return;
  tagEverything(state, sumOf(heat, (effects) => effects.flush));
  if (anyOf(heat, (effects) => effects.breakReadies)) {
    readyCells(state);
    heat.secondWinds += 1;
  }
  if (heat.temperature >= FEVER_HEALS_FROM) {
    const healed = Math.min(TISSUE_PIPS - state.tissue, sumOf(heat, (effects) => effects.breakHeals));
    state.tissue += healed;
    heat.tissueRegrown += healed;
  }
}

/** Damage a fever does by itself. Runs with the cells, so what it kills is buried on the same step. */
export function scaldBodies(state: SimState, dt: number): void {
  if (state.heat === null || state.heat.temperature < FEVER_SCALDS_FROM) return;
  const damage = sumOf(state.heat, (effects) => effects.scald) * dt;
  if (damage === 0) return;
  for (const enemy of state.enemies) enemy.hp -= damage;
}

/** Passes a dying body's tag to its neighbours. One that is still tagged keeps the tag it has. */
export function spreadTag(state: SimState, enemy: Enemy, dead: ReadonlySet<number>): void {
  if (!isTagged(enemy)) return;
  const seconds = sumOf(state.heat, (effects) => effects.contagion);
  if (seconds === 0) return;
  for (const other of state.enemies) {
    if (other.hp <= 0 || dead.has(other.id) || isTagged(other) || !canTag(state, other)) continue;
    if (distance(enemy.x, enemy.y, other.x, other.y) <= BURST_ON_DEATH_RADIUS) other.tag = seconds;
  }
}

function isUseful(state: SimState, id: MutationId): boolean {
  const { needs, against, afterBreak } = MUTATIONS[id];
  if (afterBreak === true && state.heat?.breaks === 0) return false;
  if (needs !== undefined && !state.towers.some((tower) => needs.includes(tower.kind))) return false;
  if (!worksUnder(twistOf(state), id)) return false;
  if (against === undefined) return true;
  const toCome = CASE_BY_ID[state.caseId].waves.slice(state.waveIndex + 1);
  return toCome.some((wave) => wave.some((entry) => against.includes(entry.kind)));
}

/**
 * Deals the picks for the wave just held.
 *
 * Seeded from the case's own heat seed and the wave rather than from `state.rngState`, which
 * `buildQueue` resets to the same value on every board of a case: drawn from that, every fight on
 * a case would offer the same three cards in the same order for ever.
 */
export function dealMutations(state: SimState): void {
  const { heat } = state;
  if (heat === null) return;

  const pool = MUTATION_ORDER.filter((id) => !heat.mutations.includes(id) && isUseful(state, id));
  const rng = createRng(mixSeed(heat.seed, state.waveIndex + 1));
  const offer: MutationId[] = [];
  const choices = MUTATION_CHOICES + sumOf(heat, (effects) => effects.choices);
  while (offer.length < choices && pool.length > 0) {
    offer.push(...pool.splice(Math.floor(rng.next() * pool.length), 1));
  }
  heat.offer = offer;
}
