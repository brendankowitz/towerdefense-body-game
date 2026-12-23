import { beforeAll, describe, expect, it } from 'vitest';
import { CASES } from '../../src/game/content/cases';
import { MUTATION_ORDER } from '../../src/game/content/mutations';
import { createRng, mixSeed } from '../../src/game/rng';
import type { CaseId, MutationId } from '../../src/game/types';
import { CLEAR_RATE_CEILING, CLEAR_RATE_FLOOR } from './band';
import {
  EVERY_GROWABLE, boardAt, playBoard, unlockedKinds,
  type BoardOutcome, type HeatPolicy,
} from './playBoard';

/**
 * THE GAME AS SHIPPED: every case with the fever and the draft, on a seeded random sample.
 *
 *   npx vitest run --config tests/sweep/vitest.heat.config.ts
 *
 * `balance.sweep.ts` plays every board, without either rule, and takes a quarter of an hour. This
 * plays `SWEEP_BOARDS` boards a case (200 unless told otherwise, about a minute) so a dial can be
 * moved and read again while the reason for moving it is still in mind.
 * `SWEEP_CASES=forearm,throat` narrows it, which is also how to spread it over several processes.
 *
 * It is a sample and carries sampling error: at 200 boards and a tenth of them clearing, one
 * standard error is two points; at 1,000 it is one. Both players meet the same boards and the same
 * drafts, so the gap between them is far better measured than either rate is.
 *
 * It reports the band rather than asserting it. A gate that a reseed can turn red is a gate that
 * teaches people to reseed.
 */
const BOARDS = Number(process.env.SWEEP_BOARDS ?? '200');
/** `SWEEP_GROW=1` plays somebody who grows cells once the board is full. Without it nobody grows one. */
const GROWTH = process.env.SWEEP_GROW === undefined ? 'never' : 'surplus';
const ONLY = process.env.SWEEP_CASES?.split(',').map((id) => id.trim()).filter((id) => id !== '');

type Player = Exclude<HeatPolicy, 'none'>['player'];

const PLAYERS: readonly Player[] = ['competent', 'newcomer'];

function sampleOf(caseId: CaseId, daysElapsed: number, spots: number, player: Player): readonly BoardOutcome[] {
  const kinds = unlockedKinds(daysElapsed);
  const total = kinds.length ** spots;
  const rng = createRng(mixSeed(0xfe7e, daysElapsed));

  return Array.from({ length: BOARDS }, () => {
    // A space smaller than the sample is played whole and then again: every repeat meets its own
    // draft, so it is another run of the board rather than the same one counted twice.
    const board = boardAt(kinds, spots, Math.floor(rng.next() * total));
    const seed = Math.floor(rng.next() * 0xffffffff);
    return playBoard(caseId, daysElapsed, board, GROWTH, EVERY_GROWABLE, 'earned', { player, seed });
  });
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clearShare(outcomes: readonly BoardOutcome[]): number {
  return mean(outcomes.map((outcome) => (outcome.cleared ? 1 : 0)));
}

function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}

function describePlayer(caseId: CaseId, player: Player, outcomes: readonly BoardOutcome[]): string {
  const rate = clearShare(outcomes);
  const cleared = outcomes.filter((outcome) => outcome.cleared);
  const waves = [1, 2, 3, 4, 5].map((wave) => outcomes.filter((outcome) => outcome.lastWave === wave).length);
  const flag = rate < CLEAR_RATE_FLOOR ? 'low ' : rate > CLEAR_RATE_CEILING ? 'high' : '    ';
  return [
    caseId.padEnd(11), player.padEnd(9), percent(rate).padStart(6), flag,
    `ended [${waves.join(' ')}]`.padEnd(28),
    `breaks ${mean(outcomes.map((o) => o.breaks)).toFixed(1)}`,
    `burns ${mean(outcomes.map((o) => o.burns)).toFixed(1)}`,
    // Over the winners: a board that lost on wave two has energy left because it ran out of game.
    `| winners: fever paid ${mean(cleared.map((o) => o.feverEnergy)).toFixed(0)}`,
    `grown ${mean(cleared.map((o) => o.grown)).toFixed(1)}`,
    `unspent ${mean(cleared.map((o) => o.unspent)).toFixed(0)}`,
  ].join('  ');
}

/**
 * How each pick did against the picks it was taken instead of: the clear rate of runs that took it,
 * among runs that reached the first draft, less the rate of runs that did not. Taken at random, so
 * the gap is the card and not the player who fancied it — but only the *first* pick is read, since
 * a card taken later belongs to a run that had already survived to take it.
 */
function describeDraft(outcomes: readonly BoardOutcome[]): string {
  const drafted = outcomes.filter((outcome) => outcome.mutations.length > 0);
  return MUTATION_ORDER.map((id: MutationId) => {
    const took = drafted.filter((outcome) => outcome.mutations[0] === id);
    if (took.length === 0) return `${id} —`;
    const others = drafted.filter((outcome) => outcome.mutations[0] !== id);
    const lift = (clearShare(took) - clearShare(others)) * 100;
    return `${id} ${lift >= 0 ? '+' : ''}${lift.toFixed(0)} (${String(took.length)})`;
  }).join('  ');
}

describe('the season with its fever', () => {
  const stalls: string[] = [];
  let measured = 0;

  beforeAll(() => {
    const season: BoardOutcome[] = [];
    CASES.forEach((definition, daysElapsed) => {
      if (ONLY !== undefined && !ONLY.includes(definition.id)) return;
      for (const player of PLAYERS) {
        const outcomes = sampleOf(definition.id, daysElapsed, definition.spots.length, player);
        console.log(describePlayer(definition.id, player, outcomes));
        measured += outcomes.length;
        if (outcomes.some((outcome) => outcome.stalled)) stalls.push(`${definition.id} (${player})`);
        if (player !== 'competent') continue;
        season.push(...outcomes);
        console.log(`            first pick, points over the rest: ${describeDraft(outcomes)}`);
      }
    });
    console.log(`all cases   first pick, points over the rest: ${describeDraft(season)}`);
  });

  it('plays something, and never stalls a wave', () => {
    expect(measured).toBeGreaterThan(0);
    expect(stalls).toEqual([]);
  });
});
