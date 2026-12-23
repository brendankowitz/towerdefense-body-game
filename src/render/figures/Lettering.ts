import {
  BitmapFont, BitmapText, Cache, Container, RenderTexture, type Renderer,
} from 'pixi.js';
import { INK } from '../art/palette';

/** Painted once at this size and scaled down from it: lettering on the board only ever shrinks. */
const TYPE_SIZE = 40;
const OUTLINE = 9;
const FAMILY = 'Outfit Variable, system-ui, sans-serif';
const FACE = 'board-face';
const OUTLINED = 'board-ink';

/** Every letter the board says anything in. One that is missing is added when it is first said. */
const LETTERS = [...new Set('0123456789×+! Scholar Professor energy Burning yourself Overreacting Harmless')].join('');

/** Sharp enough for the largest words on a 3x phone, and half the memory of matching it exactly. */
const RESOLUTION = 2;

/**
 * Paints the alphabet, once for the life of the page.
 *
 * Ordinary text draws itself on a canvas and uploads it every time it changes, and a combo changes
 * on every kill: the busiest frames were the ones paying for it. These letters are quads from a
 * texture that is already on the GPU.
 *
 * Waits for the web font, because what is painted here stays painted.
 */
export async function castLettering(): Promise<void> {
  if (Cache.has(`${FACE}-bitmap`)) return;
  await document.fonts.load(`800 ${String(TYPE_SIZE)}px "Outfit Variable"`).catch(() => []);

  const cast = (name: string, fill: number, outline: { color: number; alpha: number }): void => {
    if (Cache.has(`${name}-bitmap`)) return;
    BitmapFont.install({
      name, chars: LETTERS, resolution: RESOLUTION, skipKerning: true, dynamicFill: false,
      style: {
        fontFamily: FAMILY, fontSize: TYPE_SIZE, fontWeight: '800', fill,
        stroke: { ...outline, width: OUTLINE, join: 'round' },
      },
    });
  };
  // The outline is a layer of its own, or each letter's would be drawn over the letter before it.
  // The face carries the same outline unseen, which is what makes the two measure the same.
  cast(OUTLINED, INK, { color: INK, alpha: 1 });
  cast(FACE, 0xffffff, { color: 0xffffff, alpha: 0 });
}

/** A few outlined words or figures, centred on their own middle. */
export class Lettering extends Container {
  readonly #ink = new BitmapText({ text: '', style: { fontFamily: OUTLINED, fontSize: TYPE_SIZE } });
  readonly #face = new BitmapText({ text: '', style: { fontFamily: FACE, fontSize: TYPE_SIZE } });

  constructor() {
    super();
    this.#ink.anchor.set(0.5);
    this.#face.anchor.set(0.5);
    this.addChild(this.#ink, this.#face);
  }

  get said(): string {
    return this.#face.text;
  }

  say(text: string, size: number, color: number): void {
    if (text !== this.#face.text) {
      this.#ink.text = text;
      this.#face.text = text;
    }
    this.#face.tint = color;
    this.scale.set(size / TYPE_SIZE);
  }
}

/**
 * Draws every letter once where nobody sees it. The first use of a texture is when it is sent to
 * the GPU, and left alone that is the first combo of the wave, in the middle of the fight.
 */
export function warmLettering(renderer: Renderer): void {
  const target = RenderTexture.create({ width: 1, height: 1 });
  const container = new Lettering();
  container.say(LETTERS, TYPE_SIZE, 0xffffff);
  renderer.render({ container, target });
  container.destroy({ children: true });
  target.destroy(true);
}
