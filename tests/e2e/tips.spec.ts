import { expect, test, type Page } from '@playwright/test';
import { CASE_BY_ID } from '../../src/game/content/cases';
import { BOARD_WIDTH } from '../../src/game/content/rules';
import { createFreshProfile } from '../../src/game/progression';
import { underAttack } from '../../src/game/testing';
import { onScreen, openCase, placeCell, playFast, playSlow, seedProfile, takeFirstMutation } from './helpers';

// Every other spec starts as a player past the tips. These start as a new one.
test.use({ storageState: { cookies: [], origins: [] } });

const { spots } = CASE_BY_ID.forearm;

/** Taps where the glowing ring is, which only places a cell if the ring is on the spot. */
async function followRing(page: Page): Promise<void> {
  const ring = onScreen(page, 'tip-spot');
  const spot = Number(await ring.getAttribute('data-spot'));
  await expect(async () => {
    const box = await ring.locator('circle').boundingBox();
    if (box === null) throw new Error('The ring has no layout box');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(onScreen(page, `cell-chip-${String(spot)}`)).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 20_000 });
}

/** The words fit their strip, the strip is clear of the board, and everything to tap is on screen. */
async function expectClear(page: Page): Promise<void> {
  const tip = onScreen(page, 'tip');
  const [words, canvas, skip, start] = await Promise.all([
    tip.boundingBox(), onScreen(page, 'board-canvas').boundingBox(),
    onScreen(page, 'skip-tips').boundingBox(), page.locator('.action-row').last().boundingBox(),
  ]);
  if (words === null || canvas === null || skip === null || start === null) throw new Error('Something has no box');
  const size = page.viewportSize();
  if (size === null) throw new Error('No viewport');

  expect(Math.round(words.height)).toBeLessThanOrEqual(44);
  expect(Math.round(words.y)).toBeGreaterThanOrEqual(Math.round(canvas.y + canvas.height));
  expect(Math.round(skip.height)).toBeGreaterThanOrEqual(44);
  expect(Math.round(skip.x + skip.width)).toBeLessThanOrEqual(size.width);
  expect(Math.round(start.y + start.height)).toBeLessThanOrEqual(size.height);
  // Still big enough to hit: the narrowest phone draws the board at under full size already.
  expect(canvas.width / BOARD_WIDTH).toBeGreaterThan(0.8);
}

for (const [width, height] of [[390, 664], [320, 568]] as const) {
  test(`a new player is led through a first fight at ${String(width)}x${String(height)}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await playFast(page);
    await openCase(page, 'forearm');

    const tip = onScreen(page, 'tip');
    await expect(tip).toContainText('Tap the glowing spot');
    await expectClear(page);
    await followRing(page);

    await expect(tip).toContainText('Pick Tag');
    await expectClear(page);
    await onScreen(page, 'dock-card-anti').click();
    await expect(tip).toContainText('Place it');
    await followRing(page);

    await expect(tip).toContainText('start the wave');
    await expectClear(page);
    for (const spot of spots.keys()) {
      if (await onScreen(page, `cell-chip-${String(spot)}`).count() > 0) continue;
      if (Number(await onScreen(page, 'energy').innerText()) < 40) break;
      await placeCell(page, 'forearm', 'phago', spot);
    }

    for (let wave = 1; wave <= 2; wave += 1) {
      await onScreen(page, 'start-wave').click();
      await expect(onScreen(page, 'result-kicker')).toBeVisible({ timeout: 60_000 });
      await takeFirstMutation(page);
      // A germ was tagged in the first wave, so there is nothing left to say before a fever.
      await expect(tip).toHaveText('');
    }

    // The third wave is the first hot enough, and the moment has to be caught.
    await playSlow(page);
    await onScreen(page, 'start-wave').click();
    await expect(tip).toContainText('Break the fever', { timeout: 60_000 });
    await expectClear(page);
    await onScreen(page, 'break-fever').click();
    await expect(tip).toHaveCount(0);

    await page.reload();
    await expect(onScreen(page, 'board-hint')).toBeVisible();
    await expect(tip).toHaveCount(0);
  });
}

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`a first allergy says that killing is what costs at ${String(width)}x${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => { localStorage.setItem('body-defense:tips', 'seen'); });
    await playFast(page);
    await seedProfile(page, underAttack(createFreshProfile(), 'sinus'));
    await openCase(page, 'sinus');

    const tip = onScreen(page, 'tip');
    await expect(tip).toContainText('Pollen is harmless');
    await expectClear(page);
    // The board the case is about, which its opening energy buys.
    await placeCell(page, 'sinus', 'anti', 1);
    for (const spot of [0, 4]) await placeCell(page, 'sinus', 'phago', spot);

    // The first kills go by in a moment, and the moment has to be caught.
    await playSlow(page);
    await onScreen(page, 'start-wave').click();
    await expect(tip).toContainText('Each kill inflames you', { timeout: 60_000 });
    await expectClear(page);
    const [words, count, skip] = await Promise.all(
      ['tip', 'board-modifier', 'skip-tips'].map((id) => onScreen(page, id).boundingBox()),
    );
    if (!words || !count || !skip) throw new Error('Something has no box');
    expect(words.x + words.width).toBeLessThanOrEqual(count.x);
    expect(count.x + count.width).toBeLessThanOrEqual(skip.x);
  });
}

test('"Skip tips" ends them for good and leaves the board as it was', async ({ page }) => {
  await openCase(page, 'forearm');
  const board = await onScreen(page, 'board-canvas').boundingBox();
  await onScreen(page, 'skip-tips').click();
  await expect(onScreen(page, 'tip')).toHaveCount(0);
  await expect(onScreen(page, 'board-hint')).toHaveText('TAP A JUNCTION TO PLACE');
  expect(await onScreen(page, 'board-canvas').boundingBox()).toEqual(board);
  await page.reload();
  await expect(onScreen(page, 'board-hint')).toBeVisible();
  await expect(onScreen(page, 'tip')).toHaveCount(0);
});

for (const [locale, rest] of [['en-US', '98.6°'], ['en-GB', '37.0°']] as const) {
  test.describe(`a phone set to ${locale}`, () => {
    test.use({ locale });
    test(`reads a body at rest as ${rest}`, async ({ page }) => {
      await openCase(page, 'forearm');
      await expect(onScreen(page, 'heat-temperature')).toHaveText(rest);
    });
  });
}

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  test(`a tap on the temperature switches its unit for good at ${String(width)}x${String(height)}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    // Nothing here is about what is drawn, and drawing is slow on CI.
    await playFast(page);
    await openCase(page, 'forearm');
    const reading = onScreen(page, 'heat-temperature');
    const button = onScreen(page, 'heat-unit');
    const tube = page.locator('.heat-tube').last();
    const first = await reading.textContent();
    const other = first === '37.0°' ? '98.6°' : '37.0°';
    const tubeBefore = await tube.boundingBox();

    // Where a finger lands: 44 px of it is the number's, and the first line of the board is the board's.
    const canvas = await onScreen(page, 'board-canvas').boundingBox();
    const box = await button.boundingBox();
    if (canvas === null || box === null) throw new Error('Something has no box');
    // One call for every row, because a call for each is too slow for CI.
    const lands = await page.evaluate(({ x, from, to }) => {
      const at = (y: number) => {
        const hit = document.elementFromPoint(x, y);
        // The button before anything named inside it, because a tap on its words is a tap on it.
        return (hit?.closest('button') ?? hit?.closest('[data-testid]'))?.getAttribute('data-testid') ?? null;
      };
      let tall = 0;
      for (let y = from; y < to; y += 1) if (at(y) === 'heat-unit') tall += 1;
      return { tall, board: at(to + 1) };
    }, { x: box.x + box.width / 2, from: Math.floor(box.y) - 40, to: canvas.y });
    expect(lands.tall).toBeGreaterThanOrEqual(43);
    expect(lands.board).toBe('board-canvas');

    // The hottest a body gets, in the wider unit, still takes one line and stops short of the tube.
    const hottest = await button.evaluate((figure) => {
      const degrees = figure.querySelector('[data-testid="heat-temperature"]')?.firstChild;
      const line = degrees?.parentElement?.parentElement;
      if (!degrees || !line) throw new Error('The number is not where it was');
      const now = degrees.nodeValue;
      degrees.nodeValue = '107.2°';
      const lines = line.getClientRects().length;
      const { right } = line.getBoundingClientRect();
      degrees.nodeValue = now;
      return { lines, over: right - figure.getBoundingClientRect().right };
    });
    expect(hottest.lines).toBe(1);
    expect(hottest.over).toBeLessThanOrEqual(0);

    await button.click();
    await expect(reading).toHaveText(other);
    expect(await tube.boundingBox()).toEqual(tubeBefore);

    await page.reload();
    await expect(reading).toHaveText(other);
  });
}
