import { Container, type Sprite } from 'pixi.js';
import type { DefenderKind } from '@game/types';
import type { MemoryStage } from '../acting/Director';
import { antennaTips } from '../acting/muzzle';
import type { Art } from '../art/ArtSheet';
import { noise } from '../art/noise';
import { UNIT } from '../art/stencils';
import { Face, centred } from './Face';
import { Stretch } from './Stretch';
import { cellExpression, idling, type CellMood, type Idle } from './expressions';

const R = UNIT;

/** What a cell is doing, plus what only its body shows. */
export interface CellPose extends CellMood {
  readonly look: number;
  /** How full a phagocyte is, 0 to 1. */
  readonly full: number;
  /** How brightly a memory cell's flash is lit, 0 to 1. */
  readonly flash: number;
  /** Tells two of a kind apart, so they do not breathe in step. */
  readonly seed: number;
  readonly idle?: Idle;
}

/** What one kind of cell does with its body. Its face is the same machinery for all of them. */
interface Costume {
  readonly pose: (pose: CellPose) => void;
}

/** How much bigger a fed-up phagocyte is than a hungry one. */
const FULL_GROWTH = 0.24;

/** A student is small and a professor is not: size is the part of learning seen from furthest off. */
const STAGE_SIZE: Readonly<Record<MemoryStage, number>> = { 0: 0.8, 1: 0.98, 2: 1.12 };

const ZED_PERIOD = 2;
const STARS = 3;

/**
 * One cell, `UNIT` across from its middle, made of stencils that are only ever moved.
 *
 * Everything it can show is built up front and switched on when it applies, so posing it touches
 * transforms, tints and textures and never a line of geometry.
 */
export class CellFigure extends Container {
  readonly kind: DefenderKind;
  readonly #stretch = new Stretch();
  readonly #face: Face;
  readonly #costume: Costume;
  readonly #stars: readonly Sprite[];
  readonly #zeds: readonly Sprite[];

  constructor(art: Art, kind: DefenderKind) {
    super();
    this.kind = kind;
    this.#face = new Face(art);
    this.addChild(this.#stretch);
    this.#costume = this.#dress(art);
    this.#stars = Array.from({ length: STARS }, () => centred(art, 'star'));
    this.#zeds = [centred(art, 'zed'), centred(art, 'zed')];
    this.addChild(...this.#stars, ...this.#zeds);
  }

  pose(pose: CellPose): void {
    this.#stretch.position.set(0, 0);
    this.#stretch.squash(1, 1);
    this.#costume.pose(pose);
    this.#face.show(idling(cellExpression(pose), pose.idle), pose.look, pose.clock);

    // Seeing stars. Nothing else goes round a cell, so it is the one mark that means "knocked out".
    this.#stars.forEach((star, i) => {
      star.visible = pose.stunned;
      if (!pose.stunned) return;
      const a = pose.clock * 4 + (i / STARS) * Math.PI * 2 + 0.5;
      star.position.set(Math.cos(a) * R * 1.05, -R * 1.2 + Math.sin(a) * R * 0.3);
      star.rotation = a;
    });

    this.#zeds.forEach((zed, i) => {
      zed.visible = pose.resting && !pose.stunned;
      if (!zed.visible) return;
      const k = (pose.clock / ZED_PERIOD + i / this.#zeds.length + 0.35) % 1;
      zed.position.set(R * (0.75 + k * 0.7), -R * (0.8 + k * 0.8));
      zed.scale.set(0.6 + k * 0.7);
      zed.alpha = Math.min(1, Math.sin(k * Math.PI) * 1.6);
    });
  }

  #dress(art: Art): Costume {
    switch (this.kind) {
      case 'phago': return this.#phagocyte(art);
      case 'anti': return this.#antibody(art);
      case 'nk': return this.#killer(art);
      case 'mast': return this.#mast(art);
      case 'mem': return this.#memory(art);
      case 'clot': return this.#clot(art);
    }
  }

  /** Inhales, gulps, swells and sleeps it off. */
  #phagocyte(art: Art): Costume {
    const edge = centred(art, 'phago-edge');
    const skin = centred(art, 'cell-phago');
    const belly = centred(art, 'phago-belly');
    belly.position.y = R * 0.74;
    const bulk = new Container();
    bulk.addChild(edge, skin, belly);
    this.#stretch.body.addChild(bulk, this.#face);

    return {
      pose: ({ holding, act, look, full, clock, seed }) => {
        if (holding) {
          const gasp = Math.sin(clock * 22) * 0.03;
          this.#stretch.position.set(Math.cos(look) * R * 0.16, Math.sin(look) * R * 0.16);
          this.#stretch.pull(look, 1.14 + gasp, 0.92 - gasp);
        } else if (act < 1) {
          const swallow = Math.sin(act * Math.PI);
          this.#stretch.squash(1 + swallow * 0.26, 1 - swallow * 0.18);
        }
        bulk.scale.set(1 + full * FULL_GROWTH);
        edge.rotation = clock * 0.4 + seed;
        belly.visible = full > 0.04;
        belly.scale.set(0.35 + full * 0.75);
      },
    };
  }

  /** Two antennae that gather light while it takes aim down one eye, and the kick when it fires. */
  #antibody(art: Art): Costume {
    const stalks = [centred(art, 'stalk'), centred(art, 'stalk')] as const;
    const glows = [centred(art, 'glow'), centred(art, 'glow')] as const;
    const bulbs = [centred(art, 'bulb'), centred(art, 'bulb')] as const;
    for (const glow of glows) glow.tint = 0xd9ff7a;
    this.#stretch.body.addChild(...stalks, ...glows, ...bulbs, centred(art, 'cell-anti'), this.#face);

    return {
      pose: ({ act, charge, look, clock }) => {
        const kick = (1 - act) * 0.2 * R;
        this.#stretch.position.set(-Math.cos(look) * kick, -Math.sin(look) * kick);
        const light = Math.max(charge, 1 - act);
        antennaTips(R, clock, look).forEach(([x, y], i) => {
          const stalk = stalks[i === 0 ? 0 : 1];
          const footX = x * 0.4;
          const footY = -R * 0.6;
          stalk.position.set((footX + x) / 2, (footY + y) / 2);
          stalk.rotation = Math.atan2(y - footY, x - footX) + Math.PI / 2;
          stalk.scale.y = Math.hypot(x - footX, y - footY) / R;
          const bulb = bulbs[i === 0 ? 0 : 1];
          bulb.position.set(x, y);
          const glow = glows[i === 0 ? 0 : 1];
          glow.visible = light > 0.15;
          glow.position.set(x, y);
          glow.alpha = light;
          glow.scale.set(0.3 + light * 0.45);
        });
      },
    };
  }

  #killer(art: Art): Costume {
    this.#stretch.body.addChild(centred(art, 'cell-nk'), this.#face);
    return {
      pose: ({ act, charge, look }) => {
        // Leans in as it winds up, so the kick has somewhere to come from.
        const kick = ((1 - act) * 0.34 - charge * 0.1) * R;
        this.#stretch.position.set(-Math.cos(look) * kick, -Math.sin(look) * kick);
      },
    };
  }

  /** Holds its breath, and then does not. */
  #mast(art: Art): Costume {
    const granules = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const granule = centred(art, 'granule');
      granule.position.set(Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82);
      return granule;
    });
    this.#stretch.body.addChild(centred(art, 'cell-mast'), ...granules, this.#face);
    return {
      pose: ({ act, charge, clock }) => {
        const sneezing = act < 1;
        const swell = sneezing ? -0.18 * Math.sin(act * Math.PI) : charge * charge * 0.3;
        this.#stretch.squash(1 + swell, 1 + swell * 0.8);
        if (!sneezing && charge > 0.75) {
          this.#stretch.position.x = (noise(Math.floor(clock * 40)) - 0.5) * R * 0.12;
        }
        // Thrown out with the sneeze and grown back after it.
        for (const granule of granules) granule.scale.set((0.5 + charge * 0.5) * (sneezing ? act : 1));
      },
    };
  }

  /** Student, scholar, professor: the body shows how much it has learned. */
  #memory(art: Art): Costume {
    const aura = centred(art, 'glow');
    aura.tint = 0xdccbff;
    aura.position.y = -R * 0.6;
    const sprout = centred(art, 'sprout');
    const scholar = centred(art, 'brain-scholar');
    const professor = centred(art, 'brain-professor');
    const bow = centred(art, 'bow');
    bow.position.y = R * 0.86;
    const glasses = new Container();
    const lenses = [centred(art, 'lens'), centred(art, 'lens')];
    lenses.forEach((lens, i) => { lens.position.x = (i === 0 ? -1 : 1) * R * 0.35; });
    glasses.addChild(...lenses, centred(art, 'glasses'));
    this.#stretch.body.addChild(
      aura, scholar, professor, centred(art, 'cell-mem'), sprout, bow, this.#face, glasses,
    );

    return {
      pose: ({ stage, act, charge, look, flash, clock }) => {
        const size = STAGE_SIZE[stage];
        this.#stretch.squash(size, size);
        sprout.visible = stage === 0;
        scholar.visible = stage === 1;
        professor.visible = stage === 2;
        bow.visible = stage === 2;
        aura.visible = stage === 2;
        aura.alpha = 0.5 + Math.sin(clock * 3) * 0.12;
        aura.scale.set(1.25);

        const turn = act < 1 || charge > 0.4 ? 0.16 : 0.1;
        glasses.position.set(Math.cos(look) * R * turn, -R * 0.08 + Math.sin(look) * R * turn * 0.8);
        const light = Math.max(flash, (1 - act) * 0.6);
        for (const lens of lenses) {
          lens.visible = light > 0;
          lens.alpha = light;
          lens.scale.set(0.85 + flash * 0.6);
        }
      },
    };
  }

  /** Hangs on. The more it is holding the harder it shakes, and it cracks as it wears out. */
  #clot(art: Art): Costume {
    const cracks = centred(art, 'cracks');
    this.#stretch.body.addChild(centred(art, 'cell-clot'), cracks, this.#face);
    return {
      pose: ({ strain, hurt, clock }) => {
        this.#stretch.position.x = (noise(Math.floor(clock * 30)) - 0.5) * R * 0.1 * strain;
        cracks.visible = hurt > 0.2;
        cracks.alpha = Math.min(1, hurt * 1.3);
      },
    };
  }
}
