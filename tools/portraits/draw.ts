import { Application, Container, Rectangle } from 'pixi.js';
import { DEFENDER_ORDER } from '@game/content/defenders';
import type { DefenderKind, PathogenKind } from '@game/types';
import { ArtSheet, type Art } from '@render/art/ArtSheet';
import { UNIT } from '@render/art/stencils';
import { CellFigure } from '@render/figures/CellFigure';
import type { Idle } from '@render/figures/expressions';
import { GermFigure } from '@render/figures/GermFigure';
import { CAST, GERM_ORDER, PORTRAIT_POSES, type PortraitPose } from '@render/portraits';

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

/** Everybody, a column each and a row to a pose, as a WebP data URL. `print.ts` opens this page and saves it. */
async function drawPortraits(): Promise<string> {
  const app = new Application();
  await app.init({ width: 1, height: 1, antialias: true, autoStart: false, sharedTicker: false });
  const art = new ArtSheet(app.renderer, RESOLUTION);
  const page = new Container();
  PORTRAIT_POSES.forEach((pose, row) => {
    [
      ...DEFENDER_ORDER.map((kind) => cell(art, kind, pose)),
      ...GERM_ORDER.map((kind) => germ(art, kind, pose)),
    ].forEach((figure, column) => {
      figure.position.set(SQUARE * (column + 0.5), SQUARE * (row + 0.5) + DROP);
      page.addChild(figure);
    });
  });
  const sheet = app.renderer.extract.canvas({
    target: page, resolution: RESOLUTION, clearColor: [0, 0, 0, 0],
    frame: new Rectangle(0, 0, SQUARE * CAST.length, SQUARE * PORTRAIT_POSES.length),
  }) as HTMLCanvasElement;
  return sheet.toDataURL('image/webp', 0.9);
}

declare global {
  interface Window { drawPortraits: typeof drawPortraits }
}
window.drawPortraits = drawPortraits;
