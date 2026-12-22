import { Container, Sprite, Texture } from 'pixi.js';
import { BODY_TEMPERATURE, FEVER_BURN_AT } from '@game/content/rules';
import type { SimState } from '@game/types';
import type { Box } from '../acting/Counters';
import type { Art } from '../art/ArtSheet';
import { SPREAD } from '../art/stencils';
import { centred } from '../figures/Face';

/** How far into a fever the edges start to glow. Before this the gauge says it well enough. */
const GLOW_FROM = 0.4;
const HOT_TINT = 0xff6e14;
const BURNING_TINT = 0xff2814;
const COOL_TINT = 0x7ff5e4;
const COOL_ALPHA = 0.14;

/**
 * The temperature of the whole body: heat closing in from the edges, or a cool wash over it all. It
 * goes on the ground and not the characters, who are told apart by colour and say it with their faces.
 */
export class WeatherLayer {
  readonly container = new Container();
  readonly #fringe: Sprite;
  readonly #wash = new Sprite(Texture.WHITE);

  constructor(art: Art) {
    this.#fringe = centred(art, 'fringe');
    this.#wash.tint = COOL_TINT;
    this.#wash.alpha = COOL_ALPHA;
    this.container.addChild(this.#wash, this.#fringe);
  }

  /** Spread a little past the screen, so a jolt of the board never shows where it stops. */
  fit(seen: Box): void {
    const width = (seen.right - seen.left) * 1.1;
    const height = (seen.bottom - seen.top) * 1.1;
    const x = (seen.left + seen.right) / 2;
    const y = (seen.top + seen.bottom) / 2;
    this.#fringe.position.set(x, y);
    this.#fringe.scale.set(width / (SPREAD * 2), height / (SPREAD * 2));
    this.#wash.position.set(x - width / 2, y - height / 2);
    this.#wash.width = width;
    this.#wash.height = height;
  }

  draw(state: SimState): void {
    this.#wash.visible = state.fever > 0;
    const temperature = state.heat?.temperature ?? BODY_TEMPERATURE;
    const heat = (temperature - BODY_TEMPERATURE) / (FEVER_BURN_AT - BODY_TEMPERATURE);
    this.#fringe.visible = heat > GLOW_FROM && state.fever <= 0;
    this.#fringe.tint = heat >= 1 ? BURNING_TINT : HOT_TINT;
    this.#fringe.alpha = Math.max(0, heat - GLOW_FROM) * 0.85;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
