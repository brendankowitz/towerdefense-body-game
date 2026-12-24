import { CASES, caseHasRule } from './content/cases';
import { DEFENDER_ORDER, DEFENDERS } from './content/defenders';
import { maturedFormOf } from './content/maturation';
import { MUTATION_ORDER, MUTATIONS } from './content/mutations';
import { PATIENTS } from './content/patients';
import { TWISTS, TWIST_ORDER, worksUnder } from './content/twists';
import { isLastStand } from './front';
import { createRng, mixSeed } from './rng';
import type { SimInput } from './state';
import type { CaseId, MutationId, TwistId } from './types';

/**
 * The daily fight: one case, one rule and one mutation, the same for everybody on the same date.
 * Nothing here reads or writes a run, and there is no server: the date is the whole of the seed.
 */

/** A calendar date as the player's own clock has it, `YYYY-MM-DD`. */
export type DayKey = string;

export interface DailyFight {
  readonly key: DayKey;
  /** 1 on the first day there was one. */
  readonly number: number;
  readonly caseId: CaseId;
  readonly twist: TwistId;
  /** In effect from the first wave. */
  readonly gift: MutationId;
  readonly seed: number;
}

const FIRST_DAY: DayKey = '2026-12-23';
const DAY_MS = 86_400_000;
const SEED = 0xda117;
const TWIST_SEED = 0x7a157;

/**
 * What the days are picked from. Adding to these, or to `TWIST_ORDER`, changes the fight of every date, so
 * two players on different versions of the game can have different fights on the same day.
 *
 * Every case but two: the heart, which is the end of a run and means nothing outside one, and the strain
 * nobody has seen before, which the season keeps back as a surprise.
 */
const POOL: readonly CaseId[] = CASES
  .filter((definition) => !isLastStand(definition.id) && !caseHasRule(definition, 'novel'))
  .map(({ id }) => id);
const GIFTS: readonly MutationId[] = MUTATION_ORDER.filter((id) => MUTATIONS[id].keepable);

/** Late enough for every cell to be on offer and to grow, so that a new body and an old one bring the same dock. */
const DAY = Math.max(...DEFENDER_ORDER.flatMap((kind) => [DEFENDERS[kind].unlock, maturedFormOf(kind)?.unlock ?? 0])) + 1;

/** Whole days since the epoch. A date has no hour here, so no time zone can move it. */
function dayIndex(key: DayKey): number {
  return Math.round(Date.parse(`${key}T00:00:00Z`) / DAY_MS);
}

/** The date after this one. */
export function dayAfter(key: DayKey): DayKey {
  return new Date((dayIndex(key) + 1) * DAY_MS).toISOString().slice(0, 10);
}

export function dayKey(date: Date): DayKey {
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** All of them in the order one round of them is played. */
function roundOf<T>(from: readonly T[], salt: number, round: number): readonly T[] {
  const rng = createRng(mixSeed(salt, round));
  const order = [...from];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    const [a, b] = [order[i], order[j]];
    if (a !== undefined && b !== undefined) [order[i], order[j]] = [b, a];
  }
  return order;
}

/** The one for a day: every one comes round once before any comes round again, and never twice running. */
function inTurn<T>(from: readonly T[], salt: number, offset: number): T {
  const round = Math.floor(offset / from.length);
  const place = offset - round * from.length;
  const order = roundOf(from, salt, round);
  const [first, second] = order;
  const repeats = first !== undefined && first === roundOf(from, salt, round - 1).at(-1);
  const chosen = repeats && place < 2 ? (place === 0 ? second : first) : order[place];
  if (chosen === undefined) throw new Error('There is nothing to take a turn');
  return chosen;
}

const caseOf = (offset: number): CaseId => inTurn(POOL, SEED, offset);

const suits = (twist: TwistId, caseId: CaseId): boolean => TWISTS[twist].avoid?.includes(caseId) !== true;

const twistTurn = (offset: number): TwistId => inTurn(TWIST_ORDER, TWIST_SEED, offset);

/**
 * The rule of a day. Where the one whose turn it is does not suit the case, another that does, and never
 * the one of the day before or after: two days running would then feel the same.
 */
function twistFor(offset: number): TwistId {
  const caseId = caseOf(offset);
  if (suits(twistTurn(offset), caseId)) return twistTurn(offset);
  // The day before may have been given another as well. The day after looks back at this one in its turn.
  const near = [twistFor(offset - 1), twistTurn(offset + 1)];
  const others = TWIST_ORDER.filter((id) => suits(id, caseId) && !near.includes(id));
  return pick(others, createRng(mixSeed(TWIST_SEED + 1, offset)).next());
}

function pick<T>(from: readonly T[], roll: number): T {
  const chosen = from[Math.floor(roll * from.length)];
  if (chosen === undefined) throw new Error('Nothing to pick from');
  return chosen;
}

export function dailyFight(key: DayKey): DailyFight {
  const offset = dayIndex(key) - dayIndex(FIRST_DAY);
  const seed = mixSeed(mixSeed(SEED, offset), 1);
  const rng = createRng(seed);
  const twist = twistFor(offset);
  return {
    key,
    number: offset + 1,
    caseId: caseOf(offset),
    twist,
    gift: pick(GIFTS.filter((id) => worksUnder(TWISTS[twist], id)), rng.next()),
    seed,
  };
}

/** What the simulation is given: nothing of the player's own run, so that everybody has the same fight. */
export function dailyInput(fight: DailyFight): SimInput {
  return {
    caseId: fight.caseId,
    immunity: PATIENTS.ordinary.immunity,
    day: DAY,
    totalKills: 0,
    twist: fight.twist,
    heat: { seed: fight.seed, kept: [fight.gift] },
  };
}

/** How a wave of a winning try went: held with nothing lost, or with some tissue gone. */
export type WaveMark = 'whole' | 'hurt';

/** What a player has done about the daily fight, on the last day they fought one. */
export interface DailyRecord {
  /** The day the rest of this is about, or null before the first. */
  readonly key: DayKey | null;
  readonly tries: number;
  /** One for each wave of the best try that won. Empty until then. */
  readonly waves: readonly WaveMark[];
  /** The best score of a win that day, whose waves those are. Zero until then. */
  readonly best: number;
  /** Days won in a row, up to and including `lastWon`. */
  readonly streak: number;
  readonly lastWon: DayKey | null;
}

export const NO_DAILY: DailyRecord = { key: null, tries: 0, waves: [], best: 0, streak: 0, lastWon: null };

/** The record as it stands on a day: a new day starts with no tries, and keeps the streak to build on. */
export function recordOn(record: DailyRecord, key: DayKey): DailyRecord {
  return record.key === key ? record : { ...record, key, tries: 0, waves: [], best: 0 };
}

export function isWonOn(record: DailyRecord, key: DayKey): boolean {
  return record.lastWon === key;
}

/**
 * The day a player is on. A day already won can still be ahead of the calendar: flying west over midnight
 * goes back to the day before, and that must not undo it. Any further ahead is a clock that was wrong.
 */
export function dayOn(record: DailyRecord, key: DayKey): DayKey {
  return record.lastWon !== null && dayIndex(record.lastWon) - dayIndex(key) === 1 ? record.lastWon : key;
}

/** Won, or the day after it is: either way there is nothing left to record about it. */
function isSettled(record: DailyRecord, key: DayKey): boolean {
  return record.lastWon !== null && record.lastWon === dayOn(record, key);
}

/** A win dated later still came from a wrong clock, and does not count. */
function withoutLaterWin(record: DailyRecord, key: DayKey): DailyRecord {
  return record.lastWon !== null && record.lastWon > key ? { ...record, streak: 0, lastWon: null } : record;
}

/** A try is spent when the first wave starts, so that walking out of a bad one is not free. */
export function startTry(record: DailyRecord, key: DayKey): DailyRecord {
  if (isSettled(record, key)) return record;
  const today = recordOn(withoutLaterWin(record, key), key);
  return { ...today, tries: today.tries + 1 };
}

/** What a win says about its day, whether or not it is the one to be stored. */
export function winOf(record: DailyRecord, key: DayKey, waves: readonly WaveMark[], score: number): DailyRecord {
  const today = recordOn(record, key);
  const streak = isSettled(record, key) ? record.streak : streakOn(record, key) + 1;
  return { key, tries: Math.max(1, today.tries), waves, best: score, streak, lastWon: key };
}

/** The first win of a day settles it. After that only a better score changes anything. */
export function winDaily(record: DailyRecord, key: DayKey, waves: readonly WaveMark[], score: number): DailyRecord {
  if (!isSettled(record, key)) return winOf(record, key, waves, score);
  return record.key === key && isWonOn(record, key) && score > record.best
    ? { ...record, tries: Math.max(1, record.tries), waves, best: score } : record;
}

/** Days won in a row that are still alive: today can still be won, so yesterday's win counts. */
export function streakOn(record: DailyRecord, key: DayKey): number {
  if (record.lastWon === null) return 0;
  const since = dayIndex(key) - dayIndex(record.lastWon);
  return since === 0 || since === 1 ? record.streak : 0;
}

/** From the pips lost by the end of each wave, which only ever go up. */
export function waveMarks(lostByWave: readonly number[]): readonly WaveMark[] {
  return lostByWave.map((lost, wave) => (lost > (lostByWave[wave - 1] ?? 0) ? 'hurt' : 'whole'));
}
