import type { PaletteToken } from '@game/types';
import { oklchToSrgbHex } from './oklch';

// The simulation owns the role vocabulary; the theme decides what each role looks
// like. Type-only, so this carries no runtime dependency in either direction.
export type { PaletteToken };

const OKLCH: Record<PaletteToken, string> = {
  threat: 'oklch(0.66 0.15 25)',
  frontline: 'oklch(0.66 0.15 195)',
  support: 'oklch(0.7 0.14 145)',
  control: 'oklch(0.45 0.14 320)',
  energy: 'oklch(0.78 0.13 80)',
  execute: 'oklch(0.55 0.16 265)',
  burst: 'oklch(0.62 0.16 350)',
  learn: 'oklch(0.5 0.1 210)',
  armoured: 'oklch(0.58 0.16 15)',
  splitter: 'oklch(0.62 0.15 300)',
  fungal: 'oklch(0.6 0.11 115)',
  chemical: 'oklch(0.52 0.13 45)',
  resistant: 'oklch(0.42 0.13 10)',
  // Pollen. The one threat token that is not a warning: pale and warm, so the board reads it as
  // something drifting past rather than as something to shoot.
  inert: 'oklch(0.8 0.09 95)',
  // Strep. A cousin of the splitter and drawn as one — same chroma, twenty degrees warmer — because
  // the thing a player has to recognise fast is "this one leaves two behind".
  chaining: 'oklch(0.66 0.15 330)',
  // Strain Vesper. Dark and nearly colourless, and deliberately outside the warm-to-violet band
  // every other threat sits in: the finale's whole claim is that nothing about it is familiar.
  unknown: 'oklch(0.38 0.07 285)',
  fever: 'oklch(0.58 0.16 15)',
  notReached: 'oklch(0.9 0.014 60)',
  vesselCasing: 'oklch(0.54 0.19 12)',
  vesselLumen: 'oklch(0.46 0.16 10)',
  tissueField: 'oklch(0.95 0.012 40)',
  core: 'oklch(0.78 0.13 80)',
};

export const NEUTRALS = {
  deskPaper: '#F4EFE6',
  screenPaper: '#FBF7F0',
  ink: '#2C2A28',
} as const;

/**
 * The inside of the body, which only the fight board shows. Not role tokens: a role is a colour a
 * player learns, and these are what the roles are read against. `tissueField` is not one of them
 * because the map stands on it too, and the map is still paper.
 */
export const BODY_INTERIOR = {
  tissueLit: '#96204C',
  tissueDeep: '#4A0A2A',
  tissueCell: '#FF8296',
  tissueNucleus: '#280018',
  shade: '#1E0012',
  wallLight: '#FF7F8F',
  wallShine: '#FFB0AE',
  lumenEdge: '#7A0F34',
  bloodCell: '#D23A57',
  bloodCellDip: '#A81F42',
  ink: '#2B0618',
  bone: '#FFE9E4',
} as const;

/** Reserved for the Lymph Lines direction. Defined so nobody reinvents it; used nowhere. */
export const NIGHT = {
  base: '#20232B',
  raised: 'oklch(0.24 0.012 260)',
  line: 'oklch(0.34 0.02 260)',
  ink: '#F2F4F8',
} as const;

export const palette = Object.fromEntries(
  Object.entries(OKLCH).map(([token, css]) => [token, { css, hex: oklchToSrgbHex(css) }]),
) as Record<PaletteToken, { readonly css: string; readonly hex: number }>;
