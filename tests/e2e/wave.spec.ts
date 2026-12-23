import { expect, test } from '@playwright/test';
import { CASE_BY_ID } from '../../src/game/content/cases';
import { DEFENDERS } from '../../src/game/content/defenders';
import { TISSUE_PIPS, WAVE_CLEAR_ENERGY } from '../../src/game/content/rules';
import { bodyAtFinalStand } from '../../src/game/testing';
import type { DefenderKind, MutationId } from '../../src/game/types';
import { onScreen, openCase, placeCell, seedProfile, takeFirstMutation, takeMutation } from './helpers';

/**
 * THE ONLY BALANCE-COUPLED TESTS IN THIS SUITE: the two promises below, and the run at the end.
 *
 * Spec §13.1, and the design's pacing promise: the opening wave of the first case is winnable
 * with the starter cell alone, and the case as a whole is winnable on a board a player can
 * afford. Every other spec in `tests/e2e/` asserts mechanics and navigation and never an outcome
 * that depends on damage-per-second beating hit-points-over-distance. These two do depend on
 * exactly that, on purpose. If a retune breaks one, the design has broken and not the test —
 * retune, or change the promise deliberately. Do not add another test of this shape. The last one
 * here is about what follows a win, and only needs its fight won: its board has room to spare.
 *
 * Both boards below came out of `npm run sweep` (`tests/sweep/`), which plays every affordable
 * board of every case through the real simulation. When a tuning moves, re-run it and take the
 * new boards from its output rather than guessing at one here.
 */

const FOREARM = CASE_BY_ID.forearm;

test('wave 1 of the first case is held by starter cells alone', async ({ page }) => {
  test.setTimeout(120_000);
  await openCase(page, 'forearm');

  for (const spot of [0, 1, 2]) await placeCell(page, 'forearm', 'phago', spot);

  // Double speed is a fixed-step multiplier, not a shortcut: the simulation takes the same
  // steps either way (`loop.test.ts`), so this only shortens the wall clock.
  await onScreen(page, 'speed').click();
  await expect(onScreen(page, 'speed')).toHaveText('2×');

  await onScreen(page, 'start-wave').click();
  await expect(onScreen(page, 'result-kicker'))
    .toHaveText(`WAVE 1 OF ${String(FOREARM.waves.length)} HELD`, { timeout: 90_000 });
  await expect(onScreen(page, 'result-leaks')).toHaveText('0');
  await expect(onScreen(page, 'result-reward')).toHaveText(`+${String(WAVE_CLEAR_ENERGY)}`);
  await expect(onScreen(page, 'pip')).toHaveCount(TISSUE_PIPS);
  await expect(onScreen(page, 'pip').and(page.locator('[data-lit="false"]'))).toHaveCount(0);

  await takeFirstMutation(page);
  await expect(onScreen(page, 'result-kicker')).toHaveCount(0);
  await expect(onScreen(page, 'start-wave')).toHaveText('Start wave 2');
  await expect(onScreen(page, 'fight-wave'))
    .toHaveText(`Wave 2 of ${String(FOREARM.waves.length)}`);
});

/**
 * Spec §13.1's other half: "clearing one advances progression correctly". This is the only test
 * anywhere that proves a clear earned through real combat reaches storage and survives a reload —
 * `progression.test.ts` covers the transition and `persistence.spec.ts` covers the storage
 * boundary, each with the other half assumed.
 *
 * It was `test.fixme` for as long as no case was winnable. It is not any more: forearm clears on
 * 34 of the 243 boards a first-day dock can build, and this is the best of them — antibodies on
 * 0 and 1, phagocytes on 2, 3 and 4. Listed cheapest-first, and bought that way, because that is
 * the policy the sweep measured: the board is an intent the economy fills in over the first three
 * waves, not a starting position.
 *
 * 2026-12-22: 34 of 243 was counted without the fever. This test never breaks one, so it also holds
 * that the board survives a player who has not understood the gauge.
 *
 * Every cell here is one the *opening* dock offers, and that is now a constraint rather than a
 * coincidence: day one carries three cells, and this board was rewritten when the mast cell moved
 * to day 3. `placeCell` would sit there tapping a locked card until it timed out.
 */
const WINNING_BOARD: readonly (readonly [DefenderKind, number])[] = [
  ['phago', 2], ['phago', 3], ['phago', 4], ['anti', 0], ['anti', 1],
];

/**
 * What this player looks for in a draft, best first. They never break a fever, so the first card on
 * offer will not do: one that heats the body faster burns this board down by the last wave.
 */
const WANTED: readonly MutationId[] = [
  'kissOfDeath', 'messyEater', 'slowBurn', 'longArms', 'boilingPoint', 'scarTissue', 'stemCells',
];

test('clearing a case banks the reward and the clear survives a reload', async ({ page }) => {
  test.setTimeout(600_000);
  await openCase(page, 'forearm');

  await onScreen(page, 'speed').click();
  await expect(onScreen(page, 'speed')).toHaveText('2×');

  for (let wave = 1; wave <= FOREARM.waves.length; wave += 1) {
    for (const [kind, spot] of WINNING_BOARD) {
      if (await onScreen(page, `cell-chip-${String(spot)}`).count() > 0) continue;
      const energy = Number(await onScreen(page, 'energy').innerText());
      if (energy < DEFENDERS[kind].cost) continue;
      await placeCell(page, 'forearm', kind, spot);
    }

    await onScreen(page, 'start-wave').click();
    await expect(onScreen(page, 'result-kicker')).toBeVisible({ timeout: 120_000 });
    await expect(onScreen(page, 'result-leaks')).toHaveText('0');
    if (wave < FOREARM.waves.length) await takeMutation(page, WANTED);
    else await onScreen(page, 'result-cta').click();
  }

  await expect(page).toHaveURL('/');
  await expect(onScreen(page, 'held-count')).toHaveText(/^1 \//);
  await page.reload();
  await expect(onScreen(page, 'held-count')).toHaveText(/^1 \//);
});

/**
 * The end of a later body, through the app: every region held, the sickness gathered at the heart,
 * and the run won there. The board won with 40 of 40 drafts, never breaking a fever and always taking
 * the first card, so a retune has a long way to go before it reaches this.
 */
const LAST_BOARD: readonly DefenderKind[] = ['mast', 'mast', 'phago', 'phago', 'phago'];

test.describe('the end of a later body', () => {
  test('a vaccinated body makes a last stand at the heart and wins the run', async ({ page }) => {
    test.setTimeout(120_000);
    // Nothing here looks at the board, so nothing is drawn and frames do not wait for the screen, which
    // on CI refreshes slowly. Each is a quarter of a second, the most the game takes at once. It plays
    // the same fixed steps either way.
    await page.addInitScript(() => {
      const skip = (): void => undefined;
      for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
        context.prototype.drawElements = skip;
        context.prototype.drawArrays = skip;
      }
      WebGL2RenderingContext.prototype.drawElementsInstanced = skip;
      WebGL2RenderingContext.prototype.drawArraysInstanced = skip;

      let clock = 0;
      window.requestAnimationFrame = (callback) => window.setTimeout(() => { clock += 250; callback(clock); }, 0);
      window.cancelAnimationFrame = (handle) => { window.clearTimeout(handle); };
    });
    const body = bodyAtFinalStand();
    await seedProfile(page, {
      ...body, front: { ...body.front, day: 24 }, kept: ['kissOfDeath', 'messyEater', 'longArms'],
    });

    await expect(onScreen(page, 'run-won')).toHaveCount(0);
    await expect(onScreen(page, 'pick-heart')).toContainText('It waits here until you are ready.');
    await onScreen(page, 'pick-heart').click();
    await onScreen(page, 'get-in-there').click();
    await onScreen(page, 'speed').click();

    const { waves } = CASE_BY_ID.heart;
    for (let wave = 1; wave <= waves.length; wave += 1) {
      for (const [spot, kind] of LAST_BOARD.entries()) {
        if (await onScreen(page, `cell-chip-${String(spot)}`).count() > 0) continue;
        if (Number(await onScreen(page, 'energy').innerText()) < DEFENDERS[kind].cost) continue;
        await placeCell(page, 'heart', kind, spot);
      }
      await onScreen(page, 'start-wave').click();
      await expect(onScreen(page, 'result-kicker')).toBeVisible({ timeout: 30_000 });
      await expect(onScreen(page, 'leave')).toHaveCount(0);
      if (wave < waves.length) await takeFirstMutation(page);
      else await onScreen(page, 'result-cta').click();
    }

    await expect(page).toHaveURL('/');
    await expect(onScreen(page, 'run-won')).toBeVisible();
    await page.reload();
    await expect(onScreen(page, 'run-won')).toBeVisible();
  });
});
