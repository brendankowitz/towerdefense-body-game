import { describe, expect, it } from 'vitest';
import { unlockedDefenders } from './commands';
import { CASES, CASE_BY_ID, caseHasRule } from './content/cases';
import { DEFENDER_ORDER } from './content/defenders';
import { MUTATIONS } from './content/mutations';
import {
  dailyFight, dailyInput, dayKey, dayOn, isWonOn, NO_DAILY, recordOn, startTry, streakOn, waveMarks, winDaily, winOf, type WaveMark,
} from './daily';
import { isLastStand } from './front';
import { createSimState } from './state';

const keyAfter = (days: number): string => new Date(Date.UTC(2026, 11, 23 + days)).toISOString().slice(0, 10);
const YEAR = Array.from({ length: 366 }, (_, day) => dailyFight(keyAfter(day)));

describe('the fight of a day', () => {
  it('is the same however often it is asked for, and numbered from the first day', () => {
    expect(dailyFight(keyAfter(40))).toEqual(YEAR[40]);
    expect(YEAR.map(({ number }) => number)).toEqual(YEAR.map((_, day) => day + 1));
  });

  it('never repeats a case two days running, and comes round to all of them', () => {
    YEAR.slice(1).forEach((fight, day) => { expect(fight.caseId, fight.key).not.toBe(YEAR[day]?.caseId); });
    const pool = CASES.filter(({ id }) => YEAR.some(({ caseId }) => caseId === id));
    expect(pool).toHaveLength(CASES.length - 2);
    for (let from = 0; from + pool.length <= YEAR.length; from += pool.length) {
      expect(new Set(YEAR.slice(from, from + pool.length).map(({ caseId }) => caseId)).size).toBe(pool.length);
    }
  });

  it('leaves out the end of a run and the strain the season keeps as a surprise', () => {
    for (const { caseId } of YEAR) {
      expect(isLastStand(caseId)).toBe(false);
      expect(caseHasRule(CASE_BY_ID[caseId], 'novel')).toBe(false);
    }
  });

  it('starts with its gift working and every cell on offer', () => {
    for (const fight of YEAR.slice(0, 30)) {
      const state = createSimState(dailyInput(fight));
      expect(state.heat?.mutations).toEqual([fight.gift]);
      expect(MUTATIONS[fight.gift].keepable).toBe(true);
      expect(unlockedDefenders(state)).toEqual(DEFENDER_ORDER);
    }
  });

  it('goes by the date on the player\'s own clock', () => {
    expect(dayKey(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05');
    expect(dayKey(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });
});

describe('the record of it', () => {
  const [monday, tuesday, wednesday, thursday] = [0, 1, 2, 3].map(keyAfter) as [string, string, string, string];
  const waves: readonly WaveMark[] = ['whole', 'hurt'];

  it('counts tries within a day and starts again on the next', () => {
    const twice = startTry(startTry(NO_DAILY, monday), monday);
    expect(twice.tries).toBe(2);
    expect(recordOn(twice, monday)).toBe(twice);
    expect(recordOn(twice, tuesday).tries).toBe(0);
  });

  it('settles a day once it is won', () => {
    const won = winDaily(startTry(NO_DAILY, monday), monday, waves);
    expect(isWonOn(won, monday)).toBe(true);
    expect(won.waves).toEqual(waves);
    expect(startTry(won, monday)).toBe(won);
    expect(winDaily(won, monday, [])).toBe(won);
    expect(isWonOn(won, tuesday)).toBe(false);
  });

  it('builds a streak from days in a row, and keeps it alive until the day after is over', () => {
    const one = winDaily(startTry(NO_DAILY, monday), monday, waves);
    const two = winDaily(startTry(one, tuesday), tuesday, waves);
    expect(two.streak).toBe(2);
    expect(streakOn(two, wednesday)).toBe(2);
    expect(streakOn(two, thursday)).toBe(0);
    // Trying and failing does not end it early.
    expect(streakOn(startTry(two, wednesday), wednesday)).toBe(2);
    expect(winDaily(startTry(two, thursday), thursday, waves).streak).toBe(1);
  });

  it('keeps a win when the calendar goes back a day, and is not fooled by a clock that was wrong', () => {
    const won = winDaily(startTry(NO_DAILY, tuesday), tuesday, waves);
    expect(dayOn(won, monday)).toBe(tuesday);
    expect(dayOn(won, tuesday)).toBe(tuesday);
    expect(dayOn(won, wednesday)).toBe(wednesday);

    // The day before a won one can be finished, in another tab, without undoing it.
    expect(startTry(won, monday)).toBe(won);
    expect(winDaily(won, monday, waves)).toBe(won);

    const early = winDaily(startTry(NO_DAILY, thursday), thursday, waves);
    expect(dayOn(early, monday)).toBe(monday);
    const back = startTry(early, monday);
    expect(isWonOn(back, thursday)).toBe(false);
    expect(winDaily(back, monday, waves)).toMatchObject({ key: monday, tries: 1, streak: 1, lastWon: monday });
  });

  it('can say what a win was worth when it is not the one to store', () => {
    const later = winDaily(startTry(NO_DAILY, tuesday), tuesday, waves);
    expect(winOf(later, monday, ['whole'])).toEqual({ key: monday, tries: 1, waves: ['whole'], streak: 1, lastWon: monday });
  });

  it('marks the waves that cost tissue', () => {
    expect(waveMarks([0, 2, 2, 3])).toEqual(['whole', 'hurt', 'whole', 'hurt']);
    expect(waveMarks([1])).toEqual(['hurt']);
  });
});
