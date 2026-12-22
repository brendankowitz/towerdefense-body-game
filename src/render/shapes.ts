import { Graphics } from 'pixi.js';
import type { Point } from '@game/types';
import { dashArcs, pointOnCircle } from './geometry';

/**
 * The few shapes drawn straight onto the board rather than stamped from the art sheet: rings and
 * lines whose size is a rule of the game, so there is no one picture of them to print.
 */

export function filledCircle(
  g: Graphics, x: number, y: number, radius: number, color: number, alpha = 1,
): void {
  g.circle(x, y, radius).fill({ color, alpha });
}

export function ring(
  g: Graphics, x: number, y: number, radius: number, color: number, width: number, alpha = 1,
): void {
  g.circle(x, y, radius).stroke({ color, width, alpha });
}

export function dashedRing(
  g: Graphics, x: number, y: number, radius: number, color: number, width: number,
  dash: number, gap: number, alpha = 1,
): void {
  // Each dash opens its own subpath. Without the moveTo, Pixi joins the arc to wherever
  // the previous instruction left the cursor and draws a spoke out to the ring.
  for (const arc of dashArcs(radius, dash, gap)) {
    const [startX, startY] = pointOnCircle(x, y, radius, arc.start);
    g.moveTo(startX, startY)
      .arc(x, y, radius, arc.start, arc.end)
      .stroke({ color, width, alpha });
  }
}

export function polyline(
  g: Graphics, points: readonly Point[], color: number, width: number, alpha = 1,
): void {
  if (!trace(g, points)) return;
  g.stroke({ color, width, alpha, cap: 'round', join: 'round' });
}

/** Walks a point list into the current path. False when there was nothing to walk. */
function trace(g: Graphics, points: readonly Point[]): boolean {
  let started = false;
  for (const [x, y] of points) {
    if (started) {
      g.lineTo(x, y);
    } else {
      g.moveTo(x, y);
      started = true;
    }
  }
  return started;
}
