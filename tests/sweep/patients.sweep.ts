import { expect, it } from 'vitest';
import { CASE_BY_ID } from '../../src/game/content/cases';
import { PATIENT_ORDER } from '../../src/game/content/patients';
import { endDay, hotCases, isLastStand, isRunLost, isRunWon, nodeOf } from '../../src/game/front';
import { stepsToCore } from '../../src/game/graph';
import {
  blocksAmnesia, clearCase, createProfile, frontRules, germToughness, keepMutation, keepOffer, KEPT_SLOTS, recordCoreLoss,
  type Profile,
} from '../../src/game/progression';
import { createRng, mixSeed } from '../../src/game/rng';
import type { CaseId, DefenderKind, MutationId, PatientId, StrainId } from '../../src/game/types';
import { boardAt, EVERY_GROWABLE, NO_MEMORY, playBoardIn, unlockedKinds, type BoardContext } from './playBoard';
import { MAX_RUN_DAYS } from './playRun';

/**
 * WHOLE RUNS, WITH EVERYTHING ON: the fever, the draft, what is kept, and whose body it is. Not part
 * of `npm test`.
 *
 *   npx vitest run --config tests/sweep/vitest.heat.config.ts patients.sweep
 *
 * One question: does each patient make a run that can be won, and none that is far easier than the
 * ordinary body's? The player brings a board they have found to be a good one for the case, breaks
 * fevers, and takes and keeps cards at random, so nothing here depends on an opinion about cards.
 *
 * `RUN_PLAYER=weak`, `RUN_SEEDS` and `RUN_PATIENTS=toddler,marathoner` narrow it, and
 * `RUN_VACCINES=3` plays a later body, which starts with that many vaccines.
 */
const SEEDS = Number(process.env.RUN_SEEDS ?? '60');
/**
 * `able` brings good boards and breaks fevers. `weak` brings any board at all and never breaks one:
 * the bottom of the range, who has to be able to lose.
 */
const PLAYER = process.env.RUN_PLAYER === 'weak' ? 'weak' : 'able';
const PATIENTS = (process.env.RUN_PATIENTS?.split(',') ?? PATIENT_ORDER) as readonly PatientId[];

const VACCINATED = (['staph', 'virus', 'film'] as const satisfies readonly StrainId[]).slice(0, Number(process.env.RUN_VACCINES ?? '0'));

/** Boards tried before a case, tries at each, and how many of the best a player chooses between. */
const TRIED = 40;
const TRIES = 2;
const GOOD = 5;

/** Good boards for a case with this dock, found once on an ordinary body so every patient has the same. */
const FOUND = new Map<string, readonly (readonly DefenderKind[])[]>();
function goodBoards(caseId: CaseId, day: number): readonly (readonly DefenderKind[])[] {
  const kinds = unlockedKinds(day - 1);
  const key = `${caseId} ${String(kinds.length)}`;
  const known = FOUND.get(key);
  if (known !== undefined) return known;

  const spots = CASE_BY_ID[caseId].spots.length;
  const rng = createRng(mixSeed(0x600d, kinds.length));
  const ranked = Array.from({ length: TRIED }, () => {
    const board = boardAt(kinds, spots, Math.floor(rng.next() * kinds.length ** spots));
    let score = 0;
    for (let seed = 1; seed <= TRIES; seed += 1) {
      const outcome = playBoardIn({
        caseId, day, immunity: NO_MEMORY, blocksAmnesia: false, arrivals: 'none', heat: { player: 'competent', seed },
      }, board, 'surplus', EVERY_GROWABLE);
      score += outcome.lastWave + outcome.tissue / 10 + (outcome.cleared ? 1 : 0);
    }
    return { board, score };
  }).sort((a, b) => b.score - a.score);
  const good = ranked.slice(0, GOOD).map(({ board }) => board);
  FOUND.set(key, good);
  return good;
}

interface Run {
  readonly result: 'won' | 'lost' | 'unfinished';
  readonly days: number;
  readonly fights: number;
  readonly fightsWon: number;
  readonly minutes: number;
  /** Most days in a row with nothing to fight. */
  readonly idle: number;
  /** Energy left over at the end of each case won. */
  readonly unspent: readonly number[];
}

function playBody(patient: PatientId, seed: number): Run {
  let profile: Profile = createProfile(patient, seed, VACCINATED);
  const hand = createRng(mixSeed(seed, 0x4a4d));
  const pick = <T>(from: readonly T[]): T | undefined => from[Math.floor(hand.next() * from.length)];
  let fights = 0;
  let seconds = 0;
  let idle = 0;
  let longestIdle = 0;
  const unspent: number[] = [];
  const finish = (result: Run['result']): Run =>
    ({ result, days: profile.front.day, fights, fightsWon: unspent.length, minutes: seconds / 60, idle: longestIdle, unspent });

  for (let lived = 0; lived < MAX_RUN_DAYS; lived += 1) {
    if (isRunLost(profile.front)) return finish('lost');
    if (isRunWon(profile.front)) return finish('won');

    const hot = hotCases(profile.front);
    const caseId = hot.find(isLastStand) ?? [...hot].sort((a, b) => stepsToCore(nodeOf(a)) - stepsToCore(nodeOf(b)))[0];
    idle = caseId === undefined ? idle + 1 : 0;
    longestIdle = Math.max(longestIdle, idle);
    if (caseId !== undefined) {
      const context: BoardContext = {
        caseId, day: profile.front.day, immunity: profile.immunity, blocksAmnesia: blocksAmnesia(profile),
        arrivals: 'earned',
        heat: { player: PLAYER === 'weak' ? 'newcomer' : 'competent', seed: mixSeed(seed, profile.front.day), patient, kept: profile.kept, toughness: germToughness(profile) },
      };
      fights += 1;
      const kinds = unlockedKinds(profile.front.day - 1);
      const spots = CASE_BY_ID[caseId].spots.length;
      const board = PLAYER === 'weak'
        ? boardAt(kinds, spots, Math.floor(hand.next() * kinds.length ** spots))
        : pick(goodBoards(caseId, profile.front.day)) ?? [];
      const outcome = playBoardIn(context, board, 'surplus', EVERY_GROWABLE);
      seconds += outcome.seconds;
      if (outcome.cleared) {
        unspent.push(outcome.unspent);
        const keep = pick(keepOffer(profile, caseId, outcome.mutations));
        profile = clearCase(profile, caseId, profile.kills);
        if (keep !== undefined) {
          const drop: MutationId | undefined = profile.kept.length < KEPT_SLOTS ? undefined : pick(profile.kept);
          profile = keepMutation(profile, keep, drop ?? null);
        }
      } else if (isLastStand(caseId)) {
        profile = recordCoreLoss(profile);
      }
    }
    profile = { ...profile, front: endDay(profile.front, profile.immunity, frontRules(profile)) };
  }
  return finish('unfinished');
}

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

it('gives every patient a run an able player can win and a weak one can lose', () => {
  for (const patient of PATIENTS) {
    const runs = Array.from({ length: SEEDS }, (_, seed) => playBody(patient, seed + 1));
    const share = (result: Run['result']): string =>
      `${((100 * runs.filter((run) => run.result === result).length) / runs.length).toFixed(0)}%`;
    const ended = runs.filter((run) => run.result === 'won');
    const fights = runs.reduce((sum, run) => sum + run.fights, 0);
    const won = runs.reduce((sum, run) => sum + run.fightsWon, 0);
    console.log([
      patient.padEnd(12), PLAYER, `won ${share('won')}`, `lost ${share('lost')}`, `unfinished ${share('unfinished')}`,
      `days ${String(median(runs.map((run) => run.days)))}`,
      `fights in a won run ${String(median(ended.map((run) => run.fights)))}`,
      `minutes ${median(ended.map((run) => run.minutes)).toFixed(0)}`,
      `idle days in a row ${String(Math.max(...runs.map((run) => run.idle)))}`,
      `fights won ${((100 * won) / fights).toFixed(0)}% of ${String(fights)}`,
      `unspent at a win ${String(median(runs.flatMap((run) => run.unspent)))}`,
    ].join('  '));
    const needed = PLAYER === 'weak' ? 'lost' : 'won';
    expect(runs.some((run) => run.result === needed), `${patient}, ${PLAYER}: no run ${needed}`).toBe(true);
  }
});
