import { expect, test } from '@playwright/test';
import { PATIENTS, PATIENT_ORDER } from '../../src/game/content/patients';
import { STRAIN_ROWS } from '../../src/game/content/vaccines';
import { createFreshProfile } from '../../src/game/progression';
import { STORAGE_KEY } from '../../src/progress/ProgressRepository';
import { onScreen, screen, seedProfile } from './helpers';

const FRESH = createFreshProfile();

test('the first body is the ordinary one, on the forearm, with nothing asked', async ({ page }) => {
  await page.goto('/');
  await expect(onScreen(page, 'patient')).toHaveText(PATIENTS.ordinary.name);
  await expect(onScreen(page, 'pick-forearm')).toBeVisible();
});

test('a lost body is followed by the patient chosen, and a reload is still that body', async ({ page }) => {
  await seedProfile(page, { ...FRESH, front: { ...FRESH.front, lost: true } });
  await onScreen(page, 'reset-run').click();
  await expect(page).toHaveURL('/new-body');
  await onScreen(page, 'patient-toddler').click();

  await expect(page).toHaveURL('/');
  await expect(onScreen(page, 'patient')).toHaveText(PATIENTS.toddler.name);
  const saved = () => page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);
  const started = await saved();

  await page.reload();
  await expect(onScreen(page, 'patient')).toHaveText(PATIENTS.toddler.name);
  expect(await saved()).toBe(started);
});

test('a vaccine earned by a lost body is there for the next one, and still is after a reload', async ({ page }) => {
  await seedProfile(page, { ...FRESH, immunity: { staph: 2, film: 3, virus: 0 }, vaccines: ['film'], front: { ...FRESH.front, lost: true } });
  await expect(onScreen(page, 'vaccine-film')).toBeVisible();
  await onScreen(page, 'reset-run').click();
  await expect(onScreen(page, 'vaccine-film')).toBeVisible();
  await onScreen(page, 'patient-marathoner').click();
  await expect(onScreen(page, 'patient')).toHaveText(PATIENTS.marathoner.name);

  await page.reload();
  await expect(onScreen(page, 'map-strain-film')).toHaveAttribute('data-held', 'true');
  await expect(onScreen(page, 'map-strain-staph')).toHaveAttribute('data-held', 'false');
  await expect(onScreen(page, 'map-strain-staph')).toContainText('0/');
});

for (const { width, height } of [{ width: 375, height: 667 }, { width: 320, height: 568 }]) {
  test(`every patient can be read and chosen at ${String(width)}x${String(height)} without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // With all there is to bring, so nothing taller can ever be above the list.
    await seedProfile(page, { ...FRESH, vaccines: STRAIN_ROWS.map((row) => row.key) });
    await onScreen(page, 'map-progress').click();
    await onScreen(page, 'reset-run').click();
    await expect(onScreen(page, 'vaccine-list')).toBeVisible();
    // Retried, because the page is still sliding into place when it is first there. Less than a pixel may
    // be missing: WebKit rounds a whole button to 0.9999 of one.
    await expect(onScreen(page, 'keep-body')).toBeInViewport({ ratio: 0.99 });
    const footer = await screen(page).locator('.screen-footer').boundingBox();
    if (footer === null) throw new Error('the way back is not on screen');
    for (const id of PATIENT_ORDER) {
      const card = await onScreen(page, `patient-${id}`).boundingBox();
      if (card === null) throw new Error(`${id} is not on screen`);
      expect(card.y + card.height, id).toBeLessThanOrEqual(footer.y);
    }
  });
}
