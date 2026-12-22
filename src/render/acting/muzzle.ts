import type { DefenderKind, Point } from '@game/types';

/** How big a cell stands on the board. Every figure and everything that leaves one agrees on it. */
export const CELL_RADIUS = 17;

/** Where the tips of an antibody's antennae are, for a body of radius `r` looking along `look`. */
export function antennaTips(r: number, clock: number, look: number): readonly [Point, Point] {
  const tip = (side: -1 | 1): Point => [
    side * r * 0.72 + Math.cos(look) * r * 0.22,
    -r * 1.35 + Math.sin(clock * 4 + side) * r * 0.07 + Math.sin(look) * r * 0.16,
  ];
  return [tip(-1), tip(1)];
}

/**
 * Where an attack leaves the body, relative to its centre: the antennae, the eyes, the lens or the
 * mouth. An attack drawn from the middle of a cell belongs to nobody; drawn from here it belongs
 * to the face that is making it.
 */
export function muzzles(kind: DefenderKind, r: number, clock: number, look: number): readonly Point[] {
  switch (kind) {
    case 'anti':
      return antennaTips(r, clock, look);
    case 'nk':
      return [-1, 1].map((side): Point => [
        side * r * 0.33 + Math.cos(look) * r * 0.14, -r * 0.08 + Math.sin(look) * r * 0.11,
      ]);
    case 'mem':
      return [[Math.cos(look) * r * 0.3, -r * 0.08 + Math.sin(look) * r * 0.2]];
    case 'phago':
      return [mouthOf(r, look)];
    case 'clot':
    case 'mast':
      return [[0, 0]];
  }
}

export function mouthOf(r: number, look: number): Point {
  return [Math.cos(look) * r * 0.42, r * 0.42 + Math.sin(look) * r * 0.36];
}
