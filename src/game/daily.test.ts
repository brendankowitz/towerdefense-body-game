import { describe, expect, it } from 'vitest';
import { maturationAt, placeDefender, unlockedDefenders } from './commands';
import { CASES, CASE_BY_ID, caseHasRule } from './content/cases';
import { DEFENDER_ORDER } from './content/defenders';
import { MUTATIONS } from './content/mutations';
import { TWISTS, TWIST_ORDER, worksUnder } from './content/twists';
import {
  dailyFight, dailyInput, dayKey, dayOn, isWonOn, NO_DAILY, recordOn, startTry, streakOn, waveMarks, winDaily, winOf,
  type DailyFight, type WaveMark,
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

  it('plays every rule, never the same one two days running, and never on a case it does not suit', () => {
    expect(new Set(YEAR.map(({ twist }) => twist))).toEqual(new Set(TWIST_ORDER));
    YEAR.forEach(({ twist, caseId, key }, day) => {
      expect(twist, key).not.toBe(YEAR[day - 1]?.twist);
      expect(TWISTS[twist].avoid ?? [], key).not.toContain(caseId);
    });
  });

  it('never hands out a mutation that the rule leaves with nothing to do', () => {
    for (const { twist, gift, key } of YEAR) {
      expect(worksUnder(TWISTS[twist], gift), key).toBe(true);
    }
  });

  it('lets cells grow, except on the day that is its rule', () => {
    const canGrow = (fight: DailyFight): boolean => {
      const state = createSimState(dailyInput(fight));
      return DEFENDER_ORDER.some((kind) => {
        Object.assign(state, { towers: [], energy: 5000, selected: kind });
        return placeDefender(state, 0) && maturationAt(state, 0) !== null;
      });
    };
    for (const twist of TWIST_ORDER) {
      expect(canGrow({ ...dailyFight('2026-12-28'), twist }), twist).toBe(TWISTS[twist].noGrowing !== true);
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
    const won = winDaily(startTry(NO_DAILY, monday), monday, waves, 100);
    expect(isWonOn(won, monday)).toBe(true);
    expect(won.waves).toEqual(waves);
    expect(startTry(won, monday)).toBe(won);
    expect(winDaily(won, monday, [], 100)).toBe(won);
    expect(isWonOn(won, tuesday)).toBe(false);
  });

  it('keeps the best score of a day that is won, with the waves it came from', () => {
    const won = winDaily(startTry(NO_DAILY, monday), monday, waves, 100);
    expect(winDaily(won, monday, ['whole', 'whole'], 90)).toBe(won);
    expect(winDaily(won, monday, ['whole', 'whole'], 110)).toEqual({ ...won, waves: ['whole', 'whole'], best: 110 });
    expect(recordOn(won, tuesday).best).toBe(0);
    // Another tab has begun the next day, so this day's tries are no longer on record.
    expect(winDaily(recordOn(startTry(won, tuesday), monday), monday, waves, 500).tries).toBe(1);
  });

  it('builds a streak from days in a row, and keeps it alive until the day after is over', () => {
    const one = winDaily(startTry(NO_DAILY, monday), monday, waves, 100);
    const two = winDaily(startTry(one, tuesday), tuesday, waves, 100);
    expect(two.streak).toBe(2);
    expect(streakOn(two, wednesday)).toBe(2);
    expect(streakOn(two, thursday)).toBe(0);
    // Trying and failing does not end it early.
    expect(streakOn(startTry(two, wednesday), wednesday)).toBe(2);
    expect(winDaily(startTry(two, thursday), thursday, waves, 100).streak).toBe(1);
  });

  it('keeps a win when the calendar goes back a day, and is not fooled by a clock that was wrong', () => {
    const won = winDaily(startTry(NO_DAILY, tuesday), tuesday, waves, 100);
    expect(dayOn(won, monday)).toBe(tuesday);
    expect(dayOn(won, tuesday)).toBe(tuesday);
    expect(dayOn(won, wednesday)).toBe(wednesday);

    // The day before a won one can be finished, in another tab, without undoing it.
    expect(startTry(won, monday)).toBe(won);
    expect(winDaily(won, monday, waves, 100)).toBe(won);

    const early = winDaily(startTry(NO_DAILY, thursday), thursday, waves, 100);
    expect(dayOn(early, monday)).toBe(monday);
    const back = startTry(early, monday);
    expect(isWonOn(back, thursday)).toBe(false);
    expect(winDaily(back, monday, waves, 100)).toMatchObject({ key: monday, tries: 1, streak: 1, lastWon: monday });
  });

  it('can say what a win was worth when it is not the one to store', () => {
    const later = winDaily(startTry(NO_DAILY, tuesday), tuesday, waves, 100);
    expect(winOf(later, monday, ['whole'], 100)).toEqual({ key: monday, tries: 1, waves: ['whole'], best: 100, streak: 1, lastWon: monday });
  });

  it('marks the waves that cost tissue', () => {
    expect(waveMarks([0, 2, 2, 3])).toEqual(['whole', 'hurt', 'whole', 'hurt']);
    expect(waveMarks([1])).toEqual(['hurt']);
  });
});
