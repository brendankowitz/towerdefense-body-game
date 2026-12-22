/**
 * A repeatable jitter in 0..1. Scatter is keyed by what is being scattered rather than drawn from
 * `Math.random`, so a frame is a function of what it was handed and a redraw lands where it was.
 */
export function noise(seed: number): number {
  const value = Math.sin(seed * 127.1) * 43758.5453;
  return value - Math.floor(value);
}
