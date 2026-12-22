import { Container, type Sprite } from 'pixi.js';
import type { Art } from '../art/ArtSheet';
import { BONE } from '../art/palette';
import { centred } from './Face';

/** Width of the painted fill. Shrinking it from the left is a scale and a shift, not a repaint. */
const FILL_WIDTH = 23;
const LOW = 0.35;
const LOW_TINT = 0xff8a4c;

/** Health, shown only once some of it is gone. */
export class HealthBar extends Container {
  readonly #fill: Sprite;

  constructor(art: Art) {
    super();
    this.#fill = centred(art, 'bar-fill');
    this.addChild(centred(art, 'bar-track'), this.#fill);
    this.visible = false;
  }

  /** `share` is what is left, 0 to 1. */
  show(share: number): void {
    const left = Math.min(1, Math.max(0, share));
    this.visible = left < 1;
    this.#fill.scale.x = left;
    this.#fill.position.x = -(FILL_WIDTH * (1 - left)) / 2;
    this.#fill.tint = left < LOW ? LOW_TINT : BONE;
  }
}
