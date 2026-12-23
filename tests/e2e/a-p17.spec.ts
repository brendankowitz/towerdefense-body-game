import { expect, test } from '@playwright/test';
import { createFreshProfile } from '../../src/game/progression';
import { onScreen, seedProfile } from './helpers';

// Temporary: does seeding still crash WebKit's network process?
for (let round = 0; round < 24; round += 1) {
  test(`p17 seed ${String(round)}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-webkit', 'only WebKit stalls');
    test.setTimeout(120_000);
    let internal = 0;
    let cancelled = 0;
    page.on('requestfailed', (r) => {
      if (r.failure()?.errorText.includes('internal') === true) internal += 1; else cancelled += 1;
    });
    const from = Date.now();
    for (let i = 0; i < 14; i += 1) {
      await seedProfile(page, createFreshProfile());
      await onScreen(page, 'pick-forearm').click();
      await expect(page).toHaveURL('/brief/forearm');
    }
    console.log('P17SEED', JSON.stringify({ round, ms: Date.now() - from, internal, cancelled }));
  });
}
