import { expect, it } from 'vitest';
import { DEFENDER_ORDER } from '../../src/game/content/defenders';
import { TWISTS, TWIST_ORDER } from '../../src/game/content/twists';
import { dailyFight, dailyInput } from '../../src/game/daily';
import { createRng, mixSeed, type Rng } from '../../src/game/rng';
import type { CaseId, DefenderKind, TwistId } from '../../src/game/types';
import { EVERY_GROWABLE, playBoardIn, type BoardOutcome } from './playBoard';

/**
 * Whether every daily can be won: each rule on each case the daily is picked from, on random boards.
 *
 *   npx vitest run --config tests/sweep/vitest.heat.config.ts tests/sweep/daily.sweep.ts
 *
 * `SWEEP_BOARDS` boards a pair (60 unless told otherwise), `SWEEP_TWISTS=threeCells` for one rule,
 * `SWEEP_CASES=hand,blister` for some of the cases. A pair that random boards hardly ever win goes on that
 * rule's `avoid` in `content/twists.ts`. With `SWEEP_BREAK_AT` the player breaks fevers later or sooner, which is how the score is tuned.
 */
const BOARDS = Number(process.env.SWEEP_BOARDS ?? '60');
const BREAK_AT = process.env.SWEEP_BREAK_AT === undefined ? undefined : Number(process.env.SWEEP_BREAK_AT);
const ONLY = (process.env.SWEEP_TWISTS?.split(',') ?? TWIST_ORDER) as readonly TwistId[];

/** A year has every case in it, and gives each pair gifts that a real day could have. */
const YEAR = Array.from({ length: 1000 }, (_, day) =>
  dailyFight(new Date(Date.UTC(2026, 11, 23 + day)).toISOString().slice(0, 10)));
const POOL = [...new Set(YEAR.map(({ caseId }) => caseId))];
const CASES = process.env.SWEEP_CASES?.split(',');

/** Five cells the rule lets stand together. The most of them the rule allows are bought, cheapest first. */
function boardFor(twist: TwistId, rng: Rng): readonly DefenderKind[] {
  const { without, oneOfEach } = TWISTS[twist];
  const left = DEFENDER_ORDER.filter((kind) => kind !== without);
  return Array.from({ length: 5 }, () => {
    const at = Math.floor(rng.next() * left.length);
    const kind = left[at] ?? 'anti';
    if (oneOfEach === true) left.splice(at, 1);
    return kind;
  });
}

function sample(twist: TwistId, caseId: CaseId): readonly BoardOutcome[] {
  const rng = createRng(mixSeed(0xda11, DEFENDER_ORDER.length + POOL.indexOf(caseId)));
  const gifts = YEAR.filter((fight) => fight.twist === twist).map(({ gift }) => gift);
  return Array.from({ length: BOARDS }, (_, n) => {
    const { immunity, day } = dailyInput({ ...dailyFight('2026-12-23'), caseId, twist });
    const gift = gifts[n % gifts.length];
    return playBoardIn({
      caseId, immunity, day, twist, blocksAmnesia: false, arrivals: 'earned',
      heat: {
        player: 'competent', seed: Math.floor(rng.next() * 0xffffffff), kept: gift === undefined ? [] : [gift],
        ...(BREAK_AT === undefined ? {} : { breakAt: BREAK_AT }),
      },
    }, boardFor(twist, rng), 'surplus', EVERY_GROWABLE);
  });
}

it('can be won, whichever rule falls on whichever case', () => {
  const lost: string[] = [];
  for (const twist of ONLY) {
    for (const caseId of POOL.filter((id) => CASES?.includes(id) ?? true)) {
      const outcomes = sample(twist, caseId);
      const won = outcomes.filter(({ cleared }) => cleared);
      const scores = won.map(({ score }) => score.total).sort((a, b) => a - b);
      const avoided = TWISTS[twist].avoid?.includes(caseId) === true;
      console.log([
        twist.padEnd(14), caseId.padEnd(11), `${((won.length / BOARDS) * 100).toFixed(0)}%`.padStart(4), avoided ? 'avoided' : '       ',
        `score ${String(scores[0] ?? '-')} to ${String(scores.at(-1) ?? '-')}, middle ${String(scores[Math.floor(scores.length / 2)] ?? '-')}`,
        `kills ${String(won[0]?.score.kills ?? '-')} tissue ${String(won[0]?.score.tissue ?? '-')} energy ${String(won[0]?.score.energy ?? '-')}`,
      ].join('  '));
      expect(outcomes.some(({ stalled }) => stalled), `${twist} on ${caseId}`).toBe(false);
      if (!avoided && won.length === 0) lost.push(`${twist} on ${caseId}`);
    }
  }
  expect(lost).toEqual([]);
});
