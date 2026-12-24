import { expect, test, type Page } from '@playwright/test';
import { nodeOf } from '../../src/game/front';
import { createFreshProfile, type Profile } from '../../src/game/progression';
import { expectWaveRunning, onScreen, playFast, seedProfile } from './helpers';

/**
 * A fight that has been left is over. Ionic can keep a page alive after the player has gone from it, so
 * these go back in the way a player does, by the app's own buttons: loading an address again would throw
 * the old page away and prove nothing.
 */

const FRESH = createFreshProfile();
const AT_FOREARM: Profile = { ...FRESH, front: { ...FRESH.front, infected: [nodeOf('forearm')] } };

async function enterForearm(page: Page): Promise<void> {
  await onScreen(page, 'pick-forearm').click();
  await onScreen(page, 'get-in-there').click();
  await expect(onScreen(page, 'fight-wave')).toHaveText(/^Wave 1 /);
}

async function expectNewFight(page: Page): Promise<void> {
  await expect(onScreen(page, 'start-wave')).toBeVisible();
  await expect(onScreen(page, 'result-kicker')).toHaveCount(0);
}

test('a case that was lost starts from nothing the next time it is opened', async ({ page }) => {
  await playFast(page);
  await seedProfile(page, AT_FOREARM);
  await enterForearm(page);
  await onScreen(page, 'start-wave').click();
  await onScreen(page, 'result-cta').click({ timeout: 30_000 });
  await expect(onScreen(page, 'day')).toContainText('DAY 2');

  await enterForearm(page);
  await expectNewFight(page);
});

test('a case left in the middle of a wave starts from nothing the next time', async ({ page }) => {
  await seedProfile(page, AT_FOREARM);
  await enterForearm(page);
  await onScreen(page, 'start-wave').click();
  await expectWaveRunning(page);
  await onScreen(page, 'leave').click();
  await expect(onScreen(page, 'day')).toContainText('DAY 2');

  await enterForearm(page);
  await expectNewFight(page);
});

test('losing the last stand ends the run as soon as the player leaves it', async ({ page }) => {
  await playFast(page);
  await seedProfile(page, {
    ...FRESH, front: { ...FRESH.front, day: 12, infected: ['heart'], held: ['forearm', 'sinus', 'stomach'] },
  });
  await onScreen(page, 'pick-heart').click();
  await onScreen(page, 'get-in-there').click();
  await onScreen(page, 'start-wave').click();
  await onScreen(page, 'result-cta').click({ timeout: 30_000 });
  await expect(onScreen(page, 'run-lost')).toBeVisible();

  // Back leads to the heart's brief, which has nothing left to offer.
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(onScreen(page, 'run-lost')).toBeVisible();
});

test('a daily that is left does not play on, and the next try starts from nothing', async ({ page }) => {
  await seedProfile(page, FRESH);
  await onScreen(page, 'daily').click();
  await onScreen(page, 'daily-fight').click();
  await onScreen(page, 'start-wave').click();
  await expectWaveRunning(page);
  await onScreen(page, 'leave').click();
  await expect(onScreen(page, 'daily-score')).toContainText('Tries so far: 1');
  await expect(page.getByTestId('board-canvas')).toHaveCount(0);

  await onScreen(page, 'daily-fight').click();
  await expect(onScreen(page, 'fight-wave')).toHaveText(/^Wave 1 /);
  await expectNewFight(page);
});
