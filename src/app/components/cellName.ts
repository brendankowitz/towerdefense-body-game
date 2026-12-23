import { DEFENDERS, DEFENDER_BLURBS } from '@game/content/defenders';
import { maturedFormOf } from '@game/content/maturation';
import type { Tower } from '@game/types';

/**
 * What a cell on the board is called. The brief already names every defender, so the base name is taken
 * from there rather than from a second table that could drift out of step with it; a grown cell answers
 * to the name of the form it became.
 */
export function cellName(tower: Pick<Tower, 'kind' | 'matured'>): string {
  const grown = tower.matured ? maturedFormOf(tower.kind) : null;
  if (grown !== null) return grown.name;
  return DEFENDER_BLURBS[tower.kind].name.split(' · ')[0] ?? DEFENDERS[tower.kind].label;
}
