import { expect, test, type Page } from '@playwright/test';
import {
  advanceToNextWave, placeDefender, startWave, takeMutation, unlockedDefenders,
} from '../../src/game/commands';
import { CASE_BY_ID } from '../../src/game/content/cases';
import { DEFENDERS } from '../../src/game/content/defenders';
import { STEP_SECONDS } from '../../src/game/content/rules';
import { dailyFight, dailyInput, dayKey, type DailyFight } from '../../src/game/daily';
import { createFreshProfile } from '../../src/game/progression';
import { createSimState } from '../../src/game/state';
import { step } from '../../src/game/step';
import type { DefenderKind } from '../../src/game/types';
import { onScreen, placeCell, playFast, seedProfile, takeFirstMutation } from './helpers';

type Board = readonly (DefenderKind | null)[];

/** Built at once, never added to, no fever broken, the first mutation every time: what the test will do. */
function wins(fight: DailyFight, board: Board): boolean {
  const state = createSimState(dailyInput(fight));
  board.forEach((kind, spot) => {
    if (kind === null) return;
    state.selected = kind;
    placeDefender(state, spot);
  });
  for (;;) {
    startWave(state);
    while (state.phase === 'wave') step(state, STEP_SECONDS);
    if (state.phase === 'done') return state.result === 'case';
    const [first] = state.heat?.offer ?? [];
    if (first !== undefined) takeMutation(state, first);
    advanceToNextWave(state);
  }
}

/** A day and a board that wins it. Looked for rather than written down, so a balance change cannot break it. */
function findWin(): { readonly fight: DailyFight; readonly board: Board } {
  for (let day = 1; day <= 28; day += 1) {
    const fight = dailyFight(`2027-02-${String(day).padStart(2, '0')}`);
    const state = createSimState(dailyInput(fight));
    const kinds = unlockedDefenders(state);
    const spots = CASE_BY_ID[fight.caseId].spots.length;
    for (let n = 0; n < 60; n += 1) {
      let rest = n * 397 + day;
      const board: (DefenderKind | null)[] = [];
      let energy = state.energy;
      for (let spot = 0; spot < spots; spot += 1) {
        const kind = kinds[rest % kinds.length] ?? null;
        rest = Math.floor(rest / kinds.length);
        const cost = kind === null ? 0 : DEFENDERS[kind].cost;
        board.push(cost <= energy ? kind : null);
        if (cost <= energy) energy -= cost;
      }
      if (wins(fight, board)) return { fight, board };
    }
  }
  throw new Error('No daily could be won by a board built at once');
}

/**
 * Stops the calendar on the evening of a day, from the next page opened. Only the calendar: Playwright's
 * own clock takes the timers over as well, and `playFast` runs on those.
 */
async function stopAt(page: Page, key: string): Promise<void> {
  await page.addInitScript((evening) => {
    const RealDate = Date;
    window.Date = new Proxy(RealDate, {
      construct: (target, given: unknown[]) => Reflect.construct(target, given.length === 0 ? [evening] : given) as Date,
      get: (target, name) => (name === 'now' ? () => new RealDate(evening).getTime() : Reflect.get(target, name) as unknown),
    });
  }, `${key}T18:00:00`);
}

/** A player who has had their first fight, on a given day. */
async function openMap(page: Page, key: string): Promise<void> {
  await stopAt(page, key);
  await seedProfile(page, createFreshProfile());
}

test('a daily is lost, tried again, won with a score to beat, and the run is not touched', async ({ page }) => {
  test.setTimeout(120_000);
  const { fight, board } = findWin();
  await playFast(page);
  await openMap(page, fight.key);
  const day = await onScreen(page, 'day').textContent();

  await expect(onScreen(page, 'daily')).toHaveAttribute('data-won', 'false');
  await onScreen(page, 'daily').click();
  await expect(onScreen(page, 'daily-number')).toHaveText(`DAILY ${String(fight.number)}`);
  await onScreen(page, 'daily-fight').click();

  // Nothing on the board: lost at once, and it costs a try.
  await onScreen(page, 'start-wave').click();
  await expect(onScreen(page, 'daily-tries')).toHaveText('1', { timeout: 30_000 });
  await onScreen(page, 'result-cta').click();

  await expect(onScreen(page, 'fight-wave')).toHaveText(/^Wave 1 /);
  for (const [spot, kind] of board.entries()) {
    if (kind !== null) await placeCell(page, fight.caseId, kind, spot);
  }
  const waves = CASE_BY_ID[fight.caseId].waves.length;
  for (let wave = 1; wave <= waves; wave += 1) {
    await onScreen(page, 'start-wave').click();
    await expect(onScreen(page, 'result-kicker')).toBeVisible({ timeout: 60_000 });
    if (wave < waves) await takeFirstMutation(page);
  }
  await expect(onScreen(page, 'result-kicker')).toHaveText(`DAILY ${String(fight.number)} WON`);
  await expect(onScreen(page, 'daily-tries')).toHaveText('2');
  const points = (await onScreen(page, 'result-title').textContent())?.replace(' points', '') ?? '';
  expect(points).toMatch(/^[1-9]/);
  await expect(onScreen(page, 'daily-marks').locator('span')).toHaveCount(waves);
  await onScreen(page, 'result-leave').click();
  await expect(onScreen(page, 'daily-score')).toHaveAttribute('data-won', 'true');

  // The win stands however another go at the score turns out, and tomorrow is another fight.
  await expect(onScreen(page, 'daily-best')).toHaveText(`Best ${points}`);
  await onScreen(page, 'daily-fight').click();
  await onScreen(page, 'start-wave').click();
  await expect(onScreen(page, 'result-kicker')).toContainText('LOST', { timeout: 30_000 });
  await onScreen(page, 'result-leave').click();
  await expect(onScreen(page, 'daily-best')).toHaveText(`Best ${points}`);
  await expect(onScreen(page, 'daily-share')).toBeVisible();
  await page.goto('/');
  await expect(onScreen(page, 'daily')).toHaveAttribute('data-won', 'true');
  await expect(onScreen(page, 'day')).toHaveText(day ?? '');
  const tomorrow = new Date(`${fight.key}T18:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  await stopAt(page, dayKey(tomorrow));
  await page.goto('/daily');
  await expect(onScreen(page, 'daily-fight')).toBeVisible();
  await expect(onScreen(page, 'daily-score')).toContainText('1 in a row');
});

test.describe('somebody who has never fought', () => {
  // Every other spec starts as a player past the first fight's tips.
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const address of ['/daily', '/daily/fight']) {
    test(`is taken to the map from ${address}, and not offered it there`, async ({ page }) => {
      await page.goto(address);
      await expect(onScreen(page, 'pick-forearm')).toBeVisible();
      await expect(onScreen(page, 'daily')).toHaveCount(0);
    });
  }
});

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`the way to it covers nothing on the map at ${String(width)}x${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openMap(page, '2027-02-01');
    const button = await onScreen(page, 'daily').boundingBox();
    if (button === null) throw new Error('The button has no box');
    const others = await page.locator('.map-label:visible, .map-season:visible:not(.map-daily)').all();
    expect(others.length).toBeGreaterThan(5);
    for (const other of others) {
      const box = await other.boundingBox();
      if (box === null) continue;
      const apart = box.x + box.width <= button.x || button.x + button.width <= box.x
        || box.y + box.height <= button.y || button.y + button.height <= box.y;
      expect(apart, await other.textContent() ?? '').toBe(true);
    }
    expect(button.height).toBeGreaterThanOrEqual(44);
  });
}
