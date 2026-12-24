import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CASE_BY_ID } from '@game/content/cases';
import { TWISTS } from '@game/content/twists';
import { dailyFight, NO_DAILY, startTry, winDaily } from '@game/daily';
import { DAILY_KEY, forgetDaily, parseDaily, updateDaily, useDailyRecord } from './dailyStore';
import { share, shareText } from './share';
import { untilTomorrow } from './useToday';

const KEY = '2027-01-05';
const fight = dailyFight(KEY);
const won = winDaily(startTry(startTry(NO_DAILY, KEY), KEY), KEY, ['whole', 'hurt', 'whole'], 12345);

afterEach(() => { vi.unstubAllGlobals(); });

describe('what is stored', () => {
  it('comes back as it was', () => {
    expect(parseDaily(JSON.stringify(won))).toEqual(won);
  });

  it('keeps a day that was won before there were scores', () => {
    const { best, ...before } = won;
    expect(best).toBeGreaterThan(0);
    expect(parseDaily(JSON.stringify(before))).toEqual({ ...won, best: 0 });
  });

  it.each([null, '', 'nonsense', 'null', '{}', JSON.stringify({ ...won, tries: -1 }), JSON.stringify({ ...won, waves: ['x'] }),
    JSON.stringify({ ...won, lastWon: 'yesterday' })])('is a clean record when it cannot be read: %s', (stored) => {
    expect(parseDaily(stored)).toEqual(NO_DAILY);
  });
});

describe('with the game open in two tabs', () => {
  afterEach(() => { localStorage.clear(); forgetDaily(); });

  it('builds on what the other tab did, and shows it', async () => {
    const { result } = renderHook(() => useDailyRecord());
    await act(async () => { await Promise.resolve(); });
    expect(result.current).toEqual(NO_DAILY);

    localStorage.setItem(DAILY_KEY, JSON.stringify(won));
    act(() => { updateDaily((record) => startTry(record, KEY)); });
    expect(result.current).toEqual(won);
    expect(parseDaily(localStorage.getItem(DAILY_KEY))).toEqual(won);

    localStorage.setItem(DAILY_KEY, JSON.stringify({ ...won, streak: 9 }));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: DAILY_KEY })); });
    expect(result.current?.streak).toBe(9);
  });

  it('keeps what it has when nothing can be stored', async () => {
    const { result } = renderHook(() => useDailyRecord());
    await act(async () => { await Promise.resolve(); });
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    act(() => { updateDaily((record) => startTry(record, KEY)); });
    act(() => { updateDaily((record) => winDaily(record, KEY, ['whole'], 1)); });
    expect(result.current).toMatchObject({ tries: 1, streak: 1, lastWon: KEY });
    full.mockRestore();
  });
});

describe('a shared result', () => {
  it('says which fight, how many tries and how each wave went, and not how it was won', () => {
    const [title, how, marks, link] = shareText(fight, won).split('\n');
    expect(title).toContain(String(fight.number));
    expect(how).toContain(CASE_BY_ID[fight.caseId].title);
    expect(title).toContain(TWISTS[fight.twist].name);
    expect(how).toContain((12345).toLocaleString());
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
