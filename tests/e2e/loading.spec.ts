import { expect, test, type Page } from '@playwright/test';
import { createFreshProfile } from '../../src/game/progression';
import { STORAGE_KEY } from '../../src/progress/ProgressRepository';
import { onScreen, seedProfile } from './helpers';

/**
 * A screen's code can fail to arrive: a dropped connection, or a deploy that replaced the file this
 * tab was about to ask for. Only a browser has the real `import()`, the real reload and the real
 * chunk names, so this is where never leaving a blank page is proven.
 */
const BRIEF = /\/assets\/BriefPage-[^/]*\.js$/;
const ENTRY = /\/assets\/index-[^/]*\.js$/;
const LIBRARY = /\/assets\/vendor-react-[^/]*\.js$/;
const ENTRY_STYLES = /\/assets\/index-[^/]*\.css$/;

/** Counts page loads. One load may ask for the same file twice, so requests do not say how many. */
function countLoads(page: Page): () => number {
  let loads = 0;
  page.on('request', (request) => { if (request.isNavigationRequest()) loads += 1; });
  return () => loads;
}

test('a screen that fails to load once is fetched again without the player doing anything', async ({ page }) => {
  await seedProfile(page, createFreshProfile());
  const loads = countLoads(page);
  await page.route(BRIEF, (route) => (loads() === 0 ? route.abort() : route.continue()));

  await onScreen(page, 'pick-forearm').click();
  await expect(onScreen(page, 'brief-shield')).toBeVisible();
  await expect(page).toHaveURL('/brief/forearm');
  expect(loads()).toBe(1);
});

test('a screen that keeps failing says so and offers another try, which works once it can', async ({ page }) => {
  await seedProfile(page, { ...createFreshProfile(), bank: 321 });
  const saved = () => page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);
  const before = await saved();
  const loads = countLoads(page);
  await page.route(BRIEF, (route) => route.abort());

  await onScreen(page, 'pick-forearm').click();
  const notice = page.getByTestId('could-not-load');
  await expect(notice).toBeInViewport({ ratio: 1 });
  // One reload by itself and no more, and another try does not start a new round of them.
  expect(loads()).toBe(1);
  await notice.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(loads).toBe(2);
  await expect(notice).toBeVisible();
  expect(loads()).toBe(2);

  await page.unroute(BRIEF);
  await notice.getByRole('button', { name: 'Try again' }).click();
  await expect(onScreen(page, 'brief-shield')).toBeVisible();
  await expect(notice).toHaveCount(0);
  expect(await saved()).toBe(before);
});

for (const [what, file] of [['code', ENTRY], ['library', LIBRARY], ['styles', ENTRY_STYLES]] as const) {
  test(`the game's own ${what} failing to load says so, before any of the game can run`, async ({ page }) => {
    const loads = countLoads(page);
    await page.route(file, (route) => route.abort());
    await page.goto('/');
    const notice = page.getByTestId('entry-failed');
    await expect(notice).toBeInViewport({ ratio: 1 });
    expect(loads()).toBe(1);

    await page.unroute(file);
    await notice.getByRole('button', { name: 'Try again' }).click();
    await expect(onScreen(page, 'pick-forearm')).toBeVisible();
    await expect(notice).toBeHidden();
  });
}
