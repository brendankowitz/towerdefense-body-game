import { Container, Graphics, Rectangle, RenderTexture, Texture, type Renderer } from 'pixi.js';
import { STENCILS, STENCIL_NAMES, type StencilName } from './stencils';

/** Where the board's shapes come from. The layers ask for one by name and never paint their own. */
export interface Art {
  texture(name: StencilName): Texture;
}

/** Kept between neighbours, so a scaled sprite never samples a sliver of the shape next door. */
const GUTTER = 2;
const SHEET_WIDTH = 512;

/** Enough for a 3x phone, and the most a 2048 texture holds at this sheet's size. */
const MAX_RESOLUTION = 4;

interface Placed {
  readonly graphics: Graphics;
  readonly frame: Rectangle;
}

/** Everything as its own drawing, tallest first and laid out in rows. */
function layOut(): { readonly placed: ReadonlyMap<StencilName, Placed>; readonly height: number } {
  const drawings = STENCIL_NAMES.map((name) => {
    const graphics = new Graphics();
    STENCILS[name](graphics);
    const { minX, minY, maxX, maxY } = graphics.getLocalBounds();
    // Even about the origin, so that a sprite's centre is the point the shape was painted round.
    const halfWidth = Math.ceil(Math.max(-minX, maxX)) + GUTTER;
    const halfHeight = Math.ceil(Math.max(-minY, maxY)) + GUTTER;
    return { name, graphics, width: halfWidth * 2, height: halfHeight * 2 };
  }).sort((a, b) => b.height - a.height);

  const placed = new Map<StencilName, Placed>();
  let x = 0;
  let y = 0;
  let row = 0;
  for (const { name, graphics, width, height } of drawings) {
    if (x + width > SHEET_WIDTH) {
      x = 0;
      y += row;
      row = 0;
    }
    graphics.position.set(x + width / 2, y + height / 2);
    placed.set(name, { graphics, frame: new Rectangle(x, y, width, height) });
    x += width;
    row = Math.max(row, height);
  }
  return { placed, height: y + row };
}

/**
 * Every stencil, baked into one texture.
 *
 * One texture is the point. A busy wave is several hundred sprites, and because they all sample
 * the same sheet they go to the GPU as a single batch of quads — no tessellation, no gradient
 * lookups and no texture switches, whatever the characters are doing.
 */
export class ArtSheet implements Art {
  readonly #renderer: Renderer;
  readonly #sheet: RenderTexture;
  readonly #textures = new Map<StencilName, Texture>();

  constructor(renderer: Renderer, resolution: number) {
    this.#renderer = renderer;
    const { placed, height } = layOut();
    this.#sheet = RenderTexture.create({
      width: SHEET_WIDTH, height, resolution: Math.min(MAX_RESOLUTION, Math.ceil(resolution)), antialias: true,
    });
    for (const [name, { frame }] of placed) {
      this.#textures.set(name, new Texture({ source: this.#sheet.source, frame, label: name }));
    }
    this.#print(placed);
  }

  texture(name: StencilName): Texture {
    const texture = this.#textures.get(name);
    if (texture === undefined) throw new Error(`The art sheet has no ${name}`);
    return texture;
  }

  /**
   * Prints the sheet again. Phones drop the GPU context of an app left in the background, and
   * unlike everything else on the board a rendered texture has no copy to be restored from.
   */
  reprint(): void {
    this.#print(layOut().placed);
  }

  #print(placed: ReadonlyMap<StencilName, Placed>): void {
    const page = new Container();
    for (const { graphics } of placed.values()) page.addChild(graphics);
    this.#renderer.render({ container: page, target: this.#sheet, clear: true });
    page.destroy({ children: true });
  }

  destroy(): void {
    for (const texture of this.#textures.values()) texture.destroy(false);
    this.#sheet.destroy(true);
  }
}
