import { afterEach, describe, expect, it, vi } from 'vitest';
import { CASE_BY_ID } from '@game/content/cases';
import { PATIENTS } from '@game/content/patients';
import { dailyFight, NO_DAILY, startTry, winDaily } from '@game/daily';
import { parseDaily } from './dailyStore';
import { share, shareText } from './share';
import { untilTomorrow } from './useToday';

const KEY = '2027-01-05';
const fight = dailyFight(KEY);
const won = winDaily(startTry(startTry(NO_DAILY, KEY), KEY), KEY, ['whole', 'hurt', 'whole']);

afterEach(() => { vi.unstubAllGlobals(); });

describe('what is stored', () => {
  it('comes back as it was', () => {
    expect(parseDaily(JSON.stringify(won))).toEqual(won);
  });

  it.each([null, '', 'nonsense', 'null', '{}', JSON.stringify({ ...won, tries: -1 }), JSON.stringify({ ...won, waves: ['x'] }),
    JSON.stringify({ ...won, lastWon: 'yesterday' })])('is a clean record when it cannot be read: %s', (stored) => {
    expect(parseDaily(stored)).toEqual(NO_DAILY);
  });
});

describe('a shared result', () => {
  it('says which fight, how many tries and how each wave went, and not how it was won', () => {
    const [title, how, marks, link] = shareText(fight, won).split('\n');
    expect(title).toContain(String(fight.number));
    expect(how).toContain(CASE_BY_ID[fight.caseId].title);
    expect(how).toContain(PATIENTS[fight.patient].name);
    expect(how).toContain('try 2');
    expect(marks).toBe('🟩🟨🟩');
    expect(link).toMatch(/^https?:/);
  });

  it('goes to the clipboard where there is nothing to share with', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(await share('words')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('words');
  });

  it('does not copy anything when the player closes the share sheet', async () => {
    const writeText = vi.fn();
    vi.stubGlobal('navigator', {
      share: () => Promise.reject(new DOMException('closed', 'AbortError')), clipboard: { writeText },
    });
    expect(await share('words')).toBe('shared');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('owns up when neither works', async () => {
    vi.stubGlobal('navigator', {});
    expect(await share('words')).toBe('failed');
  });
});

it('opens the next fight at the player\'s own midnight', () => {
  expect(untilTomorrow(new Date(2027, 0, 5, 23, 0))).toBe(60 * 60 * 1000);
});
