import { PATHOGENS } from '../content/pathogens';
import { FEVER_SLOW, SPLIT_SPEED_FACTOR } from '../content/rules';
import { positionAt } from '../path';
import { distance } from '../state';
import type { ClotTower, SimState } from '../types';
import { applyPoison, applyToxinStun } from './hazards';
import { sumOf } from './effects';
import { loseTissue } from './heat';
import { boardStats } from './stats';

interface ClotZone {
  readonly tower: ClotTower;
  readonly range: number;
  readonly slow: number;
  readonly wear: number;
}

/**
 * Resolved once per step rather than once per enemy: a matured clot reads different numbers
 * from an unmatured one, and the lookup below sits inside the enemy loop.
 */
function clotZones(state: SimState): readonly ClotZone[] {
  const zones: ClotZone[] = [];
  for (const tower of state.towers) {
    if (tower.kind !== 'clot') continue;
    const stats = boardStats(state, tower);
    zones.push({ tower, range: stats.range, slow: stats.slow, wear: stats.wear });
  }
  return zones;
}

export function applyMovement(
  state: SimState,
  dt: number,
  held: ReadonlySet<number>,
  dead: Set<number>,
): void {
  const globalSlow = state.fever > 0 ? FEVER_SLOW : 1;
  const clots = clotZones(state);
  const burn = boardStats(state, { kind: 'anti', matured: false }).dot;

  const thorns = sumOf(state.heat, (effects) => effects.thorns);

  for (const enemy of state.enemies) {
    const stats = PATHOGENS[enemy.kind];
    [enemy.x, enemy.y] = positionAt(state.path, enemy.distance);

    if (enemy.tag > 0) {
      enemy.tag -= dt;
      if (stats.noTag !== true) enemy.hp -= burn * dt;
    }
    if (stats.regen !== undefined && enemy.tag <= 0) {
      enemy.hp = Math.min(enemy.maxHp, enemy.hp + stats.regen * dt);
    }

    let speedFactor = held.has(enemy.id) ? 0 : globalSlow;
    let clotted = false;
    for (const zone of clots) {
      if (distance(zone.tower.x, zone.tower.y, enemy.x, enemy.y) < zone.range) {
        speedFactor = Math.min(speedFactor, zone.slow);
        clotted = true;
        // Deliberate (D10): wear is per body, so a crowded clot buckles fast.
        zone.tower.hp -= zone.wear * dt;
      }
    }

    // Once however many clots it is in, and through armour, as a tag's burn is.
    if (clotted) enemy.hp -= thorns * dt;

    const generationFactor = enemy.generation === 1 ? SPLIT_SPEED_FACTOR : 1;
    enemy.distance += stats.speed * generationFactor * speedFactor * dt;
    [enemy.x, enemy.y] = positionAt(state.path, enemy.distance);

    if (enemy.distance >= state.path.total) {
      // Deliberate (D11): a leak is marked dead here, before the death pass, so it pays no
      // bounty and adds no kill. It still stuns and still poisons on the step it gets through.
      //
      // What it costs is the pathogen's, not a constant: pollen reaching the core does nothing,
      // and a rule about over-defending needs something the player is allowed to let past.
      dead.add(enemy.id);
      loseTissue(state, stats.leak ?? 1, 'through');
      state.waveLeaks += 1;
    }

    applyToxinStun(state, enemy);
    applyPoison(state, enemy, dt);
  }
}
