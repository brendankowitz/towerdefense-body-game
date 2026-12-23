import { describe, expect, it, vi } from 'vitest';
import { loadPage, type PageHost } from './loadPage';

const Page = () => null;
const arrives = () => Promise.resolve(Page);
const lost = new TypeError('Importing a module script failed.');
const fails = () => Promise.reject(lost);

function hostWith(over: Partial<PageHost> = {}) {
  const kept = new Map<string, string>();
  const reload = vi.fn();
  const host: PageHost = {
    storage: () => ({
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => { kept.set(key, value); },
      removeItem: (key) => { kept.delete(key); },
    }),
    online: () => true,
    reload,
    ...over,
  };
  return { host, reload };
}

/** Starts a load that is expected to end in a reload, which never settles. */
async function begin(load: () => Promise<typeof Page>, host: PageHost): Promise<'settled' | 'waiting'> {
  return Promise.race([
    loadPage(load, host).then(() => 'settled' as const, () => 'settled' as const),
    new Promise<'waiting'>((resolve) => { setTimeout(() => { resolve('waiting'); }, 0); }),
  ]);
}

describe('loadPage', () => {
  it('hands over a page that arrives, and reloads nothing', async () => {
    const { host, reload } = hostWith();
    await expect(loadPage(arrives, host)).resolves.toEqual({ default: Page });
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads once by itself, and shows no error while it does', async () => {
    const { host, reload } = hostWith();
    expect(await begin(fails, host)).toBe('waiting');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('gives up on a second failure in a row, however often it is tried', async () => {
    const { host, reload } = hostWith();
    await begin(fails, host);
    await expect(loadPage(fails, host)).rejects.toBe(lost);
    await expect(loadPage(fails, host)).rejects.toBe(lost);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('may reload again once a page has loaded in between', async () => {
    const { host, reload } = hostWith();
    await begin(fails, host);
    await loadPage(arrives, host);
    await begin(fails, host);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('never reloads offline, where the browser has nothing to show', async () => {
    const { host, reload } = hostWith({ online: () => false });
    await expect(loadPage(fails, host)).rejects.toBe(lost);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never reloads where it cannot remember having done so', async () => {
    const blocked = hostWith({ storage: () => { throw new Error('blocked'); } });
    await expect(loadPage(fails, blocked.host)).rejects.toBe(lost);
    expect(blocked.reload).not.toHaveBeenCalled();
    await expect(loadPage(arrives, blocked.host)).resolves.toEqual({ default: Page });

    const forgets = hostWith({
      storage: () => ({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }),
    });
    await expect(loadPage(fails, forgets.host)).rejects.toBe(lost);
    expect(forgets.reload).not.toHaveBeenCalled();
  });
});
