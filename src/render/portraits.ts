import { DEFENDER_ORDER } from '@game/content/defenders';
import type { DefenderKind } from '@game/types';

/**
 * Pictures of the cells for the parts of the screen that are not the board.
 *
 * The board prints them, from the same figures it plays with, and leaves them here. There is no
 * second drawing to keep in step — and nothing in this file touches Pixi, so a component that
 * shows a portrait does not pull the renderer in with it.
 */

/** One image, a cell to each square, in dock order. Null until a board has been able to print it. */
let strip: string | null = null;
const listeners = new Set<() => void>();

export function portraitStrip(): string | null {
  return strip;
}

export function publishPortraits(image: string): void {
  strip = image;
  for (const listener of listeners) listener();
}

export function onPortraits(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Where a cell's square is along the strip, as a share of the way from the first to the last. */
export function portraitOffset(kind: DefenderKind): number {
  return DEFENDER_ORDER.indexOf(kind) / (DEFENDER_ORDER.length - 1);
}
