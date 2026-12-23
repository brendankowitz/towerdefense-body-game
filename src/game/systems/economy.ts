import { PATHOGENS } from '../content/pathogens';
import { FEVER_BOUNTY, TAG_REWARD_MULTIPLIER } from '../content/rules';
import { distance } from '../state';
import type { Enemy, SimState } from '../types';
import { anyOf, factorOf } from './effects';
import { boardStats } from './stats';
import { isTagged } from './targeting';

/** Energy for a kill, raised while the target was tagged. Rounded so the HUD reads a whole number. */
export function awardKill(state: SimState, enemy: Enemy): void {
  const reward = PATHOGENS[enemy.kind].reward;
  const share = state.heat === null ? 1 : FEVER_BOUNTY * factorOf(state.heat, (effects) => effects.bounty);
  state.energy += Math.round(reward * share * (isTagged(enemy) ? TAG_REWARD_MULTIPLIER : 1));
  state.waveKills += 1;
  state.totalKills += 1;
}

/** Every memory cell within reach of the kill learns from it, permanently, up to its cap. With `recall`, all of them. */
export function grantMemoryXp(state: SimState, enemy: Enemy): void {
  const recalls = anyOf(state.heat, (effects) => effects.recall);
  for (const tower of state.towers) {
    if (tower.kind !== 'mem') continue;

    const stats = boardStats(state, tower);
    if (!recalls && distance(tower.x, tower.y, enemy.x, enemy.y) > stats.range) continue;

    tower.xp = Math.min(stats.cap, tower.xp + stats.learn);
  }
}
