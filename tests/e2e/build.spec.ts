import { expect, test } from '@playwright/test';
import { CASES, CASE_BY_ID } from '../../src/game/content/cases';
import { DEFENDERS, DEFENDER_BLURBS, DEFENDER_ORDER } from '../../src/game/content/defenders';
import { maturedChanges, maturedFormOf } from '../../src/game/content/maturation';
import { BUILD_SPOT_RADIUS, REABSORB_REFUND } from '../../src/game/content/rules';
import { nodeOf } from '../../src/game/front';
import type { Point } from '../../src/game/types';
import { createFreshProfile } from '../../src/game/progression';
import type { Page } from '@playwright/test';
import { onScreen, openCase, placeCell, playFast, screen, seedProfile, tapSpot, tapWorld } from './helpers';

/**
 * Spec §13.4 — the build phase's mechanics, exercised through a real canvas.
 *
 * The unit suites already prove `placeDefender`, `reabsorbDefender` and `matureDefender`.
 * What only a browser can prove is that a tap at a screen coordinate reaches the right build
 * spot at all, which is the whole contain-fit path from `fitViewport` through `screenToWorld`
 * to `hitBuildSpot`. Every figure below is derived from content, never typed in.
 */

const FOREARM = CASE_BY_ID.forearm;

/**
 * Bare tissue, and asserted at run time to be well clear of every build spot — which is what
 * caught it when the forearm board was re-shaped and the old point landed 43 units from a
 * junction, inside the tap radius it was chosen to be outside of.
 */
const EMPTY_TISSUE: Point = [60, 300];

/** The refund rule restated, exactly as `refundOf` states it. Whole units, never more than went in. */
function refundOf(spent: number): number {
  return Math.floor(spent * REABSORB_REFUND);
}

test('placing a cell charges its cost and taps land on the spot that was aimed at', async ({ page }) => {
  await openCase(page, 'forearm');
  await expect(onScreen(page, 'energy')).toHaveText(String(FOREARM.startingEnergy));
  await expect(onScreen(page, 'placed-cells')).toContainText('NONE YET');

  await placeCell(page, 'forearm', 'phago', 2);
  await expect(onScreen(page, 'energy'))
    .toHaveText(String(FOREARM.startingEnergy - DEFENDERS.phago.cost));
  await expect(onScreen(page, 'cell-chip-2'))
    .toContainText(DEFENDER_BLURBS.phago.name.split(' · ')[0] ?? DEFENDERS.phago.label);
  await expect(onScreen(page, 'cell-chip-0')).toHaveCount(0);

  await placeCell(page, 'forearm', 'clot', 0);
  await expect(onScreen(page, 'energy'))
    .toHaveText(String(FOREARM.startingEnergy - DEFENDERS.phago.cost - DEFENDERS.clot.cost));
});

test('a tap on bare tissue builds nothing', async ({ page }) => {
  await openCase(page, 'forearm');

  // Placed first so the board is proven live before anything is asserted about a tap that
  // should do nothing — otherwise a renderer that never started would pass this test.
  await placeCell(page, 'forearm', 'phago', 2);
  const afterPlacing = FOREARM.startingEnergy - DEFENDERS.phago.cost;

  const nearest = Math.min(
    ...FOREARM.spots.map(([x, y]) => Math.hypot(x - EMPTY_TISSUE[0], y - EMPTY_TISSUE[1])),
  );
  expect(nearest, 'the chosen point is meant to be nowhere near a build spot')
    .toBeGreaterThan(BUILD_SPOT_RADIUS * 2);

  await tapWorld(page, EMPTY_TISSUE[0], EMPTY_TISSUE[1]);
  await expect(onScreen(page, 'energy')).toHaveText(String(afterPlacing));
  await expect(onScreen(page, 'cell-chip-2')).toHaveCount(1);
  await expect(screen(page).locator('[data-testid^="cell-chip-"]')).toHaveCount(1);
});

/**
 * The dearest cell the dock offers on day one, and how many of them the opening balance buys.
 *
 * Both derived, and the count is the part that matters. This was written against the killer cell
 * and a single purchase; the 2026-07-26 tuning raised forearm's opening energy to 260 and made two
 * killer cells affordable, which skipped the test, and deriving the *cell* fixed it only until the
 * next retune raised that energy to 320 and made two of the dearest affordable too. Spending down
 * to wherever the next one stops being affordable is the version that asks the same question at
 * whatever balance a tuning leaves, so there is no third time.
 */
const DEAREST_ON_DAY_ONE = Object.values(DEFENDERS)
  .filter((stats) => stats.unlock === 0)
  .reduce((a, b) => (a.cost >= b.cost ? a : b));

const AFFORDABLE_ON_DAY_ONE = Math.floor(FOREARM.startingEnergy / DEAREST_ON_DAY_ONE.cost);

test('a cell that cannot be afforded is priced red and refuses to be placed', async ({ page }) => {
  // One spot has to be left over to tap, and one cell has to be affordable to spend down from.
  test.skip(
    AFFORDABLE_ON_DAY_ONE < 1 || AFFORDABLE_ON_DAY_ONE >= FOREARM.spots.length,
    `the opening balance buys ${String(AFFORDABLE_ON_DAY_ONE)} of ${String(FOREARM.spots.length)} spots' worth of ${DEAREST_ON_DAY_ONE.label}; retarget this test`,
  );

  const spentOut = FOREARM.startingEnergy - AFFORDABLE_ON_DAY_ONE * DEAREST_ON_DAY_ONE.cost;

  await openCase(page, 'forearm');
  for (let spot = 0; spot < AFFORDABLE_ON_DAY_ONE; spot += 1) {
    await placeCell(page, 'forearm', DEAREST_ON_DAY_ONE.kind, spot);
  }
  await expect(onScreen(page, 'energy')).toHaveText(String(spentOut));
  await expect(onScreen(page, `dock-cost-${DEAREST_ON_DAY_ONE.kind}`))
    .toHaveAttribute('data-affordable', 'false');

  // That cell is still selected and the board is demonstrably live — the placements above went
  // through it — so this tap fails on cost and on nothing else.
  const empty = AFFORDABLE_ON_DAY_ONE;
  await tapSpot(page, 'forearm', empty);
  await expect(onScreen(page, `cell-chip-${String(empty)}`)).toHaveCount(0);
  await expect(onScreen(page, 'energy')).toHaveText(String(spentOut));
});

test('a locked cell shows LOCK and cannot be selected', async ({ page }) => {
  const locked = Object.values(DEFENDERS).find((stats) => stats.unlock > 0);
  test.skip(locked === undefined, 'no defender is gated behind a clear any more');
  if (locked === undefined) return;

  await openCase(page, 'forearm');
  await expect(onScreen(page, `dock-cost-${locked.kind}`)).toHaveText('LOCK');
  await onScreen(page, `dock-card-${locked.kind}`).click();
  await expect(onScreen(page, `dock-card-${locked.kind}`)).toHaveAttribute('aria-pressed', 'false');
});

test('reabsorbing a cell returns part of what it cost', async ({ page }) => {
  await openCase(page, 'forearm');
  await placeCell(page, 'forearm', 'phago', 2);

  const afterPlacing = FOREARM.startingEnergy - DEFENDERS.phago.cost;
  await expect(onScreen(page, 'energy')).toHaveText(String(afterPlacing));

  await onScreen(page, 'cell-chip-2').click();
  const refund = refundOf(DEFENDERS.phago.cost);
  await expect(onScreen(page, 'reabsorb')).toContainText(`+${String(refund)}`);

  await onScreen(page, 'reabsorb').click();
  await expect(onScreen(page, 'energy')).toHaveText(String(afterPlacing + refund));
  await expect(onScreen(page, 'cell-chip-2')).toHaveCount(0);
  await expect(onScreen(page, 'placed-cells')).toContainText('NONE YET');
});

/**
 * Growth is a season unlock, so this runs on the first case that offers it rather than on day one.
 * Both the profile and the case are derived from the form's own `unlock`: seed exactly that many
 * clears, then open the case the season would be on next. Naming a case here would go stale the
 * first time the schedule in `maturation.ts` moved.
 *
 * `unlock` is days elapsed, not clears — a run that has lost a case still meets the form on the
 * day the season names for it — so `cleared` alone does not put the offer on the board. The front
 * carries the only day a profile has, and nothing derives it from `cleared`, so it is seeded here
 * directly rather than assumed to follow from how many cases were marked cleared.
 */
test('maturing a cell charges the growth and renames it', async ({ page }) => {
  const grown = maturedFormOf('phago');
  test.skip(grown === null, 'the phagocyte no longer has a matured form; retarget this test');
  if (grown === null) return;

  const definition = CASES[grown.unlock];
  test.skip(definition === undefined, 'the season is shorter than the growth schedule');
  if (definition === undefined) return;

  const fresh = createFreshProfile();
  await seedProfile(page, {
    ...fresh,
    cleared: CASES.slice(0, grown.unlock).map((c) => c.id),
    front: { ...fresh.front, day: grown.unlock + 1, infected: [nodeOf(definition.id)] },
  });
  await openCase(page, definition.id);
  await placeCell(page, definition.id, 'phago', 2);

  const afterPlacing = definition.startingEnergy - DEFENDERS.phago.cost;
  await onScreen(page, 'cell-chip-2').click();
  await expect(onScreen(page, 'mature')).toContainText(grown.name);
  await expect(onScreen(page, 'mature')).toContainText(`−${String(grown.cost)}`);

  // Both sides of the trade, in the real browser. The unit suite proves the wording; what it
  // cannot prove is that the row survives the layout and is on screen next to the price.
  const trade = onScreen(page, 'mature-trade');
  await expect(trade).toBeVisible();
  for (const change of maturedChanges('phago')) {
    await expect(trade).toContainText(`${change.from} → ${change.to}`);
  }

  await onScreen(page, 'mature').click();
  await expect(onScreen(page, 'energy')).toHaveText(String(afterPlacing - grown.cost));
  await expect(onScreen(page, 'cell-chip-2')).toContainText(grown.name);

  // Grown once, and only once — and the refund now reflects everything spent on the cell.
  await expect(onScreen(page, 'mature')).toHaveCount(0);
  await expect(onScreen(page, 'reabsorb'))
    .toContainText(`+${String(refundOf(DEFENDERS.phago.cost + grown.cost))}`);
});

/** Nothing said in the panel is cut off, or lies outside the box it is in. */
async function expectPanelHoldsItsWords(page: Page): Promise<void> {
  const past = await onScreen(page, 'cell-panel').evaluate((panel) => {
    const growth = panel.querySelector('.cell-growth');
    if (growth === null) throw new Error('The panel says nothing about growing');
    const box = growth.getBoundingClientRect();
    return Math.max(...[...growth.querySelectorAll('span')].map((words) => {
      const at = words.getBoundingClientRect();
      return Math.max(box.left - at.left, at.right - box.right, box.top - at.top, at.bottom - box.bottom);
    }));
  });
  expect(past).toBeLessThanOrEqual(1);
}

const boardBox = (page: Page) => onScreen(page, 'board-canvas').boundingBox();

/** Two phagocytes on the forearm, on the first day they can grow, and the board's box before either. */
async function openGrowableFight(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  // Nothing here is about what is drawn, and drawing is what makes a long test slow on CI.
  await playFast(page);
  const form = maturedFormOf('phago');
  if (form === null) throw new Error('The phagocyte is meant to have a form');
  const fresh = createFreshProfile();
  await seedProfile(page, { ...fresh, front: { ...fresh.front, day: form.unlock + 1 } });
  await openCase(page, 'forearm');
  const empty = await boardBox(page);

  await placeCell(page, 'forearm', 'phago', 0);
  await placeCell(page, 'forearm', 'phago', 1);
  const close = onScreen(page, 'cell-close');
  if (await close.count() > 0) await close.click();
  expect(await boardBox(page), 'with cells in place').toEqual(empty);
  return { empty, form, panel: onScreen(page, 'cell-panel'), chip: onScreen(page, 'cell-chip-0') };
}

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  const size = `${String(width)}x${String(height)}`;

  test(`tapping cells open and closed never moves the board at ${size}`, async ({ page }) => {
    const { empty, panel } = await openGrowableFight(page, width, height);
    const ring = onScreen(page, 'chosen-cell');
    const energy = onScreen(page, 'energy');

    await tapSpot(page, 'forearm', 0);
    await expect(ring).toHaveAttribute('data-spot', '0');
    await expect(panel).toBeFocused();
    expect(await boardBox(page), 'with a cell open').toEqual(empty);
    await expectPanelHoldsItsWords(page);

    // Another cell goes straight to it, and the same one again closes it.
    await tapSpot(page, 'forearm', 1);
    await expect(ring).toHaveAttribute('data-spot', '1');
    await tapSpot(page, 'forearm', 1);
    await expect(panel).toHaveCount(0);

    // An empty junction closes it too, and buys nothing.
    const before = await energy.textContent();
    await tapSpot(page, 'forearm', 0);
    await expect(panel).toBeVisible();
    await tapSpot(page, 'forearm', 2);
    await expect(panel).toHaveCount(0);
    await expect(onScreen(page, 'cell-chip-2')).toHaveCount(0);
    await expect(energy).toHaveText(before ?? '');
    expect(await boardBox(page), 'with it closed').toEqual(empty);
  });

  test(`a keyboard opens, grows and reabsorbs a cell, and the board stays put at ${size}`, async ({ page }) => {
    const { empty, form, panel, chip } = await openGrowableFight(page, width, height);

    // In through the chip, back out to it, and somewhere sensible once it is gone.
    await chip.focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(chip).toBeFocused();

    await page.keyboard.press('Enter');
    await onScreen(page, 'mature').click();
    await expect(onScreen(page, 'cell-open')).toHaveText(form.name);
    await expect(panel).toBeFocused();
    expect(await boardBox(page), 'with a cell grown').toEqual(empty);
    await expectPanelHoldsItsWords(page);

    await onScreen(page, 'reabsorb').focus();
    await page.keyboard.press('Enter');
    await expect(chip).toHaveCount(0);
    await expect(onScreen(page, 'cell-chip-1')).toBeFocused();
    await page.keyboard.press('Enter');
    await onScreen(page, 'reabsorb').focus();
    await page.keyboard.press('Enter');
    await expect(onScreen(page, 'dock-card-phago')).toBeFocused();
    expect(await boardBox(page), 'with every cell gone').toEqual(empty);
  });
}

// A test for each, because the browsers on CI draw in software and five boards' worth is too slow for one.
for (const kind of DEFENDER_ORDER) {
  const form = maturedFormOf(kind);
  if (form === null) continue;

  test(`${form.name} is named in full on a narrow phone, beside everything else to press`, async ({ page }) => {
    const phone = { width: 320, height: 667 };
    await page.setViewportSize(phone);
    const fresh = createFreshProfile();
    const day = 1 + Math.max(DEFENDERS[kind].unlock, form.unlock);
    await seedProfile(page, { ...fresh, front: { ...fresh.front, day } });
    await openCase(page, 'forearm');
    await placeCell(page, 'forearm', kind, 0);

    // A slow board can take a second tap to place a cell, and that tap opens it.
    const chip = onScreen(page, 'cell-chip-0');
    if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
    const name = onScreen(page, 'mature').locator('.cell-growth-name');
    await expect(name).toHaveText(form.name);

    // Measured together, because the sheet may still be rising. A pixel either way is rounding.
    const past = await name.evaluate((label) => {
      const edge = label.closest('button')?.getBoundingClientRect();
      if (edge === undefined) throw new Error('the name is not on a button');
      const text = label.getBoundingClientRect();
      return Math.max(
        label.scrollWidth - label.clientWidth,
        edge.left - text.left, text.right - edge.right, edge.top - text.top, text.bottom - edge.bottom,
      );
    });
    expect(past).toBeLessThanOrEqual(1);
    await expectPanelHoldsItsWords(page);

    for (const id of ['reabsorb', 'mature', 'start-wave', 'speed']) {
      const box = await onScreen(page, id).boundingBox();
      if (box === null) throw new Error(`${id} has no layout box`);
      // To the nearest pixel: engines place a box on fractions of one.
      expect(Math.round(box.x), id).toBeGreaterThanOrEqual(0);
      expect(Math.round(box.x + box.width), id).toBeLessThanOrEqual(phone.width);
      expect(Math.round(box.y + box.height), id).toBeLessThanOrEqual(phone.height);
    }
  });
}
