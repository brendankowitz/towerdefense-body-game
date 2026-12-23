import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadTipsSeen, saveTipsSeen } from './tipsSeen';

describe('whether the tips were seen', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('is remembered on this device', async () => {
    expect(await loadTipsSeen()).toBe(false);
    await saveTipsSeen();
    expect(await loadTipsSeen()).toBe(true);
  });

  it('never breaks a fight when storage does', async () => {
    const broken = (): never => { throw new Error('storage is off'); };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(broken);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(broken);
    await expect(saveTipsSeen()).resolves.toBeUndefined();
    await expect(loadTipsSeen()).resolves.toBe(false);
  });
});
