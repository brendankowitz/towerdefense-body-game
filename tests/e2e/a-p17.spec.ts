import { expect, test } from '@playwright/test';
import { STORAGE_KEY, encode } from '../../src/progress/ProgressRepository';
import { createFreshProfile } from '../../src/game/progression';
import { screen } from './helpers';

// Temporary: does a reload in WebKit ever stall, on what, and does it recover?
for (let round = 0; round < 16; round += 1) {
  test(`p17 reload ${String(round)}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-webkit', 'only WebKit stalls');
    test.setTimeout(150_000);
    const open = new Map<string, number>();
    const slow: string[] = [];
    page.on('request', (r) => { open.set(r.url(), Date.now()); });
    page.on('requestfinished', (r) => { open.delete(r.url()); });
    page.on('requestfailed', (r) => { slow.push(`failed ${r.url()} ${r.failure()?.errorText ?? ''}`); open.delete(r.url()); });
    page.on('crash', () => { slow.push('CRASH'); });
    page.on('pageerror', (e) => { slow.push(`error ${e.message}`); });
    const times: number[] = [];
    const step = async (name: string, act: () => Promise<unknown>): Promise<void> => {
      const from = Date.now();
      const watch = setInterval(() => {
        slow.push(`${name} at ${String(Date.now() - from)}: open ${[...open.keys()].map((u) => u.split('/').pop() ?? '').join(',')}`);
      }, 3000);
      await act();
      clearInterval(watch);
      times.push(Date.now() - from);
    };
    for (let i = 0; i < 12; i += 1) {
      await step(`goto${String(i)}`, () => page.goto('/', { timeout: 100_000 }));
      await step(`set${String(i)}`, () => page.evaluate(({ key, value }) => { localStorage.setItem(key, value); }, { key: STORAGE_KEY, value: encode(createFreshProfile()) }));
      await step(`reload${String(i)}`, () => page.reload({ timeout: 100_000 }));
      await step(`brief${String(i)}`, async () => {
        await screen(page).getByTestId('pick-forearm').click();
        await expect(page).toHaveURL('/brief/forearm');
      });
    }
    console.log('P17', JSON.stringify({ round, total: times.reduce((a, b) => a + b, 0), max: Math.max(...times), times, slow }));
  });
}
