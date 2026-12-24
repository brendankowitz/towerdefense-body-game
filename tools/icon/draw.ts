import { Container, FillGradient, Graphics, Rectangle, RenderTexture, WebGLRenderer, type Texture } from 'pixi.js';
import type { Art } from '@render/art/ArtSheet';
import { STENCILS, UNIT, type StencilName } from '@render/art/stencils';
import { CellFigure } from '@render/figures/CellFigure';
import { BODY_INTERIOR } from '@theme/tokens';

/**
 * The app icon: a phagocyte on the inside of the body, drawn by the figure the board plays with, so
 * that the icon cannot drift from the game. `print.ts` opens this page and saves what it draws.
 */

/** The icon's side in the units a figure is modelled in, where a cell's radius is `UNIT`. */
const SIDE = UNIT * 3;
const MIDDLE = SIDE / 2;

/** The board's own sheet stops at four pixels a unit, which is a blur at the size of an icon. */
class LargeArt implements Art {
  readonly #textures = new Map<StencilName, Texture>();

  constructor(private readonly renderer: WebGLRenderer, private readonly resolution: number) {}

  texture(name: StencilName): Texture {
    const known = this.#textures.get(name);
    if (known !== undefined) return known;
    const graphics = new Graphics();
    STENCILS[name](graphics);
    const { minX, minY, maxX, maxY } = graphics.getLocalBounds();
    // Even about the origin, as on the board's sheet, so that the middle of a sprite is the shape's own.
    const halfWidth = Math.ceil(Math.max(-minX, maxX)) + 1;
    const halfHeight = Math.ceil(Math.max(-minY, maxY)) + 1;
    graphics.position.set(halfWidth, halfHeight);
    const page = new Container();
    page.addChild(graphics);
    const texture = RenderTexture.create({
      width: halfWidth * 2, height: halfHeight * 2, resolution: this.resolution, antialias: true,
    });
    this.renderer.render({ container: page, target: texture, clear: true });
    this.#textures.set(name, texture);
    return texture;
  }
}

function tissue(): Graphics {
  const lit = new FillGradient({
    type: 'radial', center: { x: 0.5, y: 0.42 }, innerRadius: 0, outerCenter: { x: 0.5, y: 0.5 }, outerRadius: 0.75,
    colorStops: [{ offset: 0, color: BODY_INTERIOR.tissueLit }, { offset: 1, color: BODY_INTERIOR.tissueDeep }],
  });
  return new Graphics().rect(0, 0, SIDE, SIDE).fill(lit);
}

/**
 * How a Home Screen wants the icon. `full` covers the square. The other two are the cell alone: iOS lays
 * its own dark backing under them, and colours `tinted` from its greys.
 */
type IconLook = 'full' | 'dark' | 'tinted';

/** The icon as a PNG data URL. `cell` is how much of the usual size the cell is drawn at. */
async function drawIcon(pixels: number, cell: number, look: IconLook): Promise<string> {
  const renderer = new WebGLRenderer();
  await renderer.init({ width: 1, height: 1, antialias: true });
  const resolution = pixels / SIDE;
  const figure = new CellFigure(new LargeArt(renderer, resolution), 'phago');
  figure.position.set(MIDDLE, MIDDLE);
  figure.scale.set(cell);
  figure.pose({
    kind: 'phago', look: Math.PI / 2, act: 1, charge: 0, stunned: false, holding: false, resting: false,
    full: 0, stage: 1, snapping: false, flash: 0, strain: 0, hurt: 0, heat: 0, relief: 0, clock: 0, seed: 0,
  });
  const icon = new Container();
  if (look === 'full') icon.addChild(tissue());
  icon.addChild(figure);
  const drawn = renderer.extract.canvas({ target: icon, resolution, frame: new Rectangle(0, 0, SIDE, SIDE) });
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = pixels;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('This canvas cannot be drawn on');
  if (look === 'tinted') context.filter = 'grayscale(1)';
  context.drawImage(drawn as HTMLCanvasElement, 0, 0);
  renderer.destroy();
  return canvas.toDataURL('image/png');
}

declare global {
  interface Window { drawIcon: typeof drawIcon }
}
window.drawIcon = drawIcon;
