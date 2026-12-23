import { Application, Container, Rectangle, type Renderer } from 'pixi.js';
import { DEFENDER_ORDER } from '@game/content/defenders';
import type { DefenderKind, PathogenKind } from '@game/types';
import { ArtSheet, type Art } from '../art/ArtSheet';
import { UNIT } from '../art/stencils';
import {
  CAST, GERM_ORDER, PORTRAIT_POSES, publishPortraits, type PortraitPose,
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
const POSES: Readonly<Record<PortraitPose, {
  readonly look: number; readonly idle?: Idle; readonly dizzy?: true;
}>> = {
  ahead: { look: Math.PI / 2 },
  blink: { look: Math.PI / 2, idle: { blinking: true, turn: 0 } },
  left: { look: Math.PI - 0.3, idle: { blinking: false, turn: TURN } },
  right: { look: 0.3, idle: { blinking: false, turn: TURN } },
  dizzy: { look: Math.PI / 2, dizzy: true },
};

/** The two that are wider than their square, and would show up at the edge of their neighbour's. */
const FITTED: Partial<Record<PathogenKind, number>> = { strep: 0.88, vesper: 0.92 };

function cell(art: Art, kind: DefenderKind, pose: PortraitPose): Container {
  const figure = new CellFigure(art, kind);
  const { dizzy = false, ...how } = POSES[pose];
  figure.pose({
    kind, act: 1, charge: 0, stunned: dizzy, holding: false, resting: false,
    full: 0, stage: 1, snapping: false, flash: 0, strain: 0, hurt: 0, heat: 0, relief: 0,
    clock: 0, seed: 0, ...how,
  });
  return figure;
}

function germ(art: Art, kind: PathogenKind, pose: PortraitPose): Container {
  const figure = new GermFigure(art);
  figure.cast(kind);
  const { dizzy = false, ...how } = POSES[pose];
  figure.pose({
    kind, held: false, zapped: dizzy, low: false, stuck: false, mending: false, size: FITTED[kind] ?? 1, tagged: false,
    simmering: false, swallowed: 0, towardsMouth: 0, clock: 0, ...how,
  });
  return figure;
}

/** Lets a tap or a frame through, so that printing never holds a page still for long. */
const breathe = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/** Everybody in one pose, side by side. */
function printRow(renderer: Renderer, art: Art, pose: PortraitPose): CanvasImageSource {
  const row = new Container();
  [
    ...DEFENDER_ORDER.map((kind) => cell(art, kind, pose)),
    ...GERM_ORDER.map((kind) => germ(art, kind, pose)),
  ].forEach((figure, column) => {
    figure.position.set(SQUARE * (column + 0.5), SQUARE / 2 + DROP);
    row.addChild(figure);
  });
  const printed = renderer.extract.canvas({
    target: row, resolution: RESOLUTION, clearColor: [0, 0, 0, 0],
    frame: new Rectangle(0, 0, SQUARE * CAST.length, SQUARE),
  });
  row.destroy({ children: true });
  return printed as HTMLCanvasElement;
}

/**
 * Everybody, a column each and a row to a pose, published as an image any page can show. It has a
 * renderer of its own, which lasts only as long as this takes, so it needs no board to be open.
 */
export async function printPortraits(): Promise<void> {
  const app = new Application();
  await app.init({ width: 1, height: 1, antialias: true, autoStart: false, sharedTicker: false });
  await breathe();
  const art = new ArtSheet(app.renderer, RESOLUTION);
  try {
    const sheet = document.createElement('canvas');
    const side = SQUARE * RESOLUTION;
    sheet.width = side * CAST.length;
    sheet.height = side * PORTRAIT_POSES.length;
    const paper = sheet.getContext('2d');
    if (paper === null) throw new Error('No canvas to put the portraits on');
    for (const [row, pose] of PORTRAIT_POSES.entries()) {
      await breathe();
      paper.drawImage(printRow(app.renderer, art, pose), 0, side * row);
    }
    const image = await new Promise<Blob | null>((resolve) => { sheet.toBlob(resolve); });
    if (image === null) throw new Error('This canvas cannot be turned into an image');
    // Never let go of: it is shown for as long as the page lasts.
    const url = URL.createObjectURL(image);
    // Unpacked first, or everybody would be blank for a moment between the plain ball and the face.
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    publishPortraits(url);
  } finally {
    art.destroy();
    app.destroy(true, { children: true });
  }
}
