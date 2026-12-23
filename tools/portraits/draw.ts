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

/** The ones that are bigger than their square, and would show up at the edge of their neighbour's. */
const FITTED: Partial<Record<PathogenKind, number>> = { strep: 0.88, vesper: 0.92, virus: 0.96 };
/** The same for a dizzy cell, which has stars over its head. */
const FITTED_UNDER_STARS = 0.86;

function cell(art: Art, kind: DefenderKind, pose: PortraitPose): Container {
  const figure = new CellFigure(art, kind);
  const { dizzy = false, ...how } = POSES[pose];
  figure.pose({
    kind, act: 1, charge: 0, stunned: dizzy, holding: false, resting: false,
    full: 0, stage: 1, snapping: false, flash: 0, strain: 0, hurt: 0, heat: 0, relief: 0,
    clock: 0, seed: 0, ...how,
  });
  if (!dizzy) return figure;
  // On something of its own, because posing a figure sets its scale.
  const fitted = new Container();
  fitted.addChild(figure);
  fitted.scale.set(FITTED_UNDER_STARS);
  return fitted;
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

/**
 * Stops the printing if anybody reaches the edge of their square: past it they would be in somebody
 * else's picture, and a pose shown for two seconds in seven is easy to miss by eye.
 */
function checkEdges(sheet: HTMLCanvasElement): void {
  const flat = document.createElement('canvas');
  flat.width = sheet.width;
  flat.height = sheet.height;
  const pen = flat.getContext('2d');
  if (pen === null) throw new Error('No canvas to check the portraits on');
  pen.drawImage(sheet, 0, 0);
  const side = sheet.width / CAST.length;
  CAST.forEach((character, column) => {
    PORTRAIT_POSES.forEach((pose, row) => {
      const [x, y] = [column * side, row * side];
      const edges = [[x, y, side, 1], [x, y + side - 1, side, 1], [x, y, 1, side], [x + side - 1, y, 1, side]] as const;
      for (const [left, top, width, height] of edges) {
        const { data } = pen.getImageData(left, top, width, height);
        if (data.some((value, index) => index % 4 === 3 && value > 0)) {
          throw new Error(`${character}, ${pose}, reaches the edge of its square: make it smaller in FITTED`);
        }
      }
    });
  });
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
  checkEdges(sheet);
  return sheet.toDataURL('image/webp', 0.9);
}

declare global {
  interface Window { drawPortraits: typeof drawPortraits }
}
window.drawPortraits = drawPortraits;
