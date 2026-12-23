import { Container, Graphics, type Sprite } from 'pixi.js';
import { BODY_TEMPERATURE, FEVER_BURN_AT, NAP_WAIT_SECONDS, TOWER_MAX_HP } from '@game/content/rules';
import { canNap } from '@game/commands';
import { isNapping } from '@game/state';
import { boardStats, isDigesting } from '@game/systems/stats';
import type { DefenderKind, SimState, Tower } from '@game/types';
import { learnedShare, memoryStage, type Director } from '../acting/Director';
import { CELL_RADIUS } from '../acting/muzzle';
import type { Art } from '../art/ArtSheet';
import { CELL_RAMPS, hex } from '../art/palette';
import { UNIT } from '../art/stencils';
import {
  clamp01, growthRingAlpha, growthRingRadius, isGrowthAlive, phagocyteFullness,
} from '../effects';
import { CellFigure, type CellPose } from '../figures/CellFigure';
import { centred } from '../figures/Face';
import { HealthBar } from '../figures/HealthBar';
import { Lettering } from '../figures/Lettering';
import type { Motion } from '../motion';
import { ViewPool } from '../pool';
import { dashedRing, filledCircle, ring } from '../shapes';

const HEALTH_OFFSET = 25;
const XP_LABEL_OFFSET = 35;
const XP_LABEL_SIZE = 13;

/** A grown cell is bigger than the one it grew from, and wears a gold collar besides. */
const MATURED_SIZE = 1.14;

/** Reach is a question asked while building. In a wave it steps back behind the fight. */
const RANGE_ALPHA_BUILDING = 1;
const RANGE_ALPHA_FIGHTING = 0.5;
/** A napping cell reaches for nothing. */
const RANGE_ALPHA_ASLEEP = 0.15;

/** A crowd this size is as hard as a clot can be made to work. */
const FULL_STRAIN = 4;

const POP_SECONDS = 0.35;

/** Light off a cell that has just got its second wind, and how far it stands out from the body. */
const WIND_TINT = 0xfff3a0;
const WIND_GLOW_SIZE = 2.1;
const WIND_RAYS_SIZE = 2.5;

function hotness(state: SimState): number {
  if (state.heat === null) return 0;
  return clamp01((state.heat.temperature - BODY_TEMPERATURE) / (FEVER_BURN_AT - BODY_TEMPERATURE));
}

/**
 * How wound up a cell is for its next move. Nothing in reach is nothing to wind up for: a cooldown
 * goes on running either way, and a cell straining at an empty vessel would be crying wolf.
 */
function chargeOf(state: SimState, tower: Tower, hasQuarry: boolean): number {
  if (!hasQuarry || isNapping(tower) || state.phase !== 'wave') return 0;
  switch (tower.kind) {
    case 'phago':
      return 1;
    case 'clot':
      return 0;
    case 'anti':
    case 'nk':
    case 'mast':
    case 'mem':
      return clamp01(1 - tower.cooldown / boardStats(state, tower).rate);
  }
}

/** How near a cell is to its next nap: 1 when a tap would give it one, null when it is not on offer. */
function napShare(state: SimState, tower: Tower): number | null {
  if (canNap(state, tower)) return 1;
  if (tower.nap <= 0 || isNapping(tower)) return null;
  return 1 - tower.nap / NAP_WAIT_SECONDS;
}

/**
 * How full a phagocyte looks. The bank it is filling while it eats, and the sleep it has left once
 * it is full: the simulation empties the bank the instant the rest begins, but a belly going down
 * is what says how long there is to wait for this cell.
 */
function fullnessOf(state: SimState, tower: Tower): number {
  if (tower.kind !== 'phago') return 0;
  const stats = boardStats(state, tower);
  if (isDigesting(state, tower)) return clamp01((tower.rest - stats.gap) / (stats.rest - stats.gap));
  return phagocyteFullness(tower.digested, stats.capacity);
}

/** One cell on its spot. Everything in here is built when the view is, and only moved after that. */
class TowerView {
  readonly root = new Container();
  readonly range = new Graphics();
  readonly #art: Art;
  readonly #figures = new Map<DefenderKind, CellFigure>();
  readonly #collar: Sprite;
  readonly #growth: Sprite;
  readonly #windGlow: Sprite;
  readonly #windRays: Sprite;
  readonly #canNap: Sprite;
  readonly #bar: HealthBar;
  readonly #label = new Lettering();
  /** What the range was last painted for. Empty means never, so a recycled view always repaints. */
  #rangeSignature = '';

  constructor(art: Art) {
    this.#art = art;
    this.#collar = centred(art, 'collar');
    this.#growth = centred(art, 'collar');
    this.#windGlow = centred(art, 'glow');
    this.#windRays = centred(art, 'spark');
    this.#windGlow.tint = WIND_TINT;
    this.#canNap = centred(art, 'zed');
    this.#canNap.position.set(CELL_RADIUS * 1.2, -CELL_RADIUS * 1.1);
    this.#bar = new HealthBar(art);
    this.#bar.position.y = HEALTH_OFFSET;
    this.#label.position.y = XP_LABEL_OFFSET;
    const shadow = centred(art, 'shadow');
    shadow.position.y = CELL_RADIUS;
    this.root.addChild(
      shadow, this.#windGlow, this.#windRays, this.#collar, this.#growth, this.#bar, this.#label, this.#canNap,
    );
  }

  attach(): void {
    this.root.visible = true;
    this.range.visible = true;
  }

  detach(): void {
    this.root.visible = false;
    this.range.visible = false;
    this.#rangeSignature = '';
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.range.destroy();
  }

  /** The body on show. A view that is handed another kind keeps the old body for next time. */
  #figure(kind: DefenderKind): CellFigure {
    let figure = this.#figures.get(kind);
    if (figure === undefined) {
      figure = new CellFigure(this.#art, kind);
      this.#figures.set(kind, figure);
      // Over the collar and its flourishes, under the bar and the label.
      this.root.addChildAt(figure, this.root.getChildIndex(this.#bar));
    }
    for (const [other, body] of this.#figures) body.visible = other === kind;
    return figure;
  }

  pose(tower: Tower, pose: CellPose, breath: number, growthAge: number): void {
    const size = (CELL_RADIUS / UNIT) * (tower.matured ? MATURED_SIZE : 1);
    const figure = this.#figure(tower.kind);
    figure.scale.set(size * breath, size * (2 - breath));
    figure.pose(pose);

    this.#collar.visible = tower.matured;
    this.#collar.scale.set(size);
    this.#growth.visible = isGrowthAlive(growthAge);
    if (this.#growth.visible) {
      this.#growth.scale.set((growthRingRadius(growthAge, UNIT * 1.3) / (UNIT * 1.3)) * size);
      this.#growth.alpha = growthRingAlpha(growthAge);
    }
    this.#bar.show(tower.hp / TOWER_MAX_HP);
  }

  /**
   * A still z beside a cell a tap would send for a nap. While it waits for the next one the z grows
   * back, faint until it is ready, which is what says why a tap does nothing yet.
   */
  showNap(share: number | null): void {
    this.#canNap.visible = share !== null;
    if (share === null) return;
    this.#canNap.scale.set((CELL_RADIUS / UNIT) * (0.5 + share * 0.8));
    this.#canNap.alpha = share === 1 ? 1 : 0.35;
  }

  /** `lit` runs from 1 down to 0. It only fades, so reduced motion has nothing to take out of it. */
  showSecondWind(lit: number): void {
    const size = CELL_RADIUS / UNIT;
    for (const sprite of [this.#windGlow, this.#windRays]) {
      sprite.visible = lit > 0;
      // Held bright and let go at the end: this is over in under a second and has to be caught.
      sprite.alpha = Math.min(1, lit * 2);
    }
    this.#windGlow.scale.set(WIND_GLOW_SIZE * size);
    this.#windRays.scale.set(WIND_RAYS_SIZE * size);
  }

  /**
   * The disc a cell answers for. A range is a tunable, so it is compared as the float it is: one
   * moved in the tuning panel has to move the ring under it on the same frame.
   */
  showRange(kind: DefenderKind, range: number, alpha: number): void {
    this.range.alpha = alpha;
    const signature = `${kind}:${String(range)}`;
    if (signature === this.#rangeSignature) return;
    this.#rangeSignature = signature;
    const color = hex(CELL_RAMPS[kind].lit);
    this.range.clear();
    filledCircle(this.range, 0, 0, range, color, 0.09);
    // A clot is the one cell that acts on everything inside its ring for as long as it is there,
    // so its edge is drawn as a boundary and the others as a limit.
    if (kind === 'clot') dashedRing(this.range, 0, 0, range - 1.25, color, 2.5, 7, 6, 0.75);
    else ring(this.range, 0, 0, range - 0.75, color, 1.5, 0.4);
  }

  /** A memory cell prints what it has learned. Nothing else standing on the board has a number. */
  showLearned(bonus: number | null): void {
    this.#label.visible = bonus !== null && bonus > 0;
    if (bonus !== null) this.#label.say(`+${String(bonus)}`, XP_LABEL_SIZE, hex(CELL_RAMPS.mem.lit));
  }
}

/** What the layer remembers about a spot from the frame before. */
interface SpotMemory {
  readonly kind: DefenderKind;
  matured: boolean;
  /** Seconds since the cell was put down, and since it was grown. Infinite once it no longer shows. */
  placedAge: number;
  grownAge: number;
}

/**
 * The cells. Keyed by build spot index, of which there are five, so the pool settles at five views
 * and never grows again.
 */
export class TowerLayer {
  readonly container = new Container();
  readonly #ranges = new Container();
  readonly #cells = new Container();
  readonly #pool: ViewPool<TowerView>;
  readonly #spots = new Map<number, SpotMemory>();
  #state: SimState | null = null;

  /** How far through its breathing the board is, added up because a hot body breathes faster. */
  #breathing = 0;
  #clock = 0;

  constructor(art: Art) {
    this.container.addChild(this.#ranges, this.#cells);
    this.#pool = new ViewPool<TowerView>({
      create: () => {
        const view = new TowerView(art);
        this.#ranges.addChild(view.range);
        this.#cells.addChild(view.root);
        view.detach();
        return view;
      },
      attach: (view) => { view.attach(); },
      detach: (view) => { view.detach(); },
      destroy: (view) => { view.destroy(); },
    });
  }

  /** `elapsedSeconds` is presentational time, in the scale the simulation just advanced by. */
  draw(state: SimState, director: Director, elapsedSeconds: number, motion: Motion): void {
    this.#remember(state, elapsedSeconds);
    const heat = hotness(state);
    this.#breathing += (director.clock - this.#clock) * (3 + heat * 6);
    this.#clock = director.clock;
    const fighting = state.phase === 'wave';

    this.#pool.beginFrame();
    for (const tower of state.towers) {
      const view = this.#pool.acquire(tower.spotIndex);
      const memory = this.#spots.get(tower.spotIndex);
      const still = motion === 'reduced';
      const popping = still ? 0 : 1 - clamp01((memory?.placedAge ?? Number.POSITIVE_INFINITY) / POP_SECONDS);
      const breath = 1
        + Math.sin(this.#breathing + tower.spotIndex) * 0.03
        + popping * 0.35 * Math.sin(popping * 12);

      view.pose(
        tower, this.#poseOf(state, director, tower, heat), breath,
        still ? Number.POSITIVE_INFINITY : memory?.grownAge ?? Number.POSITIVE_INFINITY,
      );
      view.showNap(napShare(state, tower));
      view.showSecondWind(director.secondWind);
      view.showRange(
        tower.kind, boardStats(state, tower).range,
        !fighting ? RANGE_ALPHA_BUILDING : isNapping(tower) ? RANGE_ALPHA_ASLEEP : RANGE_ALPHA_FIGHTING,
      );
      view.showLearned(tower.kind === 'mem' ? Math.round(tower.xp) : null);
      view.root.position.set(tower.x, tower.y);
      view.range.position.set(tower.x, tower.y);
    }
    this.#pool.endFrame();
  }

  #poseOf(state: SimState, director: Director, tower: Tower, heat: number): CellPose {
    const spot = tower.spotIndex;
    const strands = director.strands.filter((strand) => strand.tower === tower).length;
    const flash = director.flash(spot);
    return {
      kind: tower.kind,
      look: director.look(spot),
      charge: chargeOf(state, tower, director.quarry(spot) !== null),
      act: director.moveProgress(spot),
      stunned: tower.stun > 0,
      holding: tower.kind === 'phago' && tower.holdingEnemyId !== null,
      resting: isNapping(tower) || isDigesting(state, tower),
      full: fullnessOf(state, tower),
      stage: tower.kind === 'mem' ? memoryStage(learnedShare(state, tower)) : 0,
      snapping: flash > 0,
      flash,
      strain: clamp01(strands / FULL_STRAIN),
      hurt: 1 - tower.hp / TOWER_MAX_HP,
      heat,
      relief: director.relief,
      clock: director.clock,
      seed: spot,
    };
  }

  /**
   * Notices a cell that has just been put down or just been grown, and ages the flourish of one
   * that already was. Both are build-phase commands with a permanent result, so the simulation
   * carries no "this frame" flag for either and should not.
   *
   * What is standing on the first frame of a board is recorded rather than animated. Otherwise
   * leaving the fight and coming back would replay a growth the player paid for a wave ago.
   */
  #remember(state: SimState, elapsedSeconds: number): void {
    const opening = state !== this.#state;
    this.#state = state;
    if (opening) this.#spots.clear();

    const standing = new Set<number>();
    for (const tower of state.towers) {
      standing.add(tower.spotIndex);
      const memory = this.#spots.get(tower.spotIndex);
      if (memory === undefined || memory.kind !== tower.kind) {
        this.#spots.set(tower.spotIndex, {
          kind: tower.kind, matured: tower.matured,
          placedAge: opening ? Number.POSITIVE_INFINITY : 0, grownAge: Number.POSITIVE_INFINITY,
        });
        continue;
      }
      memory.placedAge += elapsedSeconds;
      memory.grownAge = tower.matured && !memory.matured ? 0 : memory.grownAge + elapsedSeconds;
      memory.matured = tower.matured;
    }
    for (const spot of this.#spots.keys()) if (!standing.has(spot)) this.#spots.delete(spot);
  }

  destroy(): void {
    this.#pool.destroyAll();
    this.container.destroy({ children: true });
  }
}
