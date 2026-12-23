import { test } from '@playwright/test';

// Temporary: what a WebKit page looks like when a reload leaves it without a map.
for (let round = 0; round < 24; round += 1) {
  test(`p17 reload ${String(round)}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-webkit', 'only WebKit stalls');
    test.setTimeout(120_000);
    let from = Date.now();
    let said: string[] = [];
    const note = (text: string): void => { said.push(`${String(Date.now() - from)} ${text}`); };
    page.on('request', (r) => { note(`ask ${r.url().split('/').pop() ?? ''}`); });
    page.on('requestfinished', (r) => { note(`got ${r.url().split('/').pop() ?? ''}`); });
    page.on('requestfailed', (r) => { note(`lost ${r.url().split('/').pop() ?? ''} ${r.failure()?.errorText ?? ''}`); });
    page.on('pageerror', (e) => { note(`error ${e.message}`); });
    page.on('console', (m) => { note(`says ${m.text().slice(0, 200)}`); });
    page.on('domcontentloaded', () => { note('domcontentloaded'); });
    page.on('load', () => { note('load'); });
    page.on('framenavigated', () => { note('navigated'); });
    const look = (): Promise<string> => page.evaluate(() => JSON.stringify({
      ready: document.readyState, root: document.getElementById('root')?.innerHTML.slice(0, 300) ?? 'none',
    })).catch((e: unknown) => `look failed ${String(e)}`);
    const pick = page.getByTestId('pick-forearm');
    for (let i = 0; i < 14; i += 1) {
      from = Date.now(); said = [];
      const went = await page.goto('/', { timeout: 9000 }).then(() => 'ok', () => 'NO LOAD');
      note('--- reload');
      const again = went === 'ok' ? await page.reload({ timeout: 9000 }).then(() => 'ok', () => 'NO LOAD') : 'skipped';
      const shown = await pick.waitFor({ timeout: 8000 }).then(() => true, () => false);
      if (!shown || again !== 'ok') {
        const before = await look();
        const story = [...said];
        const cure = await page.reload({ timeout: 9000 }).then(() => 'ok', () => 'NO LOAD');
        const cured = await pick.waitFor({ timeout: 8000 }).then(() => true, () => false);
        console.log('P17STUCK', JSON.stringify({ round, i, went, again, shown, before, cure, cured, story }));
      }
    }
    console.log('P17DONE', round);
  });
}
