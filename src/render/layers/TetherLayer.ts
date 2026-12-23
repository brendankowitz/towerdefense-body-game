import type { Container } from 'pixi.js';
import { sumOf } from '@game/systems/effects';
import type { SimState } from '@game/types';
import { CELL_RADIUS, mouthOf } from '../acting/muzzle';
import type { Director } from '../acting/Director';
import type { Art } from '../art/ArtSheet';
import { Stamps } from '../art/Stamps';
import { noise } from '../art/noise';
import { REACH } from '../art/stencils';

/** Barbs along each strand of a clot that hurts what it slows, on alternate sides of it. */
const BARBS = 4;
const BARB_TINT = 0xfff0d0;

const STREAKS = 9;
const STREAKS_PER_SECOND = 1.9;
/** The draught is drawn a little past the germ, so the germ is in it and not at the end of it. */
const DRAUGHT_OVERREACH = 12;

/**
 * What joins a cell to a germ for as long as it has hold of it: a clot's sticky strands, and the
 * air going down a phagocyte's throat.
 *
 * Under reduced motion both are drawn and neither moves. They carry a fact — which body this cell
 * has taken — that nothing else on the board states.
 */
export class TetherLayer {
  readonly container: Container;
  readonly #stamps: Stamps;

  constructor(art: Art) {
    this.#stamps = new Stamps(art);
    this.container = this.#stamps.container;
  }

  draw(state: SimState, director: Director): void {
    const { clock } = director;
    const barbed = sumOf(state.heat, (effects) => effects.thorns) > 0;
    this.#stamps.begin();

    director.strands.forEach(({ tower, enemy }, i) => {
      const strand = this.#stamps.span('fibrin', REACH, tower.x, tower.y, enemy.x, enemy.y);
      // Sagging and springing back, alternately above the line and below it.
      strand.scale.y = (i % 2 === 0 ? 1 : -1) * (0.75 + Math.sin(clock * 5 + i * 2) * 0.35);
      if (barbed) this.#barbs(tower.x, tower.y, enemy.x, enemy.y);
    });

    for (const tower of state.towers) {
      if (tower.kind !== 'phago' || tower.holdingEnemyId === null) continue;
      const prey = state.enemies.find((enemy) => enemy.id === tower.holdingEnemyId);
      if (prey === undefined) continue;
      const [mouthX, mouthY] = mouthOf(CELL_RADIUS, director.look(tower.spotIndex));
      this.#inhale(tower.x + mouthX, tower.y + mouthY, prey.x, prey.y, clock);
    }
    this.#stamps.end();
  }

  /** Stops short of both ends, which are two faces. */
  #barbs(fromX: number, fromY: number, toX: number, toY: number): void {
    const angle = Math.atan2(toY - fromY, toX - fromX);
    for (let i = 0; i < BARBS; i += 1) {
      const along = 0.3 + (i / (BARBS - 1)) * 0.4;
      const barb = this.#stamps.stamp('streak', fromX + (toX - fromX) * along, fromY + (toY - fromY) * along);
      barb.rotation = angle + (i % 2 === 0 ? 1 : -1) * 1.1;
      barb.scale.set(0.75, 1.1);
      barb.tint = BARB_TINT;
    }
  }

  #inhale(mouthX: number, mouthY: number, preyX: number, preyY: number, clock: number): void {
    const distance = Math.hypot(preyX - mouthX, preyY - mouthY) + DRAUGHT_OVERREACH;
    const angle = Math.atan2(preyY - mouthY, preyX - mouthX);
    const alongX = Math.cos(angle);
    const alongY = Math.sin(angle);
    this.#stamps.span(
      'draught', REACH, mouthX, mouthY, mouthX + alongX * distance, mouthY + alongY * distance,
    );

    for (let i = 0; i < STREAKS; i += 1) {
      const from = 1 - ((clock * STREAKS_PER_SECOND + i / STREAKS) % 1);
      const lane = (noise(i + 3) * 2 - 1) * (4 + 14 * from * from) + Math.sin(from * 9 + i) * 1.5;
      const streak = this.#stamps.stamp(
        'streak',
        mouthX + alongX * from * distance - alongY * lane,
        mouthY + alongY * from * distance + alongX * lane,
      );
      streak.rotation = angle;
      streak.alpha = Math.sin(from * Math.PI) * 0.95;
      streak.scale.set((distance * 0.16) / 12, 1);
    }
  }

  destroy(): void {
    this.#stamps.destroy();
  }
}
