import { describe, expect, it } from 'vitest';
import { blankArt, shown } from '../art/testing';
import { TissueLayer } from './TissueLayer';

const FRAME = 1 / 60;

/** Where the first blood cell is. The forearm's vessel starts by running left to right. */
function firstCellX(layer: TissueLayer): number {
  const cell = shown(layer.container).find((sprite) => sprite.texture.label === 'blood-cell');
  if (cell === undefined) throw new Error('No blood in the vessel');
  return cell.position.x;
}

describe('the blood in the vessel', () => {
  it('never runs backwards while a fever cools, however long the fight has been', () => {
    const layer = new TissueLayer(blankArt(), 'forearm');
    let clock = 0;
    let heat = 1;
    let before = Number.POSITIVE_INFINITY;
    let backwards = 0;
    // Two minutes hot, then cooling to rest at about the rate a body does.
    for (let frame = 0; frame < 180 / FRAME; frame += 1) {
      clock += FRAME;
      if (clock > 120) heat = Math.max(0, heat - 0.0175 * FRAME);
      layer.draw(clock, heat);
      const x = firstCellX(layer);
      // Only on the first stretch, where forwards is to the right and a cell starts over at the left.
      if (before < 80 && x < before) backwards += 1;
      before = x;
    }
    expect(backwards).toBe(0);
  });

  it('runs faster in a fever, and stands still when the clock does', () => {
    const moved = (heat: number, seconds: number): number => {
      const layer = new TissueLayer(blankArt(), 'forearm');
      layer.draw(0, heat);
      const from = firstCellX(layer);
      layer.draw(seconds, heat);
      return firstCellX(layer) - from;
    };
    expect(moved(1, 1)).toBeGreaterThan(moved(0, 1));
    expect(moved(0, 1)).toBeGreaterThan(0);
    expect(moved(1, 0)).toBe(0);
  });
});
