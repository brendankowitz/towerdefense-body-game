import { Container } from 'pixi.js';
import { PATHOGENS } from '@game/content/pathogens';
import { DEFENDERS } from '@game/content/defenders';
import { positionAt } from '@game/path';
import type { Enemy, PathogenKind, SimState } from '@game/types';
import type { Director } from '../acting/Director';
import { CELL_RADIUS, mouthOf } from '../acting/muzzle';
import type { Art } from '../art/ArtSheet';
import { UNIT } from '../art/stencils';
import { clamp01 } from '../effects';
import { centred } from '../figures/Face';
import { GermFigure } from '../figures/GermFigure';
import { HealthBar } from '../figures/HealthBar';
import { enemyRadius } from '../geometry';
import type { Motion } from '../motion';
import { ViewPool } from '../pool';

/** Drawn a little over the size they are hit at: a face needs the room, and the vessel has it. */
const GERM_SIZE = 1.2;

/** How far ahead a germ looks down the vessel. */
const LOOK_AHEAD = 6;

/** How much of the way into the mouth a germ goes before it is swallowed outright. */
const SWALLOW_REACH = 0.92;
/** Share of the remaining distance covered per second, so a grab is a pull and never a jump. */
const SWALLOW_RATE = 10;

const POP_IN_SECONDS = 0.25;
/** Bands germs are sorted into from back to front. Coarse, so the order is seldom redone. */
const DEPTH_BAND = 8;

class EnemyView {
  readonly root = new Container();
  readonly figure: GermFigure;
  readonly shadow;
  readonly bar: HealthBar;
  kind: PathogenKind | null = null;
  /** How far down a throat it is drawn, which follows how far it has really been digested. */
  swallowed = 0;
  age = 0;

  constructor(art: Art) {
    this.shadow = centred(art, 'shadow');
    this.figure = new GermFigure(art);
    this.bar = new HealthBar(art);
    this.root.visible = false;
    this.root.addChild(this.shadow, this.figure, this.bar);
  }
}

/**
 * The germs. Kills are instant, so there is nowhere in here for a death to be played: the frame a
 * germ leaves the state its view is put away, and what is drawn in its place belongs to
 * `SplatLayer` or to the cell that swallowed it.
 */
export class EnemyLayer {
  readonly container = new Container({ sortableChildren: true });
  readonly #pool: ViewPool<EnemyView>;

  constructor(art: Art) {
    this.#pool = new ViewPool<EnemyView>({
      create: () => {
        const view = new EnemyView(art);
        this.container.addChild(view.root);
        return view;
      },
      attach: (view) => {
        view.root.visible = true;
        view.kind = null;
        view.swallowed = 0;
        view.age = 0;
      },
      detach: (view) => { view.root.visible = false; },
      destroy: (view) => { view.root.destroy({ children: true }); },
    });
  }

  draw(state: SimState, director: Director, elapsedSeconds: number, motion: Motion): void {
    this.#pool.beginFrame();
    for (const enemy of state.enemies) {
      const view = this.#pool.acquire(enemy.id);
      if (view.kind !== enemy.kind) {
        view.kind = enemy.kind;
        view.figure.cast(enemy.kind);
      }
      view.age += elapsedSeconds;
      this.#place(state, director, enemy, view, elapsedSeconds, motion);
    }
    this.#pool.endFrame();
  }

  #place(
    state: SimState, director: Director, enemy: Enemy, view: EnemyView, seconds: number, motion: Motion,
  ): void {
    const stats = PATHOGENS[enemy.kind];
    const radius = enemyRadius(stats.radius, enemy.generation) * GERM_SIZE;
    const health = clamp01(enemy.hp / enemy.maxHp);
    const eater = state.towers.find((tower) => tower.spotIndex === director.eaterOf(enemy.id));
    const [aheadX, aheadY] = positionAt(state.path, enemy.distance + LOOK_AHEAD);

    let x = enemy.x;
    let y = enemy.y;
    let look = Math.atan2(aheadY - y, aheadX - x);
    let towardsMouth = 0;
    if (eater === undefined) {
      view.swallowed = 0;
    } else {
      const [mouthX, mouthY] = mouthOf(CELL_RADIUS, director.look(eater.spotIndex));
      const goalX = eater.x + mouthX;
      const goalY = eater.y + mouthY;
      towardsMouth = Math.atan2(goalY - y, goalX - x);
      look = towardsMouth + Math.PI;
      // With motion reduced it is held where it was caught. The draught to the mouth still says
      // whose it is, and the bar under it still says how much of it is left.
      if (motion === 'full') {
        const wanted = (1 - health) ** 1.4 * SWALLOW_REACH;
        view.swallowed += (wanted - view.swallowed) * Math.min(1, seconds * SWALLOW_RATE);
      }
      x += (goalX - x) * view.swallowed;
      y += (goalY - y) * view.swallowed;
    }

    // Children and revenants appear in the middle of the vessel, out of nothing. Popping up is
    // what says so; one that walks in from the edge does it off the screen.
    const arrived = motion === 'reduced' ? 1 : 0.3 + 0.7 * clamp01(view.age / POP_IN_SECONDS);
    const scale = (radius / UNIT) * arrived;
    const held = eater !== undefined;

    view.root.position.set(x, y);
    view.root.zIndex = Math.round(y / DEPTH_BAND) + (held ? 1000 : 0);
    view.figure.pose({
      kind: enemy.kind, look, held, size: scale,
      zapped: director.isZapped(enemy.id),
      low: enemy.hp < enemy.maxHp * DEFENDERS.nk.execute,
      stuck: director.isStuck(enemy.id),
      mending: stats.regen !== undefined && enemy.tag <= 0 && !held,
      tagged: enemy.tag > 0,
      simmering: director.simmering,
      swallowed: view.swallowed,
      towardsMouth,
      clock: director.clock + enemy.id,
    });

    view.shadow.visible = !held;
    view.shadow.position.y = radius * 0.95;
    view.shadow.scale.set(scale);
    view.bar.show(held && motion === 'full' ? 1 : enemy.hp / enemy.maxHp);
    view.bar.position.y = radius * 1.25 + 3;
  }

  destroy(): void {
    this.#pool.destroyAll();
    this.container.destroy({ children: true });
  }
}
