import { Application, Container, Rectangle, type Renderer } from 'pixi.js';
import { DEFENDER_ORDER } from '@game/content/defenders';
import type { DefenderKind, PathogenKind } from '@game/types';
import { ArtSheet, type Art } from '../art/ArtSheet';
import { UNIT } from '../art/stencils';
import {
  CAST, GERM_ORDER, PORTRAIT_POSES, portraitSheet, publishPortraits, type PortraitPose,
} from '../portraits';
import { CellFigure } from './CellFigure';
import type { Idle } from './expressions';
import { GermFigure } from './GermFigure';

/** The square each character sits in. Wide enough for a clot's arms and tall enough for antennae. */
const SQUARE = UNIT * 3.1;
/** Antennae reach further up than anything reaches down, so a cell stands a little below the middle. */
const DROP = UNIT * 0.1;
const RESOLUTION = 2;

const TURN = 0.26;
const POSES: Readonly<Record<PortraitPose, { readonly look: number; readonly idle?: Idle }>> = {
  ahead: { look: Math.PI / 2 },
  blink: { look: Math.PI / 2, idle: { blinking: true, turn: 0 } },
  left: { look: Math.PI - 0.3, idle: { blinking: false, turn: TURN } },
  right: { look: 0.3, idle: { blinking: false, turn: TURN } },
};

function cell(art: Art, kind: DefenderKind, pose: PortraitPose): Container {
  const figure = new CellFigure(art, kind);
  figure.pose({
    kind, act: 1, charge: 0, stunned: false, holding: false, resting: false,
    full: 0, stage: 1, snapping: false, flash: 0, strain: 0, hurt: 0, heat: 0, relief: 0,
    clock: 0, seed: 0, ...POSES[pose],
  });
  return figure;
}

function germ(art: Art, kind: PathogenKind, pose: PortraitPose): Container {
  const figure = new GermFigure(art);
  figure.cast(kind);
  figure.pose({
    kind, held: false, zapped: false, low: false, stuck: false, mending: false, size: 1, tagged: false,
    simmering: false, swallowed: 0, towardsMouth: 0, clock: 0, ...POSES[pose],
  });
  return figure;
}

/** Everybody at their ease, a column each and a row to a pose, as an image a page can show. */
export function printPortraits(renderer: Renderer, art: Art): string {
  const page = new Container();
  PORTRAIT_POSES.forEach((pose, row) => {
    const cast = [
      ...DEFENDER_ORDER.map((kind) => cell(art, kind, pose)),
      ...GERM_ORDER.map((kind) => germ(art, kind, pose)),
    ];
    cast.forEach((figure, column) => {
      figure.position.set(SQUARE * (column + 0.5), SQUARE * (row + 0.5) + DROP);
      page.addChild(figure);
    });
  });
  const canvas = renderer.extract.canvas({
    target: page, resolution: RESOLUTION, clearColor: [0, 0, 0, 0],
    frame: new Rectangle(0, 0, SQUARE * CAST.length, SQUARE * PORTRAIT_POSES.length),
  });
  page.destroy({ children: true });
  if (canvas.toDataURL === undefined) throw new Error('This canvas cannot be turned into an image');
  return canvas.toDataURL('image/png');
}

/** Prints them with no board open, on a renderer that lasts only as long as that takes. */
export async function printWithoutBoard(): Promise<void> {
  const app = new Application();
  await app.init({ width: 1, height: 1, antialias: true, autoStart: false, sharedTicker: false });
  const art = new ArtSheet(app.renderer, RESOLUTION);
  try {
    // A board may have opened meanwhile, and printed them itself.
    if (portraitSheet() === null) publishPortraits(printPortraits(app.renderer, art));
  } finally {
    art.destroy();
    app.destroy(true, { children: true });
  }
}
