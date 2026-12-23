import { Container, FillGradient, Graphics, Rectangle, Sprite, type Renderer, type Texture } from 'pixi.js';
import { CASE_BY_ID } from '@game/content/cases';
import { compilePath, positionAt } from '@game/path';
import type { CaseId, CompiledPath, Point } from '@game/types';
import { BODY_INTERIOR } from '@theme/tokens';
import type { Art } from '../art/ArtSheet';
import { Stamps } from '../art/Stamps';
import { noise } from '../art/noise';
import { hex } from '../art/palette';
import { tokenHex } from '../colors';
import { polyline } from '../shapes';
import type { Box } from '../acting/Counters';

/** The wall is lit from above, so each coat of it sits a little higher than the one below. */
const WALL: readonly { readonly drop: number; readonly width: number; readonly color: number; readonly alpha?: number }[] = [
  { drop: 9, width: 50, color: hex(BODY_INTERIOR.shade), alpha: 0.45 },
  { drop: 0, width: 48, color: tokenHex('vesselCasing') },
  { drop: -1.5, width: 44, color: hex(BODY_INTERIOR.wallLight) },
  { drop: -3, width: 38, color: hex(BODY_INTERIOR.wallShine) },
  { drop: 0, width: 36, color: hex(BODY_INTERIOR.lumenEdge) },
  { drop: 3, width: 31, color: tokenHex('vesselLumen') },
];

const CELL_ACROSS = 38;
const CELL_DOWN = 31;

const BLOOD_CELLS = 16;
const BLOOD_SPACING = 61;
const BLOOD_SPEED = 26;
const FEVER_BLOOD_SPEED = 40;

/** Carries a vessel on past both of its ends, so it never stops short inside a wide screen. */
function runOff(points: readonly Point[], by: number): readonly Point[] {
  const beyond = (end: Point | undefined, before: Point | undefined): Point[] => {
    if (end === undefined || before === undefined) return [];
    const length = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
    return [[end[0] + ((end[0] - before[0]) / length) * by, end[1] + ((end[1] - before[1]) / length) * by]];
  };
  return [...beyond(points[0], points[1]), ...points, ...beyond(points.at(-1), points.at(-2))];
}

/**
 * The inside of a body: tissue as far as the screen goes, and the vessel running through it.
 *
 * It is the richest drawing on the board and the only one that never changes, so it is printed once
 * per screen shape and drawn after that as the single picture it is.
 */
export class TissueLayer {
  readonly container = new Container();
  readonly #points: readonly Point[];
  readonly #path: CompiledPath;
  readonly #picture = new Sprite();
  readonly #flow: Stamps;
  readonly #light = new FillGradient({
    type: 'radial', innerRadius: 0.04, outerRadius: 0.62,
    colorStops: [{ offset: 0, color: BODY_INTERIOR.tissueLit }, { offset: 1, color: BODY_INTERIOR.tissueDeep }],
  });
  #printed: Texture | null = null;
  /**
   * How far the blood has run, added up frame by frame because its speed changes. The whole time times
   * the speed of the moment would carry it backwards whenever a fever cools.
   */
  #run = 0;
  #clock = 0;

  constructor(art: Art, caseId: CaseId) {
    this.#points = CASE_BY_ID[caseId].path;
    this.#path = compilePath(this.#points);
    this.#flow = new Stamps(art);
    this.container.addChild(this.#picture, this.#flow.container);
  }

  /**
   * Prints the picture. `seen` is what the screen shows of the world, which is more than the board
   * on most screens. Also called when a phone has dropped the GPU context, which takes it.
   */
  fit(renderer: Renderer, seen: Box, resolution: number): void {
    const width = Math.ceil(seen.right - seen.left);
    const height = Math.ceil(seen.bottom - seen.top);
    const page = new Container();
    page.addChild(this.#paintTissue(seen), ...this.#paintVessel(Math.max(width, height)));
    const texture = renderer.generateTexture({
      target: page, frame: new Rectangle(seen.left, seen.top, width, height), resolution, antialias: true,
    });
    page.destroy({ children: true });

    this.#picture.texture = texture;
    this.#picture.position.set(seen.left, seen.top);
    this.#printed?.destroy(true);
    this.#printed = texture;
  }

  #paintTissue(seen: Box): Graphics {
    const tissue = new Graphics();
    tissue.rect(seen.left, seen.top, seen.right - seen.left + 1, seen.bottom - seen.top + 1).fill(this.#light);
    for (let row = Math.floor(seen.top / CELL_DOWN) - 1; row * CELL_DOWN < seen.bottom + CELL_DOWN; row += 1) {
      for (let column = Math.floor(seen.left / CELL_ACROSS) - 1; column * CELL_ACROSS < seen.right + CELL_ACROSS; column += 1) {
        const seed = row * 131 + column * 7;
        const x = column * CELL_ACROSS + (Math.abs(row) % 2) * 19 + noise(seed) * 10;
        const y = row * CELL_DOWN + noise(seed + 1) * 9;
        const size = 14 + noise(seed + 2) * 5;
        tissue.ellipse(x, y, size * 1.15, size)
          .fill({ color: hex(BODY_INTERIOR.tissueCell), alpha: 0.05 + noise(seed + 3) * 0.08 });
        tissue.circle(x + 3, y + 2, 3.4).fill({ color: hex(BODY_INTERIOR.tissueNucleus), alpha: 0.2 });
      }
    }
    return tissue;
  }

  #paintVessel(overrun: number): readonly Graphics[] {
    const points = runOff(this.#points, overrun);
    return WALL.map(({ drop, width, color, alpha }) => {
      const coat = new Graphics();
      polyline(coat, points, color, width, alpha);
      coat.position.y = drop;
      return coat;
    });
  }

  /** `heat` is how far into a fever the body is: the blood runs faster for it. */
  draw(clock: number, heat: number): void {
    const seconds = clock - this.#clock;
    this.#clock = clock;
    this.#run = (this.#run + seconds * (BLOOD_SPEED + heat * FEVER_BLOOD_SPEED)) % this.#path.total;
    this.#flow.begin();
    for (let i = 0; i < BLOOD_CELLS; i += 1) {
      const travelled = (i * BLOOD_SPACING + this.#run) % this.#path.total;
      const [x, y] = positionAt(this.#path, travelled);
      this.#flow.stamp('blood-cell', x, y + Math.sin(i * 9) * 7).rotation = i + clock * 0.5;
    }
    this.#flow.end();
  }

  destroy(): void {
    this.container.destroy({ children: true });
    this.#printed?.destroy(true);
    this.#light.destroy();
  }
}
