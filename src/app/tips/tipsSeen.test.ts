import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALLERGY_TIPS_KEY, loadTipsSeen, saveTipsSeen } from './tipsSeen';

describe('whether the tips were seen', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('is remembered on this device', async () => {
    expect(await loadTipsSeen()).toBe(false);
    await saveTipsSeen();
    expect(await loadTipsSeen()).toBe(true);
  });

  it('is remembered for each set of tips on its own', async () => {
    await saveTipsSeen();
    expect(await loadTipsSeen(ALLERGY_TIPS_KEY)).toBe(false);
    await saveTipsSeen(ALLERGY_TIPS_KEY);
    expect(await loadTipsSeen(ALLERGY_TIPS_KEY)).toBe(true);
  });

  it('never breaks a fight when storage does', async () => {
    const broken = (): never => { throw new Error('storage is off'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(broken);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(broken);
    await expect(saveTipsSeen()).resolves.toBeUndefined();
    await expect(loadTipsSeen()).resolves.toBe(false);
  });
});
