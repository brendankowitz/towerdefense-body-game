import { Container, Rectangle, type Renderer } from 'pixi.js';
import { DEFENDER_ORDER } from '@game/content/defenders';
import type { Art } from '../art/ArtSheet';
import { UNIT } from '../art/stencils';
import { CellFigure } from './CellFigure';

/** The square each cell sits in. Wide enough for a clot's arms and tall enough for antennae. */
const SQUARE = UNIT * 3.1;
/** Antennae reach further up than anything reaches down, so a cell stands a little below the middle. */
const DROP = UNIT * 0.1;
const RESOLUTION = 2;

/** Every cell at its ease, side by side in dock order, as an image a page can show. */
export function printPortraits(renderer: Renderer, art: Art): string {
  const row = new Container();
  DEFENDER_ORDER.forEach((kind, i) => {
    const figure = new CellFigure(art, kind);
    figure.position.set(SQUARE * (i + 0.5), SQUARE / 2 + DROP);
    figure.pose({
      kind, look: Math.PI / 2, act: 1, charge: 0, stunned: false, holding: false, resting: false,
      full: 0, stage: 1, snapping: false, flash: 0, strain: 0, hurt: 0, heat: 0, relief: 0,
      clock: 0, seed: 0,
    });
    row.addChild(figure);
  });
  const canvas = renderer.extract.canvas({
    target: row, resolution: RESOLUTION, clearColor: [0, 0, 0, 0],
    frame: new Rectangle(0, 0, SQUARE * DEFENDER_ORDER.length, SQUARE),
  });
  row.destroy({ children: true });
  if (canvas.toDataURL === undefined) throw new Error('This canvas cannot be turned into an image');
  return canvas.toDataURL('image/png');
}
