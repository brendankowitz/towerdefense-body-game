import { CASE_BY_ID } from '@game/content/cases';
import { PATHOGENS } from '@game/content/pathogens';
import {
  BODY_TEMPERATURE, FEVER_BURN_AT, FEVER_SCALDS_FROM,
} from '@game/content/rules';
import { sumOf } from '@game/systems/effects';
import { feverPayout } from '@game/systems/heat';
import { boardStats } from '@game/systems/stats';
import { canTag } from '@game/systems/targeting';
import type {
  Arrival, Beam, DefenderKind, Enemy, MemoryTower, PathogenKind, SimState, Tower,
} from '@game/types';
import { clamp01 } from '../effects';
import { enemyRadius } from '../geometry';
import type { Motion } from '../motion';

/**
 * What everybody on the board is in the middle of doing.
 *
 * The simulation decides and moves on: a beam lasts a fifth of a second, a kill takes no time at
 * all, and a grown memory is a number that is bigger than it was. None of that is long enough to
 * be acted. So this watches the state from one frame to the next, notices what just happened, and
 * keeps each thing alive for as long as it takes to play — the only clock the renderer owns.
 *
 * It reads and never writes, and it draws nothing: everything the layers show is asked of it.
 */

export type Attack = 'anti' | 'nk' | 'mem' | 'mast';

/** Seconds each move takes to play out. */
export const MOVE_SECONDS = { anti: 0.34, nk: 0.42, mem: 0.55, mast: 0.5, gulp: 0.45 } as const;

export const SNAP_SECONDS = 0.7;
export const RELIEF_SECONDS = 1.1;
/** How long every cell stays lit after a break readied all of them at once. */
export const SECOND_WIND_SECONDS = 0.9;

/** Kills closer together in time than this are one run of them. */
export const COMBO_SECONDS = 1.6;

/** How quickly a cell turns to face something, as a share of the turn left per second. */
const TURN_RATE = 14;

/** A beam's target has moved a few steps since it was hit, but not this far. */
const TARGET_SLACK = 13;

const MAX_STRANDS = 6;

/** Fractions of a memory cell's cap at which it is visibly a different scholar. */
const SCHOLAR_AT = 0.33;
const PROFESSOR_AT = 0.85;

export type MemoryStage = 0 | 1 | 2;

export function memoryStage(learned: number): MemoryStage {
  if (learned >= PROFESSOR_AT) return 2;
  return learned >= SCHOLAR_AT ? 1 : 0;
}

/** Performers are cells, by build spot, and arrivals, by mount. Mounts are kept clear of spots. */
export function arrivalKey(mountIndex: number): number {
  return 100 + mountIndex;
}

export interface Shot {
  readonly attack: Attack;
  readonly performer: number;
  readonly fromX: number;
  readonly fromY: number;
  /** Follows the target while it lives, and stays where it fell once it does not. */
  toX: number;
  toY: number;
  readonly targetId: number | null;
  readonly look: number;
  /** How far a memory cell has got, 0 to 1. Zero for everything else. */
  readonly learned: number;
  /** How far a burst goes. Zero for everything aimed. */
  readonly reach: number;
  /** Relative size of whoever fired. An arrival is smaller than a cell. */
  readonly size: number;
  readonly seed: number;
  age: number;
}

export interface Move {
  readonly name: Attack | 'gulp';
  readonly look: number;
  age: number;
}

export interface Snapshot {
  readonly performer: number;
  readonly kind: PathogenKind;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  age: number;
}

export interface Kill {
  readonly id: number;
  readonly kind: PathogenKind;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly tagged: boolean;
  /** The build spot of the phagocyte that swallowed it, or null when it burst where it stood. */
  readonly eatenBy: number | null;
  /** How many kills this run is up to, this one included. */
  readonly combo: number;
}

/** Things worth saying in words, on the frame they become true. */
export type News =
  | { readonly kind: 'rank'; readonly performer: number; readonly x: number; readonly y: number; readonly stage: 1 | 2 }
  | { readonly kind: 'relief'; readonly payout: number }
  | { readonly kind: 'burned' }
  | { readonly kind: 'inflamed' }
  /** The first germ of a case to get out that costs nothing by it. */
  | { readonly kind: 'harmless'; readonly x: number; readonly y: number };

/** What a germ looked like on the last frame that had it, which is all that is left once it dies. */
interface Trace {
  readonly kind: PathogenKind;
  x: number;
  y: number;
  distance: number;
  readonly radius: number;
  tagged: boolean;
  hp: number;
}

interface CellMemory {
  readonly kind: DefenderKind;
  flash: number;
  xp: number;
}

function progress(age: number, seconds: number): number {
  return clamp01(age / seconds);
}

function near(ax: number, ay: number, bx: number, by: number, reach: number): boolean {
  return (ax - bx) ** 2 + (ay - by) ** 2 < reach ** 2;
}

/** Drops what has finished and ages the rest, in place. */
function age<T extends { age: number }>(items: T[], seconds: number, life: (item: T) => number): void {
  let kept = 0;
  for (const item of items) {
    item.age += seconds;
    if (item.age >= life(item)) continue;
    items[kept] = item;
    kept += 1;
  }
  items.length = kept;
}

export class Director {
  readonly shots: Shot[] = [];
  readonly snapshots: Snapshot[] = [];
  /** Only what died since the last frame. */
  readonly kills: Kill[] = [];
  readonly news: News[] = [];
  /** Clots and the germs caught on them, rebuilt every frame. */
  readonly strands: { readonly tower: Tower; readonly enemy: Enemy }[] = [];

  readonly #moves = new Map<number, Move>();
  readonly #looks = new Map<number, number>();
  readonly #quarry = new Map<number, Enemy>();
  readonly #zapped = new Set<number>();
  readonly #stuck = new Set<number>();
  readonly #eaters = new Map<number, number>();
  readonly #traces = new Map<number, Trace>();
  readonly #cells = new Map<number, CellMemory>();
  #beams = new WeakSet<Beam>();
  #arrivals: readonly Arrival[] = [];
  #state: SimState | null = null;
  #waveKills = 0;
  #waveLeaks = 0;
  #spared = false;
  #combo = 0;
  #comboAge = Number.POSITIVE_INFINITY;
  #temperature = BODY_TEMPERATURE;
  #tissue = 0;
  #overreactions = 0;
  #inflammation = 0;
  #breaks = 0;
  #reservesSpent = 0;
  #secondWinds = 0;
  #relief = Number.POSITIVE_INFINITY;
  #secondWind = Number.POSITIVE_INFINITY;
  #simmering = false;
  #jolt = 0;
  #clock = 0;

  /** Presentational seconds since the board appeared. What everything idles by. */
  get clock(): number {
    return this.#clock;
  }

  /** 1 as a fever breaks, falling to 0 as the board gets its breath back. */
  get relief(): number {
    return 1 - progress(this.#relief, RELIEF_SECONDS);
  }

  /** How brightly the cells are lit by having just been readied by a broken fever, 1 down to 0. */
  get secondWind(): number {
    return 1 - progress(this.#secondWind, SECOND_WIND_SECONDS);
  }

  /** Whether the fever itself is hurting every germ on the board at this moment. */
  get simmering(): boolean {
    return this.#simmering;
  }

  /** 1 as something hits home hard enough to feel, falling to 0. */
  get jolt(): number {
    return this.#jolt;
  }

  move(performer: number): Move | null {
    return this.#moves.get(performer) ?? null;
  }

  /** How far through its move a performer is, 0 to 1. 1 when it is not making one. */
  moveProgress(performer: number): number {
    const move = this.#moves.get(performer);
    return move === undefined ? 1 : progress(move.age, MOVE_SECONDS[move.name]);
  }

  /** The way a performer is facing, in radians. */
  look(performer: number): number {
    return this.#looks.get(performer) ?? 0;
  }

  /** What a cell is about to act on, or null when there is nothing in reach that it could. */
  quarry(performer: number): Enemy | null {
    return this.#quarry.get(performer) ?? null;
  }

  isZapped(enemyId: number): boolean {
    return this.#zapped.has(enemyId);
  }

  isStuck(enemyId: number): boolean {
    return this.#stuck.has(enemyId);
  }

  /** The build spot of the phagocyte holding this germ. */
  eaterOf(enemyId: number): number | null {
    return this.#eaters.get(enemyId) ?? null;
  }

  /** How brightly a memory cell's flash is still lit, 0 to 1. */
  flash(performer: number): number {
    let brightest = 0;
    for (const snap of this.snapshots) {
      if (snap.performer === performer) brightest = Math.max(brightest, 1 - snap.age / (SNAP_SECONDS / 4));
    }
    return brightest;
  }

  /**
   * `seconds` is how long the last frame was on the clock the board is running on. Under reduced
   * motion moves still run their course, because they are what a cell is doing, but the clock that
   * everything idles, bobs and shimmers by stands still.
   */
  observe(state: SimState, seconds: number, motion: Motion): void {
    // Another case under the same renderer. Its ids and its tallies say nothing about this one's.
    const opening = state !== this.#state;
    if (opening) this.#forget(state);

    if (motion === 'full') this.#clock += seconds;
    this.#relief += seconds;
    this.#secondWind += seconds;
    this.#jolt = Math.max(0, this.#jolt - seconds * 3);
    this.kills.length = 0;
    this.news.length = 0;
    age(this.shots, seconds, (shot) => MOVE_SECONDS[shot.attack]);
    age(this.snapshots, seconds, () => SNAP_SECONDS);
    for (const [performer, move] of this.#moves) {
      move.age += seconds;
      if (move.age >= MOVE_SECONDS[move.name]) this.#moves.delete(performer);
    }

    this.#watchArrivals(state);
    this.#watchBeams(state);
    this.#watchDeaths(state, seconds);
    this.#watchLeaks(state);
    this.#watchCells(state, opening);
    this.#watchBody(state, opening);
    this.#trace(state);
    this.#follow(state);
    this.#aim(state, seconds);
  }

  #forget(state: SimState): void {
    this.#state = state;
    this.shots.length = 0;
    this.snapshots.length = 0;
    this.#moves.clear();
    this.#looks.clear();
    this.#traces.clear();
    this.#cells.clear();
    this.#eaters.clear();
    this.#beams = new WeakSet();
    this.#arrivals = state.arrivals;
    this.#waveKills = state.waveKills;
    this.#waveLeaks = state.waveLeaks;
    this.#spared = false;
    this.#combo = 0;
    this.#comboAge = Number.POSITIVE_INFINITY;
    this.#relief = Number.POSITIVE_INFINITY;
    this.#secondWind = Number.POSITIVE_INFINITY;
    this.#jolt = 0;
  }

  /** The attack that is being made is the newest one: a cell never finishes an old move late. */
  #perform(performer: number, name: Move['name'], look: number): void {
    this.#moves.set(performer, { name, look, age: 0 });
  }

  #fire(shot: Omit<Shot, 'age' | 'look' | 'seed'>): void {
    const look = Math.atan2(shot.toY - shot.fromY, shot.toX - shot.fromX);
    this.shots.push({ ...shot, look, seed: Math.round(shot.toX * 3 + shot.toY), age: 0 });
    this.#perform(shot.performer, shot.attack, look);
  }

  #watchBeams(state: SimState): void {
    for (const beam of state.beams) {
      if (this.#beams.has(beam)) continue;
      this.#beams.add(beam);
      const tower = state.towers.find((cell) => cell.x === beam.fromX && cell.y === beam.fromY);
      if (tower === undefined) continue;

      let target: Enemy | null = null;
      let closest = TARGET_SLACK ** 2;
      for (const enemy of state.enemies) {
        const d = (enemy.x - beam.toX) ** 2 + (enemy.y - beam.toY) ** 2;
        if (d < closest) [closest, target] = [d, enemy];
      }
      this.#fire({
        attack: beam.source, performer: tower.spotIndex,
        fromX: tower.x, fromY: tower.y, toX: beam.toX, toY: beam.toY,
        targetId: target?.id ?? null,
        learned: tower.kind === 'mem' ? learnedShare(state, tower) : 0,
        reach: 0, size: 1,
      });
    }
  }

  /**
   * An arrival spends a use without a beam to say on what, so its targets are read off the germs:
   * the marks that appeared in its reach, or the marked bodies in its reach that lost the most.
   */
  #watchArrivals(state: SimState): void {
    const mounts = CASE_BY_ID[state.caseId].mounts;
    const beamed = (enemy: Enemy): boolean => state.beams.some(
      (beam) => beam.source === 'anti' && !this.#beams.has(beam)
        && near(beam.toX, beam.toY, enemy.x, enemy.y, TARGET_SLACK),
    );

    for (const before of this.#arrivals) {
      const mount = mounts[before.mountIndex];
      const now = state.arrivals.find((arrival) => arrival.mountIndex === before.mountIndex);
      const spent = before.uses - (now?.uses ?? 0);
      if (mount === undefined || spent <= 0) continue;

      const [x, y] = mount;
      const attack = before.kind === 'antibody' ? 'anti' : 'nk';
      const reach = boardStats(state, { kind: attack, matured: false }).range + TARGET_SLACK;
      const hits: { readonly id: number; readonly x: number; readonly y: number; readonly weight: number }[] = [];

      for (const enemy of state.enemies) {
        if (!near(x, y, enemy.x, enemy.y, reach)) continue;
        const was = this.#traces.get(enemy.id);
        if (attack === 'anti') {
          if (enemy.tag > 0 && was?.tagged !== true && !beamed(enemy)) hits.push({ id: enemy.id, x: enemy.x, y: enemy.y, weight: 1 });
        } else if (was?.tagged === true && was.hp > enemy.hp) {
          hits.push({ id: enemy.id, x: enemy.x, y: enemy.y, weight: was.hp - enemy.hp });
        }
      }
      if (attack === 'nk') {
        const living = new Set(state.enemies.map((enemy) => enemy.id));
        for (const [id, was] of this.#traces) {
          if (was.tagged && !living.has(id) && near(x, y, was.x, was.y, reach)) hits.push({ id, x: was.x, y: was.y, weight: was.hp });
        }
      }

      hits.sort((a, b) => b.weight - a.weight);
      for (const hit of hits.slice(0, spent)) {
        this.#fire({
          attack, performer: arrivalKey(before.mountIndex), fromX: x, fromY: y, toX: hit.x, toY: hit.y,
          targetId: hit.id, learned: 0, reach: 0, size: 0.6,
        });
      }
    }
    this.#arrivals = state.arrivals;
  }

  /**
   * `waveKills` counts precisely the germs the simulation paid a bounty for, so it bounds what may
   * be mourned: one that leaked, or a whole board swept as a wave ends, is not a death. Whatever a
   * phagocyte was holding went down it, since a held germ cannot leak; after those, the ones
   * nearest the start of the vessel, because a leak is by definition the one that reached the end.
   */
  #watchDeaths(state: SimState, seconds: number): void {
    let budget = Math.max(0, state.waveKills - this.#waveKills);
    this.#waveKills = state.waveKills;
    this.#comboAge += seconds;
    if (budget === 0) return;

    const living = new Set(state.enemies.map((enemy) => enemy.id));
    const gone = [...this.#traces]
      .filter(([id]) => !living.has(id))
      .sort(([a, one], [b, other]) =>
        Number(this.#eaters.has(b)) - Number(this.#eaters.has(a)) || one.distance - other.distance);

    for (const [id, trace] of gone) {
      if (budget === 0) return;
      budget -= 1;
      this.#combo = this.#comboAge < COMBO_SECONDS ? this.#combo + 1 : 1;
      this.#comboAge = 0;
      const eatenBy = this.#eaters.get(id) ?? null;
      if (eatenBy !== null) this.#perform(eatenBy, 'gulp', this.look(eatenBy));
      if (this.#combo % 5 === 0) this.#jolt = Math.max(this.#jolt, 0.4);
      this.kills.push({
        id, kind: trace.kind, x: trace.x, y: trace.y, radius: trace.radius, tagged: trace.tagged,
        eatenBy, combo: this.#combo,
      });
    }
  }

  /** After the deaths, so that what is gone and was not killed is what got out. */
  #watchLeaks(state: SimState): void {
    const leaked = state.waveLeaks > this.#waveLeaks;
    this.#waveLeaks = state.waveLeaks;
    // A loss clears the board, and what it clears did not get out.
    if (!leaked || this.#spared || state.result === 'lost') return;

    const accounted = new Set([...state.enemies, ...this.kills].map(({ id }) => id));
    for (const [id, trace] of this.#traces) {
      if (accounted.has(id) || PATHOGENS[trace.kind].leak !== 0) continue;
      this.#spared = true;
      this.news.push({ kind: 'harmless', x: trace.x, y: trace.y });
      return;
    }
  }

  #watchCells(state: SimState, opening: boolean): void {
    for (const tower of state.towers) {
      const before = this.#cells.get(tower.spotIndex);
      const was = before?.kind === tower.kind ? before : undefined;

      if (tower.kind === 'mast' && tower.flash > (was?.flash ?? 0) && !opening) {
        this.#fire({
          attack: 'mast', performer: tower.spotIndex, fromX: tower.x, fromY: tower.y,
          toX: tower.x, toY: tower.y, targetId: null, learned: 0,
          reach: boardStats(state, tower).range, size: 1,
        });
      }
      if (tower.kind === 'mem' && was !== undefined && tower.xp > was.xp) this.#learn(state, tower, was.xp);

      this.#cells.set(tower.spotIndex, {
        kind: tower.kind,
        flash: tower.kind === 'mast' ? tower.flash : 0,
        xp: tower.kind === 'mem' ? tower.xp : 0,
      });
    }

    for (const spotIndex of this.#cells.keys()) {
      if (state.towers.some((tower) => tower.spotIndex === spotIndex)) continue;
      this.#cells.delete(spotIndex);
      this.#moves.delete(spotIndex);
      this.#looks.delete(spotIndex);
    }
  }

  /** A memory cell banks what died near it, so what died near it is what it photographed. */
  #learn(state: SimState, tower: MemoryTower, xpBefore: number): void {
    const stats = boardStats(state, tower);
    for (const kill of this.kills) {
      if (!near(tower.x, tower.y, kill.x, kill.y, stats.range + TARGET_SLACK)) continue;
      this.snapshots.push({
        performer: tower.spotIndex, kind: kill.kind,
        fromX: kill.x, fromY: kill.y, toX: tower.x, toY: tower.y - 8, age: 0,
      });
    }
    const stage = memoryStage(tower.xp / stats.cap);
    if (stage !== 0 && stage > memoryStage(xpBefore / stats.cap)) {
      this.news.push({ kind: 'rank', performer: tower.spotIndex, x: tower.x, y: tower.y, stage });
    }
  }

  #watchBody(state: SimState, opening: boolean): void {
    const temperature = state.heat?.temperature ?? BODY_TEMPERATURE;
    const breaks = state.heat?.breaks ?? 0;
    const reservesSpent = state.heat?.reservesSpent ?? 0;
    const secondWinds = state.heat?.secondWinds ?? 0;
    this.#simmering = state.phase === 'wave' && temperature >= FEVER_SCALDS_FROM
      && sumOf(state.heat, (effects) => effects.scald) > 0;
    if (!opening) {
      const fell = this.#temperature - temperature;
      const hurt = state.tissue < this.#tissue;
      if (hurt) this.#jolt = 1;
      if (secondWinds > this.#secondWinds) this.#secondWind = 0;
      if (breaks > this.#breaks) {
        this.#relief = 0;
        this.#jolt = Math.max(this.#jolt, 0.6);
        this.news.push({ kind: 'relief', payout: feverPayout(this.#temperature) });
        // Cooling loses hundredths of a degree a frame, so a fever that drops like a stone burned.
      } else if ((hurt || reservesSpent > this.#reservesSpent) && fell > 0.5 && this.#temperature >= FEVER_BURN_AT - 0.5) {
        this.news.push({ kind: 'burned' });
      }
      // Paid for in energy it is no pip lost, but the count still starts again, as it also does at a break.
      const paid = reservesSpent > this.#reservesSpent && breaks === this.#breaks && state.inflammation < this.#inflammation;
      if (paid || state.losses.overreaction > this.#overreactions) this.news.push({ kind: 'inflamed' });
    }
    this.#temperature = temperature;
    this.#tissue = state.tissue;
    this.#overreactions = state.losses.overreaction;
    this.#inflammation = state.inflammation;
    this.#breaks = breaks;
    this.#reservesSpent = reservesSpent;
    this.#secondWinds = secondWinds;
  }

  #trace(state: SimState): void {
    const living = new Set<number>();
    for (const enemy of state.enemies) {
      living.add(enemy.id);
      const trace = this.#traces.get(enemy.id);
      if (trace === undefined) {
        this.#traces.set(enemy.id, {
          kind: enemy.kind, x: enemy.x, y: enemy.y, distance: enemy.distance, hp: enemy.hp,
          radius: enemyRadius(PATHOGENS[enemy.kind].radius, enemy.generation), tagged: enemy.tag > 0,
        });
        continue;
      }
      trace.x = enemy.x;
      trace.y = enemy.y;
      trace.distance = enemy.distance;
      trace.tagged = enemy.tag > 0;
      trace.hp = enemy.hp;
    }
    for (const id of this.#traces.keys()) if (!living.has(id)) this.#traces.delete(id);
  }

  /** Who is holding whom, who is caught, and where the shots in flight are pointing now. */
  #follow(state: SimState): void {
    this.#eaters.clear();
    this.#stuck.clear();
    this.#zapped.clear();
    this.strands.length = 0;

    for (const tower of state.towers) {
      if (tower.kind === 'phago' && tower.holdingEnemyId !== null) {
        this.#eaters.set(tower.holdingEnemyId, tower.spotIndex);
      }
      if (tower.kind !== 'clot') continue;
      const { range } = boardStats(state, tower);
      let caught = 0;
      for (const enemy of state.enemies) {
        if (!near(tower.x, tower.y, enemy.x, enemy.y, range)) continue;
        this.#stuck.add(enemy.id);
        if (caught < MAX_STRANDS) this.strands.push({ tower, enemy });
        caught += 1;
      }
    }

    for (const shot of this.shots) {
      if (shot.targetId === null) continue;
      const target = state.enemies.find((enemy) => enemy.id === shot.targetId);
      if (target === undefined) continue;
      shot.toX = target.x;
      shot.toY = target.y;
      // Being read hurts nobody: a scan is the one attack a germ does not flinch at.
      if (shot.attack !== 'mem') this.#zapped.add(target.id);
    }
  }

  /** Everybody faces what they are about to act on, and looks about when there is nothing. */
  #aim(state: SimState, seconds: number): void {
    this.#quarry.clear();
    for (const tower of state.towers) {
      const quarry = quarryOf(state, tower);
      if (quarry !== null) this.#quarry.set(tower.spotIndex, quarry);

      const move = this.#moves.get(tower.spotIndex);
      let wanted: number;
      if (move !== undefined && move.name !== 'gulp') wanted = move.look;
      else if (quarry !== null) wanted = Math.atan2(quarry.y - tower.y, quarry.x - tower.x);
      else wanted = Math.atan2(210 - tower.y, 187 - tower.x) + Math.sin(this.#clock * 0.8 + tower.spotIndex) * 0.7;
      this.#turn(tower.spotIndex, wanted, seconds);
    }
    for (const arrival of state.arrivals) {
      const key = arrivalKey(arrival.mountIndex);
      const look = this.#moves.get(key)?.look ?? Math.PI / 2 + Math.sin(this.#clock * 0.8 + key) * 0.9;
      this.#turn(key, look, seconds);
    }
  }

  #turn(performer: number, wanted: number, seconds: number): void {
    const was = this.#looks.get(performer) ?? wanted;
    const left = Math.atan2(Math.sin(wanted - was), Math.cos(wanted - was));
    this.#looks.set(performer, was + left * Math.min(1, seconds * TURN_RATE));
  }
}

export function learnedShare(state: SimState, tower: MemoryTower): number {
  const { cap } = boardStats(state, tower);
  return cap <= 0 ? 0 : clamp01(tower.xp / cap);
}

/**
 * The germ a cell has its eye on, chosen the way its own attack chooses. It is only ever used to
 * point a face: what a cell really hits is the simulation's business and arrives as a beam.
 */
function quarryOf(state: SimState, tower: Tower): Enemy | null {
  const { range } = boardStats(state, tower);
  let best: Enemy | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const enemy of state.enemies) {
    if (tower.kind === 'phago' && tower.holdingEnemyId !== null) {
      if (enemy.id === tower.holdingEnemyId) return enemy;
      continue;
    }
    if (!near(tower.x, tower.y, enemy.x, enemy.y, range)) continue;
    if (tower.kind === 'anti' && (enemy.tag > 0 || !canTag(state, enemy))) continue;
    const score = tower.kind === 'nk' ? -enemy.hp / enemy.maxHp : enemy.distance;
    if (score > bestScore) [bestScore, best] = [score, enemy];
  }
  return best;
}
