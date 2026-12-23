import type { Container } from 'pixi.js';
import { BURST_ON_DEATH_RADIUS } from '@game/content/rules';
import { sumOf } from '@game/systems/effects';
import type { SimState } from '@game/types';
import type { Director } from '../acting/Director';
import type { Art } from '../art/ArtSheet';
import { Stamps } from '../art/Stamps';
import { noise } from '../art/noise';
import { GERM_RAMPS, hex } from '../art/palette';
import { SPREAD } from '../art/stencils';
import { SPLAT_SECONDS, clamp01, splatFlight } from '../effects';
import type { Motion } from '../motion';

const DROPLETS = 9;
const CRUMBS = 4;
const RING_SECONDS = 0.25;
const RING_REACH = 26;
const GULP_TINT = 0xd2fff8;
const KISS_TINT = 0xd6ff9e;

interface Splat {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly tints: readonly [number, number];
  readonly seed: number;
  /** Swallowed rather than burst: a few crumbs at the mouth, and nothing where it stood. */
  readonly swallowed: boolean;
  /** How far a death throws damage or its tag, on a case where it does. */
  readonly blast: number;
  age: number;
}

/**
 * Splashes where germs burst.
 *
 * Purely an echo: the kill was instant, the energy has already ticked up, and the simulation knows
 * nothing about this. Under reduced motion there is none of it, and the count over the cluster is
 * left to say the same thing standing still.
 */
export class SplatLayer {
  readonly container: Container;
  readonly #stamps: Stamps;
  readonly #splats: Splat[] = [];
  #state: SimState | null = null;

  constructor(art: Art) {
    this.#stamps = new Stamps(art);
    this.container = this.#stamps.container;
  }

  draw(state: SimState, director: Director, elapsedSeconds: number, motion: Motion): void {
    if (state !== this.#state) {
      this.#state = state;
      this.#splats.length = 0;
    }
    this.#age(elapsedSeconds);
    if (motion === 'full') this.#open(state, director);

    this.#stamps.begin();
    for (const splat of this.#splats) this.#draw(splat);
    this.#stamps.end();
  }

  #age(elapsedSeconds: number): void {
    let kept = 0;
    for (const splat of this.#splats) {
      splat.age += elapsedSeconds;
      if (splat.age >= SPLAT_SECONDS) continue;
      this.#splats[kept] = splat;
      kept += 1;
    }
    this.#splats.length = kept;
  }

  #open(state: SimState, director: Director): void {
    // A burst that hurts and a tag that is passed on reach exactly as far, so one ring says both.
    const spreads = sumOf(state.heat, (effects) => effects.burstOnDeath) > 0
      || sumOf(state.heat, (effects) => effects.contagion) > 0;
    for (const kill of director.kills) {
      const eater = state.towers.find((tower) => tower.spotIndex === kill.eatenBy);
      const { lit, base } = GERM_RAMPS[kill.kind];
      this.#splats.push({
        x: eater?.x ?? kill.x,
        y: eater === undefined ? kill.y : eater.y - 14,
        radius: kill.radius,
        tints: eater === undefined ? [hex(lit), hex(base)] : [GULP_TINT, GULP_TINT],
        seed: kill.id * 17,
        swallowed: eater !== undefined,
        blast: spreads && kill.tagged ? BURST_ON_DEATH_RADIUS : 0,
        age: 0,
      });
    }
  }

  #draw(splat: Splat): void {
    const { x, y, seed, age, swallowed } = splat;
    const left = 1 - age / SPLAT_SECONDS;
    const count = swallowed ? CRUMBS : DROPLETS;
    for (let i = 0; i < count; i += 1) {
      const angle = swallowed ? -Math.PI / 2 + (noise(seed + i) - 0.5) : noise(seed + i) * Math.PI * 2;
      const flown = splatFlight(age) * (swallowed ? 14 : splat.radius + 12 + noise(seed + i + 20) * 22);
      const droplet = this.#stamps.stamp('dot', x + Math.cos(angle) * flown, y + Math.sin(angle) * flown);
      droplet.scale.set((0.4 + noise(seed + i + 40) * 0.8) * (0.4 + left * 0.6));
      droplet.alpha = left;
      droplet.tint = splat.tints[i % 2 === 0 ? 0 : 1];
    }

    if (age < RING_SECONDS && !swallowed) this.#ring(x, y, RING_REACH, clamp01(age / RING_SECONDS), splat.tints[0]);
    if (splat.blast > 0) this.#ring(x, y, splat.blast, 1 - left, KISS_TINT);
  }

  #ring(x: number, y: number, reach: number, at: number, tint: number): void {
    const ring = this.#stamps.stamp('ring', x, y);
    ring.scale.set((0.3 + 0.7 * at) * (reach / SPREAD));
    ring.alpha = 1 - at;
    ring.tint = tint;
  }

  destroy(): void {
    this.#stamps.destroy();
  }
}
