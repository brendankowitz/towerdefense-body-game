/**
 * The one place a run's luck comes from. `src/game` replays from a seed and may not draw one of
 * its own, so the app draws it here, once for each new body, and the profile carries it from there.
 */
export function drawSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
}
