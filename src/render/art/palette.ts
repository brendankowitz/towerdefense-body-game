import type { DefenderKind, PathogenKind } from '@game/types';
import { BODY_INTERIOR } from '@theme/tokens';

/**
 * The colours the characters are modelled in.
 *
 * Three stops each — lit, own colour, shaded — because a character here is a lump with a light on
 * it, and one role token cannot say that. The role tokens still colour everything outside the
 * board (dock, brief, immunity), so a cell keeps its family: teal eats, blue executes.
 */
export interface Ramp {
  readonly lit: string;
  readonly base: string;
  readonly deep: string;
}

const ramp = (lit: string, base: string, deep: string): Ramp => ({ lit, base, deep });

export const CELL_RAMPS: Readonly<Record<DefenderKind, Ramp>> = {
  phago: ramp('#7ff5e4', '#12b5a6', '#067268'),
  clot: ramp('#ffd98a', '#f0a02c', '#a35a08'),
  anti: ramp('#d6ff9e', '#7fcf3c', '#3f7f14'),
  nk: ramp('#a9c8ff', '#4a7df0', '#1f3f9e'),
  mast: ramp('#ffc4ea', '#f55fb8', '#a01e70'),
  mem: ramp('#dccbff', '#9a77f0', '#50309c'),
};

export const GERM_RAMPS: Readonly<Record<PathogenKind, Ramp>> = {
  staph: ramp('#fff3a0', '#f7c61b', '#a06a00'),
  film: ramp('#d8b4ff', '#8e4fd6', '#46187d'),
  virus: ramp('#ffc08a', '#ff7a1f', '#a33b00'),
  spore: ramp('#e6f7a0', '#a9c92f', '#5c7206'),
  mrsa: ramp('#8d95b8', '#3c4468', '#171b33'),
  toxin: ramp('#c8ff70', '#78d400', '#356800'),
  strep: ramp('#ffd9c4', '#f98e74', '#a13a2c'),
  pollen: ramp('#fffbe0', '#f3e6a0', '#a89440'),
  vesper: ramp('#ffffff', '#c9d8ff', '#6573b8'),
};

/** What a memory cell grows on top of its head as it learns. */
export const BRAIN_RAMP = ramp('#ffd9f1', '#f39ad0', '#b3539a');

/** Every eye, mouth and outline. One ink, so forty faces read as one cast. */
export const INK = hex(BODY_INTERIOR.ink);
export const BONE = hex(BODY_INTERIOR.bone);

export function hex(css: string): number {
  return Number.parseInt(css.slice(1), 16);
}
