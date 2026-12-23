import { noteRecognition } from '../arrivals';
import { BURST_ON_DEATH_RADIUS, TAGGED_BURST_MULTIPLIER } from '../content/rules';
import { distance, isNapping } from '../state';
import type {
  AntibodyTower, Enemy, MastTower, MemoryTower, NkTower, PhagocyteTower, SimState,
} from '../types';
import { factorOf, sumOf } from './effects';
import { boardStats } from './stats';
import {
  armourMultiplier, canTag, inRange, isAlive, isHarmless, isTagged, pickLeader, pickMostWounded, pickPrey,
} from './targeting';

/**
 * Phagocyte grabs, as their own pass. `step` calls this before movement so an enemy is frozen
 * on the very step it is engulfed — the prototype grabbed inside the defender pass, after
 * movement, so a newly held enemy slid one extra step (decision D9, spec §5.1).
 */
export function acquireHolds(state: SimState, held: Set<number>, dead: ReadonlySet<number>): void {
  for (const tower of state.towers) {
    if (tower.kind !== 'phago') continue;
    if (isNapping(tower) || tower.stun > 0 || tower.rest > 0) continue;

    const mouthful = state.enemies.find((enemy) => enemy.id === tower.holdingEnemyId);
    // A harmless mouthful is let go, alive, for a tagged germ. Pollen takes seconds to get through,
    // and what was tagged for this cell would be gone by then.
    if (tower.holdingEnemyId !== null && (mouthful === undefined || !isHarmless(mouthful))) continue;

    const prey = pickPrey(state, tower, boardStats(state, tower).range, dead, held);
    if (prey === null || (mouthful !== undefined && !isTagged(prey))) continue;
    if (mouthful !== undefined) held.delete(mouthful.id);

    tower.holdingEnemyId = prey.id;
    held.add(prey.id);
  }
}

/**
 * One body at a time, digested where it stands. Acquisition already happened in `acquireHolds`.
 *
 * Everything the cell breaks down is banked on the cell, not on the body: `resolveDeaths` reads
 * the bank against the kind's capacity to decide whether the cell has room for another body or
 * has to rest. Armour is already priced in — the bank counts health actually removed, so an
 * armoured body costs the cell far more seconds for the same room it takes up. Armour buys the
 * pathogen time; it does not also cost the cell appetite.
 */
function engulf(state: SimState, tower: PhagocyteTower, dt: number): void {
  if (tower.rest > 0) {
    tower.rest -= dt;
    return;
  }
  if (tower.holdingEnemyId === null) return;

  const prey = state.enemies.find((enemy) => enemy.id === tower.holdingEnemyId);
  if (prey === undefined) {
    tower.holdingEnemyId = null;
    return;
  }

  const bite = boardStats(state, tower).dps * dt;
  const digested = bite * armourMultiplier(state, prey);
  prey.hp -= digested;
  tower.digested += digested;

  // Not banked: what lands on the neighbours was never swallowed.
  const spilled = bite * sumOf(state.heat, (effects) => effects.spill);
  if (spilled === 0) return;
  for (const other of state.enemies) {
    if (other === prey || distance(prey.x, prey.y, other.x, other.y) > BURST_ON_DEATH_RADIUS) continue;
    other.hp -= spilled * armourMultiplier(state, other);
  }
}

/** Marks everything in reach at once. A tag strips armour, burns, and pays more on the kill. */
function tag(state: SimState, tower: AntibodyTower, dt: number, dead: ReadonlySet<number>): void {
  const stats = boardStats(state, tower);
  tower.cooldown -= dt;
  if (tower.cooldown > 0) return;

  let tagged = false;
  for (const enemy of state.enemies) {
    if (!isAlive(enemy, dead)) continue;
    if (!inRange(tower, enemy, stats.range)) continue;
    if (!canTag(state, enemy)) continue;
    // A mark that is still burning is not renewed. Refreshing it every pulse made the mark
    // permanent for anything standing in reach, which left `tag` — how long a mark lasts —
    // doing nothing at all in the ordinary case. Now it runs down, armour comes back for the
    // gap before the next pulse, and the cell is free to mark something that carries no mark.
    if (enemy.tag > 0) continue;

    enemy.tag = stats.tag;
    tagged = true;
    noteRecognition(state, enemy);
    state.beams.push({
      fromX: tower.x, fromY: tower.y, toX: enemy.x, toY: enemy.y, life: 0.2, source: 'anti',
    });
  }

  if (tagged) tower.cooldown = stats.rate;
}

/** One heavy hit on the most wounded thing in reach, and a clean finish below the threshold. */
function execute(state: SimState, tower: NkTower, dt: number, dead: ReadonlySet<number>): void {
  const stats = boardStats(state, tower);
  tower.cooldown -= dt;
  if (tower.cooldown > 0) return;

  const target = pickMostWounded(state, tower, stats.range, dead);
  if (target === null) return;

  const fraction = target.hp / target.maxHp;
  target.hp = fraction <= stats.execute ? 0 : target.hp - stats.dmg * armourMultiplier(state, target);
  tower.cooldown = stats.rate * (target.hp <= 0 ? factorOf(state.heat, (effects) => effects.spree) : 1);
  state.beams.push({
    fromX: tower.x, fromY: tower.y, toX: target.x, toY: target.y, life: 0.22, source: 'nk',
  });
}

/** One pulse over everything in reach at once, landing harder on anything already tagged. */
function burst(state: SimState, tower: MastTower, dt: number, dead: ReadonlySet<number>): void {
  const stats = boardStats(state, tower);
  tower.cooldown -= dt;
  if (tower.cooldown > 0) return;

  const shove = sumOf(state.heat, (effects) => effects.shove);
  const isHeld = (enemy: Enemy): boolean =>
    state.towers.some((other) => other.kind === 'phago' && other.holdingEnemyId === enemy.id);
  let hitSomething = false;
  for (const enemy of state.enemies) {
    if (!isAlive(enemy, dead)) continue;
    if (!inRange(tower, enemy, stats.range)) continue;

    const bonus = isTagged(enemy) ? TAGGED_BURST_MULTIPLIER : 1;
    enemy.hp -= stats.dmg * bonus * armourMultiplier(state, enemy);
    // A held body stays with what is eating it.
    if (shove > 0 && !isHeld(enemy)) enemy.distance = Math.max(0, enemy.distance - shove);
    hitSomething = true;
  }

  if (!hitSomething) return;
  tower.cooldown = stats.rate;
  tower.flash = 0.18;
}

/** Weak on its own, but every nearby kill is banked as `xp` and rides on every hit after it. */
function learn(state: SimState, tower: MemoryTower, dt: number, dead: ReadonlySet<number>): void {
  const stats = boardStats(state, tower);
  tower.cooldown -= dt;
  if (tower.cooldown > 0) return;

  const target = pickLeader(state, tower, stats.range, dead);
  if (target === null) return;

  target.hp -= (stats.dmg + tower.xp) * armourMultiplier(state, target);
  tower.cooldown = stats.rate;
  state.beams.push({
    fromX: tower.x, fromY: tower.y, toX: target.x, toY: target.y, life: 0.16, source: 'mem',
  });
}

/**
 * The defender action pass. A stunned cell does nothing this step. The switch is exhaustive so
 * a new defender kind cannot be silently forgotten.
 */
export function runDefenders(state: SimState, dt: number, dead: ReadonlySet<number>): void {
  for (const tower of state.towers) {
    if (tower.stun > 0) {
      tower.stun -= dt;
      continue;
    }
    if (isNapping(tower)) {
      // A full phagocyte goes on digesting. Nothing else about a cell moves while it sleeps.
      if (tower.kind === 'phago' && tower.rest > 0) tower.rest -= dt;
      continue;
    }

    switch (tower.kind) {
      case 'phago':
        engulf(state, tower, dt);
        break;
      case 'clot':
        // Blocks and slows. Handled in movement; deals no damage at all.
        break;
      case 'anti':
        tag(state, tower, dt, dead);
        break;
      case 'nk':
        execute(state, tower, dt, dead);
        break;
      case 'mast':
        burst(state, tower, dt, dead);
        break;
      case 'mem':
        learn(state, tower, dt, dead);
        break;
      default: {
        const unhandled: never = tower;
        throw new Error(`Unhandled defender kind: ${JSON.stringify(unhandled)}`);
      }
    }
  }
}
