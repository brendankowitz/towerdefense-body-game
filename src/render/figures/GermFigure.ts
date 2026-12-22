import { Container, type Sprite } from 'pixi.js';
import type { PathogenKind } from '@game/types';
import type { Art } from '../art/ArtSheet';
import { UNIT, type StencilName } from '../art/stencils';
import { Face, centred } from './Face';
import { Stretch } from './Stretch';
import { germExpression, type GermMood } from './expressions';

const R = UNIT;

/** What turns behind a germ while the face on it stays level, and how fast, in radians a second. */
const SPINNERS: Partial<Record<PathogenKind, { readonly stencil: StencilName; readonly rate: number }>> = {
  virus: { stencil: 'spin-virus', rate: 0.6 },
  pollen: { stencil: 'spin-pollen', rate: 0.3 },
};

/** The halo a germ wears while it is putting itself back together. */
const MENDING_TINT = 0xc6ff7a;

export interface GermPose extends GermMood {
  readonly look: number;
  /** Scale it stands at when nobody is eating it. */
  readonly size: number;
  readonly tagged: boolean;
  /** How far down a phagocyte's throat it has gone, 0 to 1, and which way that is. */
  readonly swallowed: number;
  readonly towardsMouth: number;
  readonly clock: number;
}

/** One germ, `UNIT` across from its middle. */
export class GermFigure extends Container {
  readonly #art: Art;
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
    this.#halo = centred(art, 'glow');
    this.#halo.tint = MENDING_TINT;
    this.#spinner = centred(art, 'spin-virus');
    this.#body = centred(art, 'germ-staph');
    this.#face = new Face(art);
    this.#face.scale.set(0.95);
    this.#tag = centred(art, 'tag');
    this.#stretch.body.addChild(this.#spinner, this.#body, this.#face, this.#tag);
    this.addChild(this.#halo, this.#stretch);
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

    this.#tag.visible = pose.tagged;
    this.#tag.position.y = -R * 1.75 + Math.sin(clock * 6) * R * 0.08;
    this.#face.show(germExpression(pose), pose.look, clock);
  }
}
