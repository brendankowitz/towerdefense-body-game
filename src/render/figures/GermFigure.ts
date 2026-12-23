import { Container, type Sprite } from 'pixi.js';
import type { PathogenKind } from '@game/types';
import type { Art } from '../art/ArtSheet';
import { UNIT, type StencilName } from '../art/stencils';
import { Face, centred } from './Face';
import { Stretch } from './Stretch';
import { germExpression, idling, type GermMood, type Idle } from './expressions';

const R = UNIT;

/** What turns behind a germ while the face on it stays level, and how fast, in radians a second. */
const SPINNERS: Partial<Record<PathogenKind, { readonly stencil: StencilName; readonly rate: number }>> = {
  virus: { stencil: 'spin-virus', rate: 0.6 },
  pollen: { stencil: 'spin-pollen', rate: 0.3 },
};

/** The halo a germ wears while it is putting itself back together. */
const MENDING_TINT = 0xc6ff7a;

/** The glow round a germ being cooked by the fever, and what boils off it. */
const SIMMER_TINT = 0xffe27a;
const BUBBLES = 4;
const BUBBLE_PERIOD = 0.9;

export interface GermPose extends GermMood {
  readonly look: number;
  /** Scale it stands at when nobody is eating it. */
  readonly size: number;
  readonly tagged: boolean;
  /** The fever is hot enough to be hurting it. */
  readonly simmering: boolean;
  /** How far down a phagocyte's throat it has gone, 0 to 1, and which way that is. */
  readonly swallowed: number;
  readonly towardsMouth: number;
  readonly clock: number;
  readonly idle?: Idle;
}

/** One germ, `UNIT` across from its middle. */
export class GermFigure extends Container {
  readonly #art: Art;
  readonly #heat: Sprite;
  readonly #bubbles: readonly Sprite[];
  readonly #halo: Sprite;
  readonly #stretch = new Stretch();
  readonly #spinner: Sprite;
  readonly #body: Sprite;
  readonly #face: Face;
  readonly #tag: Sprite;
  #kind: PathogenKind = 'staph';

  constructor(art: Art) {
    super();
    this.#art = art;
    this.#heat = centred(art, 'glow');
    this.#heat.tint = SIMMER_TINT;
    this.#bubbles = Array.from({ length: BUBBLES }, () => centred(art, 'bubble'));
    this.#halo = centred(art, 'glow');
    this.#halo.tint = MENDING_TINT;
    this.#spinner = centred(art, 'spin-virus');
    this.#body = centred(art, 'germ-staph');
    this.#face = new Face(art);
    this.#face.scale.set(0.95);
    this.#tag = centred(art, 'tag');
    this.#stretch.body.addChild(this.#spinner, this.#body, this.#face, this.#tag);
    this.addChild(this.#heat, this.#halo, ...this.#bubbles, this.#stretch);
  }

  /** A pooled figure plays whichever germ it is handed: a kind is one texture and a temper. */
  cast(kind: PathogenKind): void {
    this.#kind = kind;
    this.#body.texture = this.#art.texture(`germ-${kind}`);
    const spinner = SPINNERS[kind];
    this.#spinner.visible = spinner !== undefined;
    if (spinner !== undefined) this.#spinner.texture = this.#art.texture(spinner.stencil);
    this.#face.position.y = kind === 'toxin' ? R * 0.16 : 0;
  }

  pose(pose: GermPose): void {
    const { clock, held } = pose;
    if (held) {
      this.#stretch.pull(pose.towardsMouth, 1.25, 0.8);
      this.#stretch.position.set(0, 0);
      this.scale.set(pose.size * (1 - pose.swallowed * 0.62));
    } else {
      const bob = Math.sin(clock * 9);
      this.#stretch.squash(1 + bob * 0.07, 1 - bob * 0.07);
      this.#stretch.position.set(
        pose.zapped ? Math.sin(clock * 70) * R * 0.12 : 0, -Math.abs(bob) * R * 0.2,
      );
      this.scale.set(pose.size);
    }

    this.#spinner.rotation = clock * (SPINNERS[this.#kind]?.rate ?? 0);
    this.#body.rotation = this.#kind === 'vesper' ? Math.sin(clock * 2) * 0.2 : 0;

    this.#halo.visible = pose.mending;
    this.#halo.scale.set(1.75 + Math.sin(clock * 5) * 0.12);
    this.#halo.alpha = 0.55;

    this.#simmer(pose.simmering && !held, clock);

    this.#tag.visible = pose.tagged;
    this.#tag.position.y = -R * 1.75 + Math.sin(clock * 6) * R * 0.08;
    this.#face.show(idling(germExpression(pose), pose.idle), pose.look, clock);
  }

  /**
   * Bubbles up both flanks, behind the body, so the face and the tag over it stay clear. They are
   * spread along the climb rather than started together: a still, or a board whose clock has been
   * stopped for reduced motion, shows a germ boiling just as plainly.
   */
  #simmer(simmering: boolean, clock: number): void {
    this.#heat.visible = simmering;
    this.#heat.scale.set(2.1);
    this.#bubbles.forEach((bubble, i) => {
      bubble.visible = simmering;
      if (!simmering) return;
      const climbed = (clock / BUBBLE_PERIOD + i / BUBBLES) % 1;
      const side = i % 2 === 0 ? -1 : 1;
      bubble.position.set(side * R * (1.25 + Math.sin(climbed * 7 + i) * 0.12), R * (0.7 - climbed * 2.1));
      bubble.scale.set(0.7 + climbed * 0.6);
      bubble.alpha = Math.min(1, (1 - climbed) * 3);
    });
  }
}
