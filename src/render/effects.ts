/**
 * The arithmetic behind the board effects, kept out of the layers so it can be asserted without a
 * GPU: everything a layer does with these is set a position, a scale or an alpha.
 *
 * Nothing here is simulation state and nothing here reads a clock.
 */

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Decelerating. Effects leave fast and settle, which is what makes them read as a release. */
function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

/**
 * How long a splash lasts. Short on purpose: the kill itself is instant and the energy has already
 * ticked up, so this is an echo of feedback that has landed, not the feedback.
 */
export const SPLAT_SECONDS = 0.45;

/** How far through its flight a droplet is, 0 where the germ stood and 1 where it comes to rest. */
export function splatFlight(age: number): number {
  return easeOut(clamp01(age / SPLAT_SECONDS));
}

/**
 * Growing a cell, which is the one change on this board the player pays for and then cannot see.
 *
 * A grown cell wears a collar for the rest of the case, so the flourish is that collar arriving:
 * it comes in from outside and closes onto the size the cell will keep. Inward rather than outward
 * on purpose — a burst leaves a cell and is over, and this is the opposite event, so borrowing the
 * burst's expanding front would say the wrong thing about a permanent change.
 *
 * Longer than a splash because it is not an echo of feedback that has already landed: energy left
 * the bank, a button went away and nothing else on the board moved.
 */
export const GROWTH_SECONDS = 0.45;

/** How far outside its final radius the ring starts. Enough to read as arriving, not as a flash. */
const GROWTH_START_GAP = 16;

const GROWTH_ALPHA = 0.85;

/** A flourish that has aged out draws nothing, so the layer stops asking for a repaint. */
export function isGrowthAlive(age: number): boolean {
  return age >= 0 && age < GROWTH_SECONDS;
}

/** Closes onto `finalRadius`, decelerating, so it settles rather than snapping shut. */
export function growthRingRadius(age: number, finalRadius: number): number {
  const t = easeOut(clamp01(age / GROWTH_SECONDS));
  return finalRadius + GROWTH_START_GAP * (1 - t);
}

/** Brightest as it arrives and gone as it lands, so the ring it leaves behind is the only mark. */
export function growthRingAlpha(age: number): number {
  return GROWTH_ALPHA * (1 - clamp01(age / GROWTH_SECONDS));
}

/**
 * How full a phagocyte is, against the appetite its kind was given. An appetite tuned to nothing
 * draws an empty cell rather than a permanently full one — the same answer a body with no health
 * to have gives about its own.
 */
export function phagocyteFullness(digested: number, capacity: number): number {
  if (capacity <= 0) return 0;
  return clamp01(digested / capacity);
}
