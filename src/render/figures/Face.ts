import { Container, Sprite } from 'pixi.js';
import type { Art } from '../art/ArtSheet';
import { UNIT, type StencilName } from '../art/stencils';
import type { Expression, Eyes } from './expressions';

const R = UNIT;
const EYE_X = R * 0.33;
const EYE_Y = -R * 0.08;
const MOUTH_Y = R * 0.42;
const SWEAT_PER_SECOND = 1.3;

type EyeShape = Exclude<Eyes, 'aim'>;

/** Eyes with nothing in them. The rest are a white with a pupil that can look somewhere. */
const CLOSED: Partial<Record<EyeShape, StencilName>> = {
  shut: 'eye-shut', sleep: 'eye-sleep', happy: 'eye-happy', dizzy: 'eye-dizzy',
};

/** Sprites are centred everywhere on the board: every stencil is painted round its own middle. */
export function centred(art: Art, name: StencilName): Sprite {
  const sprite = new Sprite(art.texture(name));
  sprite.anchor.set(0.5);
  return sprite;
}

class Eye extends Container {
  readonly #art: Art;
  readonly #side: -1 | 1;
  readonly #white: Sprite;
  readonly #glow: Sprite;
  readonly #pupil: Sprite;
  readonly #lid: Sprite;
  readonly #brow: Sprite;

  constructor(art: Art, side: -1 | 1) {
    super();
    this.#art = art;
    this.#side = side;
    this.#white = centred(art, 'eye-white');
    this.#glow = centred(art, 'eye-glow');
    this.#pupil = centred(art, 'pupil');
    this.#lid = centred(art, 'eye-shut');
    this.#brow = centred(art, 'brow-mad');
    // Features are painted for the left eye. The right one is its mirror image.
    this.#lid.scale.x = -side;
    this.#brow.scale.x = -side;
    this.position.set(side * EYE_X, EYE_Y);
    this.addChild(this.#white, this.#glow, this.#pupil, this.#lid, this.#brow);
  }

  show(shape: EyeShape, look: number, glow: number): void {
    const closed = CLOSED[shape];
    const open = closed === undefined;
    this.#lid.visible = !open;
    this.#white.visible = open;
    this.#glow.visible = open && glow > 0;
    this.#pupil.visible = open && glow < 0.6;
    this.#brow.visible = shape === 'mad' || shape === 'scared';
    if (closed !== undefined) {
      this.#lid.texture = this.#art.texture(closed);
      return;
    }

    this.#white.scale.set(shape === 'wide' || shape === 'scared' ? 1.2 : 1);
    this.#pupil.scale.set(shape === 'scared' ? 0.65 : 1);
    this.#pupil.position.set(Math.cos(look) * R * 0.1, Math.sin(look) * R * 0.1);
    this.#glow.alpha = glow;
    this.#glow.scale.set(0.6 + 0.4 * glow);
    if (shape === 'mad') {
      this.#brow.texture = this.#art.texture('brow-mad');
      this.#brow.position.set(0, -R * 0.24);
    } else if (shape === 'scared') {
      this.#brow.texture = this.#art.texture('brow-worry');
      this.#brow.position.set(-this.#side * R * 0.02, -R * 0.39);
    }
  }
}

/** A face, on a body `UNIT` across from its middle. Cells and germs wear the same one. */
export class Face extends Container {
  readonly #art: Art;
  readonly #features = new Container();
  readonly #left: Eye;
  readonly #right: Eye;
  readonly #cheeks: readonly [Sprite, Sprite];
  readonly #blushes: readonly [Sprite, Sprite];
  readonly #mouth: Sprite;
  readonly #sweat: Sprite;

  constructor(art: Art) {
    super();
    this.#art = art;
    this.#left = new Eye(art, -1);
    this.#right = new Eye(art, 1);
    this.#cheeks = [centred(art, 'cheek'), centred(art, 'cheek')];
    this.#blushes = [centred(art, 'blush'), centred(art, 'blush')];
    this.#mouth = centred(art, 'mouth-smile');
    this.#mouth.position.y = MOUTH_Y;
    this.#sweat = centred(art, 'sweat');
    this.#cheeks[0].position.set(-R * 0.62, R * 0.3);
    this.#cheeks[1].position.set(R * 0.62, R * 0.3);
    this.#blushes[0].position.set(-R * 0.6, R * 0.24);
    this.#blushes[1].position.set(R * 0.6, R * 0.24);
    this.#features.addChild(this.#left, this.#right, ...this.#cheeks, ...this.#blushes, this.#mouth);
    this.addChild(this.#features, this.#sweat);
  }

  /** `look` is where the eyes point, in radians. `clock` only moves the sweat. */
  show(expression: Expression, look: number, clock: number): void {
    const { eyes, mouth, open, turn, puff, blush, glow, sweat } = expression;
    const lookX = Math.cos(look);
    const lookY = Math.sin(look);
    this.#features.position.set(lookX * R * turn, lookY * R * turn * 0.8);

    // Aiming narrows the eye on the side of the target and shuts the other one.
    const leading = lookX < 0 ? 'left' : 'right';
    this.#left.show(eyes === 'aim' ? (leading === 'left' ? 'mad' : 'shut') : eyes, look, glow);
    this.#right.show(eyes === 'aim' ? (leading === 'right' ? 'mad' : 'shut') : eyes, look, glow);

    this.#mouth.texture = this.#art.texture(`mouth-${mouth}`);
    this.#mouth.scale.set(mouth === 'o' ? 0.3 + open * 0.72 : 1);

    for (const cheek of this.#cheeks) {
      cheek.visible = puff > 0;
      cheek.scale.set(puff);
    }
    for (const spot of this.#blushes) {
      spot.visible = blush > 0;
      spot.alpha = Math.min(1, blush);
    }

    this.#sweat.visible = sweat;
    if (sweat) {
      const fallen = (clock * SWEAT_PER_SECOND) % 1;
      this.#sweat.position.set(R * 0.85, R * (-0.6 + fallen * 0.9));
      this.#sweat.alpha = 1 - fallen;
    }
  }
}
