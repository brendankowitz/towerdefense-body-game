import { expect, test } from '@playwright/test';
import { PATIENTS, PATIENT_ORDER } from '../../src/game/content/patients';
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

test('every patient can be read and chosen on a small phone without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/new-body');
  // Retried, because the page is still sliding into place when it is first there.
  await expect(onScreen(page, 'keep-body')).toBeInViewport({ ratio: 1 });
  const footer = await screen(page).locator('.screen-footer').boundingBox();
  if (footer === null) throw new Error('the way back is not on screen');
  for (const id of PATIENT_ORDER) {
    const card = await onScreen(page, `patient-${id}`).boundingBox();
    if (card === null) throw new Error(`${id} is not on screen`);
    expect(card.y + card.height, id).toBeLessThanOrEqual(footer.y);
  }
});
