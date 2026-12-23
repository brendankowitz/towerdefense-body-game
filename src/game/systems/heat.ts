import { DEFENDERS } from '../content/defenders';
import { MUTATIONS, MUTATION_ORDER, type Effects } from '../content/mutations';
import { PATHOGENS } from '../content/pathogens';
import { PATIENTS } from '../content/patients';
import {
  BODY_TEMPERATURE, BURST_ON_DEATH_RADIUS, FEVER_AFTER_BURN, FEVER_BREAK_FROM, FEVER_BURN_AT,
  FEVER_BURN_INTERVAL, FEVER_COOLING, FEVER_HEALTH_PER_WAVE, FEVER_MAX, FEVER_PACE, FEVER_PAYOUT, FEVER_PER_KILL,
  MUTATION_CHOICES,
} from '../content/rules';
import { createRng, mixSeed } from '../rng';
import { distance } from '../state';
import type { Enemy, Heat, MutationId, PathogenKind, SimState } from '../types';
import { isTagged } from './targeting';

/**
 * The fever: kills raise the body's temperature, temperature speeds up every cell on the board,
 * and past `FEVER_BURN_AT` it burns the tissue the player is defending. Breaking it (`breakFever`
 * in `commands.ts`) cashes the temperature in for energy and gives the speed up.
 *
 * Every function here does nothing when `state.heat` is null, which is a case played under the
 * rules every recorded clear rate was measured with.
 */

/** The product of one factor over the patient and everything taken. One when none of them names it. */
export function factorOf(heat: Heat, read: (effects: Effects) => number | undefined): number {
  const patient = read(PATIENTS[heat.patient].effects) ?? 1;
  return heat.mutations.reduce((product, id) => product * (read(MUTATIONS[id]) ?? 1), patient);
}

/** The sum of one flat effect over the patient and everything taken. */
export function sumOf(heat: Heat, read: (effects: Effects) => number | undefined): number {
  const patient = read(PATIENTS[heat.patient].effects) ?? 0;
  return heat.mutations.reduce((sum, id) => sum + (read(MUTATIONS[id]) ?? 0), patient);
}

/** How far into the fever the body is: 0 at rest, 1 where it starts to burn, and never past it. */
function feverShare(temperature: number): number {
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
  const share = feverShare(state.heat.temperature);
  return 1 + share * share * FEVER_PACE;
}

/**
 * The health a body arrives with. Everything that puts one on the board asks here — the queue, a
 * split and a relapse — so a germ and what it leaves behind are never priced on different scales.
 */
export function bodyHealth(state: SimState, kind: PathogenKind): number {
  return PATHOGENS[kind].hp * (state.heat === null ? 1 : 1 + state.waveIndex * FEVER_HEALTH_PER_WAVE);
}

/** Energy for breaking a fever here. Cubed, for the same reason the pace is squared. */
export function feverPayout(temperature: number): number {
  const over = Math.max(0, temperature - BODY_TEMPERATURE);
  return Math.round(FEVER_PAYOUT * over * over * over);
}

export function canBreakFever(state: SimState): boolean {
  return state.heat !== null && state.phase === 'wave' && state.heat.temperature >= FEVER_BREAK_FROM;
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
  if (state.tissue > 1) state.tissue -= 1;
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

function isUseful(state: SimState, id: MutationId): boolean {
  const { needs } = MUTATIONS[id];
  return needs === undefined || needs.some((kind) => state.day - 1 >= DEFENDERS[kind].unlock);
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
  while (offer.length < MUTATION_CHOICES && pool.length > 0) {
    offer.push(...pool.splice(Math.floor(rng.next() * pool.length), 1));
  }
  heat.offer = offer;
}
