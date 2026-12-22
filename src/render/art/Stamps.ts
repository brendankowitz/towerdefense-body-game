import { Container, Sprite } from 'pixi.js';
import type { Art } from './ArtSheet';
import type { StencilName } from './stencils';

/**
 * A layer that is laid out afresh each frame, out of sprites that are not.
 *
 * Sparks, streaks and strands have no identity to pool by — the fourth spark of this frame is not
 * the fourth spark of the last one — so `ViewPool` has nothing to key them on. What matters is
 * that nothing is built per frame and that they are drawn in the order they were stamped, so this
 * hands the same sprites out in the same order every time and hides the ones it did not need.
 */
export class Stamps {
  readonly container = new Container();
  readonly #art: Art;
  readonly #sprites: Sprite[] = [];
  #used = 0;
  #shown = 0;

  constructor(art: Art) {
    this.#art = art;
  }

  begin(): void {
    this.#used = 0;
  }

  /** A sprite centred on this point, upright, untinted and full size, whatever it was last frame. */
  stamp(name: StencilName, x: number, y: number): Sprite {
    let sprite = this.#sprites[this.#used];
    if (sprite === undefined) {
      sprite = new Sprite();
      sprite.anchor.set(0.5);
      this.#sprites.push(sprite);
      this.container.addChild(sprite);
    }
    this.#used += 1;
    sprite.texture = this.#art.texture(name);
    sprite.visible = true;
    sprite.position.set(x, y);
    sprite.rotation = 0;
    sprite.scale.set(1);
    sprite.alpha = 1;
    sprite.tint = 0xffffff;
    return sprite;
  }

  /** One of the long stencils, stretched to run from one point to another. */
  span(name: StencilName, length: number, fromX: number, fromY: number, toX: number, toY: number): Sprite {
    const sprite = this.stamp(name, (fromX + toX) / 2, (fromY + toY) / 2);
    sprite.rotation = Math.atan2(toY - fromY, toX - fromX);
    sprite.scale.x = Math.hypot(toX - fromX, toY - fromY) / length;
    return sprite;
  }

  end(): void {
    for (let i = this.#used; i < this.#shown; i += 1) {
      const sprite = this.#sprites[i];
      if (sprite !== undefined) sprite.visible = false;
    }
    this.#shown = this.#used;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}
