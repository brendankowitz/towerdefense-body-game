import { DEFENDER_ORDER } from '@game/content/defenders';
import { PATHOGENS } from '@game/content/pathogens';
import type { DefenderKind, PathogenKind } from '@game/types';

/**
 * Pictures of the cells and germs for the parts of the screen that are not the board.
 *
 * They are one picture, drawn ahead of time by `npm run portraits` from the same figures the board
 * plays with: run it again when a character changes, or when either list below does. Nothing in this
 * file touches Pixi, so a component that shows a portrait does not pull the renderer in with it.
 */
export type Character = DefenderKind | PathogenKind;

export const GERM_ORDER = Object.keys(PATHOGENS) as readonly PathogenKind[];

/** A column each, cells first. */
export const CAST: readonly Character[] = [...DEFENDER_ORDER, ...GERM_ORDER];

/**
 * A row each. The first is the still picture. `portrait-idle` in portrait.css plays the three after
 * it, and finds them by their place here. Dizzy is for a germ that has been beaten for good.
 */
export const PORTRAIT_POSES = ['ahead', 'blink', 'left', 'right', 'dizzy'] as const;
export type PortraitPose = (typeof PORTRAIT_POSES)[number];

/** One image, a character to each column and a pose to each row. Null until it has arrived. */
let sheet: string | null = null;
const listeners = new Set<() => void>();

export function portraitSheet(): string | null {
  return sheet;
}

export function publishPortraits(image: string): void {
  sheet = image;
  for (const listener of listeners) listener();
}

export function onPortraits(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Where a character's column is along the sheet, as a share of the way from the first to the last. */
export function portraitOffset(character: Character): number {
  return CAST.indexOf(character) / (CAST.length - 1);
}
