import { expect, type Locator, type Page } from '@playwright/test';
import { CASE_BY_ID } from '../../src/game/content/cases';
import { BOARD_HEIGHT, BOARD_WIDTH } from '../../src/game/content/rules';
import type { CaseId, DefenderKind, MutationId } from '../../src/game/types';
import type { Profile } from '../../src/game/progression';
import { STORAGE_KEY, encode } from '../../src/progress/ProgressRepository';

// Content is imported rather than restated so a tuning pass moves the suite with it. The
// imports are relative because Playwright's transpiler resolves the file system, not the
// `@game/*` aliases the application builds with.

/**
 * The one route that is actually on screen.
 *
 * `IonRouterOutlet` keeps every visited route mounted. The page being left keeps its box for
 * the length of the transition and is only marked `ion-page-invisible` — which is opacity, not
 * display, so Playwright still counts it visible. Excluding both marker classes leaves exactly
 * the settled page, and every locator is scoped through here so an assertion can never be
 * satisfied by a stale copy of a screen the player has already left.
 */
export function screen(page: Page): Locator {
  return page.locator('ion-router-outlet .ion-page:not(.ion-page-hidden):not(.ion-page-invisible)');
}

export function onScreen(page: Page, testId: string): Locator {
  return screen(page).getByTestId(testId);
}

/**
 * How long the first board a worker opens may take to appear. The first in a WebKit that has just
 * started took 5.2 s on CI, over Playwright's 5 s; every later one took 1.2 to 2.3 s. The runner has
 * no GPU, and half of that first wait is its first drawing of the board's art.
 */
const FIRST_BOARD_MS = 15_000;

/** A worker is one process with one browser, and a retry gets a new one, so this is per browser. */
let boardSeen = false;

/**
 * Opens a case and waits for the board to exist. Pixi's `Application.init` is async, so the
 * canvas is the first observable proof that the renderer got as far as mounting.
 */
export async function openCase(page: Page, caseId: CaseId): Promise<void> {
  await page.goto(`/play/${caseId}`);
  await expect(onScreen(page, 'board-canvas').locator('canvas'))
    .toBeAttached(boardSeen ? {} : { timeout: FIRST_BOARD_MS });
  boardSeen = true;
}

/**
 * World to screen, using the same CONTAIN fit as `fitViewport` — `Math.min`, letterboxed and
 * centred. Restated rather than imported: `src/render/viewport.ts` is the renderer's own copy
 * and this is the test's independent statement of the same contract. If the two ever diverge
 * every tap lands on empty tissue and this suite says so loudly.
 */
export async function tapWorld(page: Page, worldX: number, worldY: number): Promise<void> {
  const box = await onScreen(page, 'board-canvas').boundingBox();
  if (box === null) throw new Error('The board has no layout box');

  const scale = Math.min(box.width / BOARD_WIDTH, box.height / BOARD_HEIGHT);
  const offsetX = (box.width - BOARD_WIDTH * scale) / 2;
  const offsetY = (box.height - BOARD_HEIGHT * scale) / 2;

  await page.mouse.click(box.x + offsetX + worldX * scale, box.y + offsetY + worldY * scale);
}

export async function tapSpot(page: Page, caseId: CaseId, spotIndex: number): Promise<void> {
  const spot = CASE_BY_ID[caseId].spots[spotIndex];
  if (spot === undefined) throw new Error(`Case ${caseId} has no build spot ${String(spotIndex)}`);
  await tapWorld(page, spot[0], spot[1]);
}

/** Selects a dock card, tolerating the phagocyte already being selected on a fresh board. */
export async function chooseCell(page: Page, kind: DefenderKind): Promise<void> {
  // A slow board can take a second tap to place a cell, and that tap opens it over the dock.
  const close = onScreen(page, 'cell-close');
  if (await close.count() > 0) await close.click();
  const card = onScreen(page, `dock-card-${kind}`);
  await expect(card).toBeVisible();
  if ((await card.getAttribute('aria-pressed')) !== 'true') await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
}

/**
 * Places a cell and does not return until the board agrees it is there.
 *
 * The tap is retried rather than fired once because `BoardCanvas` ignores pointers until its
 * renderer has been committed to React state, and nothing in the DOM marks that moment. A
 * repeat tap on an occupied spot is refused by `placeDefender`, so retrying cannot overspend.
 */
export async function placeCell(
  page: Page, caseId: CaseId, kind: DefenderKind, spotIndex: number,
): Promise<void> {
  await chooseCell(page, kind);
  const chip = onScreen(page, `cell-chip-${String(spotIndex)}`);
  await expect(async () => {
    await tapSpot(page, caseId, spotIndex);
    await expect(chip).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 20_000 });
}

/** Asserts a wave is running: the start button has handed over to breaking the fever. */
export async function expectWaveRunning(page: Page): Promise<void> {
  await expect(onScreen(page, 'break-fever')).toBeVisible();
  await expect(onScreen(page, 'start-wave')).toHaveCount(0);
}

/** Takes the most wanted mutation on offer, or the first when none of them is wanted. */
export async function takeMutation(page: Page, wanted: readonly MutationId[]): Promise<void> {
  const cards = screen(page).locator('[data-testid^="mutation-"]');
  await expect(cards.first()).toBeVisible();
  const offered = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')));
  const pick = wanted.findIndex((id) => offered.includes(`mutation-${id}`));
  await (pick < 0 ? cards.first() : onScreen(page, `mutation-${String(wanted[pick])}`)).click();
}

/** Takes the first mutation on offer, which is what goes on to the next wave. */
export async function takeFirstMutation(page: Page): Promise<void> {
  await screen(page).locator('[data-testid^="mutation-"]').first().click();
}

/**
 * Writes a saved run the way the application would have, then loads the app against it.
 *
 * The save is written from an empty page on the same origin, so the app is loaded once. Loading it
 * twice in a row cut off the first load's requests, and on CI that now and then crashed WebKit's
 * network process: every request failed at once and the page stayed blank until the test gave up.
 */
export async function seedProfile(page: Page, profile: Profile): Promise<void> {
  const empty = '**/empty-page-for-seeding';
  await page.route(empty, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('/empty-page-for-seeding');
  await page.unroute(empty);
  await page.evaluate(
    ({ key, value }: { key: string; value: string }) => { window.localStorage.setItem(key, value); },
    { key: STORAGE_KEY, value: encode(profile) },
  );
  await page.goto('/');
  // Drawn before anything goes elsewhere, for the same reason.
  await expect(screen(page)).toBeVisible();
}

/**
 * Runs the game as fast as the machine can, for a test that needs a long fight behind it. Call it before
 * the app is opened. Nothing is drawn, and frames do not wait for the screen, which on CI refreshes
 * slowly. Each is a quarter of a second, the most the game takes at once. It plays the same fixed steps
 * either way. `playSlow` goes back to an ordinary pace, for a moment that has to be caught.
 */
export async function playFast(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const skip = (): void => undefined;
    for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
      context.prototype.drawElements = skip;
      context.prototype.drawArrays = skip;
    }
    WebGL2RenderingContext.prototype.drawElementsInstanced = skip;
    WebGL2RenderingContext.prototype.drawArraysInstanced = skip;

    let clock = 0;
    window.requestAnimationFrame = (callback) => {
      const slow = document.documentElement.dataset['pace'] === 'slow';
      return window.setTimeout(() => { clock += slow ? 16 : 250; callback(clock); }, slow ? 16 : 0);
    };
    window.cancelAnimationFrame = (handle) => { window.clearTimeout(handle); };
  });
}

export async function playSlow(page: Page): Promise<void> {
  await page.evaluate(() => { document.documentElement.dataset['pace'] = 'slow'; });
}

/**
 * Stops the calendar on the evening of a day, from the next page opened. Only the calendar: Playwright's
 * own clock takes the timers over as well, and `playFast` runs on those.
 */
export async function stopAt(page: Page, key: string): Promise<void> {
  await page.addInitScript((evening) => {
    const RealDate = Date;
    window.Date = new Proxy(RealDate, {
      construct: (target, given: unknown[]) => Reflect.construct(target, given.length === 0 ? [evening] : given) as Date,
      get: (target, name) => (name === 'now' ? () => new RealDate(evening).getTime() : Reflect.get(target, name) as unknown),
    });
  }, `${key}T18:00:00`);
}
