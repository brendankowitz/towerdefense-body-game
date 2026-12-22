import type { Container } from 'pixi.js';
import type { Point } from '@game/types';
import {
  MOVE_SECONDS, SNAP_SECONDS, type Director, type Shot, type Snapshot,
} from '../acting/Director';
import { CELL_RADIUS, muzzles } from '../acting/muzzle';
import type { Art } from '../art/ArtSheet';
import { Stamps } from '../art/Stamps';
import { noise } from '../art/noise';
import { REACH, SPREAD } from '../art/stencils';
import type { Motion } from '../motion';

const TAU = Math.PI * 2;

/** The shapes a bolt can fork into. */
const BOLTS = ['bolt-0', 'bolt-1', 'bolt-2', 'bolt-3'] as const;

/** Times a bolt jumps to a new shape before it is gone. */
const REFORKS = 5;
const GRANULES = 18;

/** How far a scan sweeps to either side of what it is reading. */
const SWEEP = 11;

/** The share of a photograph's life it hangs where it was taken before being filed. */
const DEVELOPING = 0.25;
const PHOTO_SIZE = 0.62;

/**
 * The moment an effect is frozen at under reduced motion: lit, landed and at full reach. It is held
 * there and fades, so who hit what is still said and nothing flickers or travels to say it.
 */
const HELD_AT = 0.3;

/**
 * Everything a cell throws, leaving from the part of its face that threw it.
 *
 * Each attack is its own kind of thing — forked lightning, twin beams that meet, a cloud, a thin
 * sweeping light — because a player tells them apart by shape long before colour.
 */
export class ShotLayer {
  readonly container: Container;
  readonly #stamps: Stamps;

  constructor(art: Art) {
    this.#stamps = new Stamps(art);
    this.container = this.#stamps.container;
  }

  draw(director: Director, motion: Motion): void {
    this.#stamps.begin();
    for (const shot of director.shots) {
      const played = Math.min(1, shot.age / MOVE_SECONDS[shot.attack]);
      const at = motion === 'reduced' ? HELD_AT : played;
      const fade = 1 - played;
      if (shot.attack === 'mast') {
        this.#sneeze(shot, at, fade);
        continue;
      }
      const from = muzzles(shot.attack, CELL_RADIUS * shot.size, director.clock, shot.look)
        .map(([x, y]): Point => [shot.fromX + x, shot.fromY + y]);
      if (shot.attack === 'anti') this.#zap(shot, from, at, fade);
      else if (shot.attack === 'nk') this.#laser(shot, from, at, motion === 'reduced' ? fade : 1);
      else this.#scan(shot, from, at, motion === 'reduced' ? fade : 1);
    }
    for (const snap of director.snapshots) this.#photograph(snap, motion);
    this.#stamps.end();
  }

  /** One bolt from each antenna, forking afresh a few times as it dies. */
  #zap(shot: Shot, from: readonly Point[], at: number, fade: number): void {
    const jump = shot.seed + Math.floor(at * REFORKS) * 31;
    from.forEach(([x, y], i) => {
      const bolt = this.#stamps.span(
        BOLTS[Math.floor(noise(jump + i * 50) * BOLTS.length)] ?? 'bolt-0', REACH,
        x, y, shot.toX, shot.toY,
      );
      bolt.alpha = fade;
      bolt.scale.y = noise(jump + i) < 0.5 ? 1 : -1;
    });
    const spark = this.#stamps.stamp('spark', shot.toX, shot.toY);
    spark.tint = 0xf4ffd0;
    spark.alpha = fade;
    spark.rotation = noise(jump) * TAU;
  }

  /** Both eyes at once, meeting on one point. Swells in, holds and thins away. */
  #laser(shot: Shot, from: readonly Point[], at: number, fade: number): void {
    const width = at < 0.15 ? at / 0.15 : 1 - (at - 0.15) / 0.85;
    const alpha = Math.min(1, width * 1.6) * fade;
    for (const [x, y] of from) {
      const beam = this.#stamps.span('laser', REACH, x, y, shot.toX, shot.toY);
      beam.scale.y = width * (0.5 + shot.size * 0.5);
      beam.alpha = alpha;
    }
    const flare = this.#stamps.stamp('flare', shot.toX, shot.toY);
    flare.scale.set((0.55 + at * 0.75) * (0.4 + width * 0.6));
    flare.rotation = at * 0.6;
    flare.alpha = alpha;
  }

  /** Granules thrown to the true edge of the burst: the ring stops where the damage did. */
  #sneeze(shot: Shot, at: number, fade: number): void {
    const { fromX: x, fromY: y, reach } = shot;
    const front = reach * (1 - (1 - at) ** 3);
    const cloud = this.#stamps.stamp('cloud', x, y);
    cloud.tint = 0xff9fda;
    cloud.scale.set(front / SPREAD);
    cloud.alpha = fade * 0.45;
    const ring = this.#stamps.stamp('ring', x, y);
    ring.tint = 0xffd9f1;
    ring.scale.set(front / SPREAD);
    ring.alpha = fade;
    for (let i = 0; i < GRANULES; i += 1) {
      const a = (i / GRANULES) * TAU + noise(i) * 0.3;
      const flown = front * (0.6 + noise(i + 5) * 0.38);
      const trail = this.#stamps.stamp('streak', x + Math.cos(a) * (flown - 7), y + Math.sin(a) * (flown - 7));
      trail.rotation = a;
      trail.scale.set(fade, 1.3);
      trail.tint = 0xffc4ea;
      trail.alpha = fade;
      const granule = this.#stamps.stamp('dot', x + Math.cos(a) * flown, y + Math.sin(a) * flown);
      granule.scale.set(0.75 * (1 - at * 0.5));
      granule.tint = i % 2 === 0 ? 0xf55fb8 : 0xffffff;
      granule.alpha = fade;
    }
  }

  /** A thin reading light swept once over the germ. Feeble and flickering in a cell that knows nothing. */
  #scan(shot: Shot, from: readonly Point[], at: number, fade: number): void {
    const [eye] = from;
    if (eye === undefined) return;
    const [x, y] = eye;
    const distance = Math.hypot(shot.toX - x, shot.toY - y) || 1;
    const acrossX = -(shot.toY - y) / distance;
    const acrossY = (shot.toX - x) / distance;
    const swept = Math.cos(at * TAU) * SWEEP;
    const spotX = shot.toX + acrossX * swept;
    const spotY = shot.toY + acrossY * swept;
    const strength = 0.25 + shot.learned * 0.75;
    const flicker = shot.learned < 0.33 ? 0.55 + noise(Math.floor(at * 9)) * 0.45 : 1;
    const alpha = Math.sqrt(Math.max(0, Math.sin(Math.min(1, at * 1.15) * Math.PI))) * flicker * fade;

    this.#stamps.span('fan', REACH, x, y, shot.toX, shot.toY).alpha = alpha * (0.5 + strength * 0.5);
    const beam = this.#stamps.span('scan', REACH, x, y, spotX, spotY);
    beam.scale.y = 0.35 + strength * 0.75;
    beam.alpha = alpha;
    const spot = this.#stamps.stamp('dot', spotX, spotY);
    spot.scale.set(0.4 + strength * 0.8);
    spot.alpha = alpha;
  }

  /** An instant photograph of the germ, which then goes into the head that took it. */
  #photograph(snap: Snapshot, motion: Motion): void {
    const at = snap.age / SNAP_SECONDS;
    const filed = motion === 'reduced' || at < DEVELOPING ? 0 : ((at - DEVELOPING) / (1 - DEVELOPING)) ** 1.6;
    const x = snap.fromX + (snap.toX - snap.fromX) * filed;
    const y = snap.fromY + (snap.toY - snap.fromY) * filed - Math.sin(filed * Math.PI) * 22;
    const size = PHOTO_SIZE * (at < DEVELOPING && motion === 'full' ? 0.6 + at * 1.6 : 1) * (1 - filed * 0.65);
    const turn = -0.15 + filed * 1.2;
    const alpha = motion === 'reduced' ? 1 - at : 1;

    const print = this.#stamps.stamp('photo', x, y);
    print.scale.set(size);
    print.rotation = turn;
    print.alpha = alpha;
    const portrait = this.#stamps.stamp(`germ-${snap.kind}`, x + Math.sin(turn) * 2 * size, y - Math.cos(turn) * 2 * size);
    portrait.scale.set(size * 0.34);
    portrait.rotation = turn;
    portrait.alpha = alpha;
  }

  destroy(): void {
    this.#stamps.destroy();
  }
}
