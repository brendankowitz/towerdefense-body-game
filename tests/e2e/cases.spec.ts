import { expect, test } from '@playwright/test';
import { CASE_REGIONS } from '../../src/game/content/body';
import { CASES, caseHasRule, ruleLabels } from '../../src/game/content/cases';
import { isLastStand, nodeOf } from '../../src/game/front';
import { createFreshProfile, type Profile } from '../../src/game/progression';
import type { CaseId } from '../../src/game/types';
import { expectWaveRunning, onScreen, openCase, placeCell, screen, seedProfile } from './helpers';

/**
 * Spec §13.1 — every case is playable, and progression opens them in order.
 *
 * Playable here means the mechanics of a run work in a real browser: the case loads, a cell
 * can be placed on its board, the wave starts and the simulation is running. Whether a
 * particular build survives a particular wave is balance, and belongs to `wave.spec.ts` and
 * nowhere else.
 */

/**
 * A seeded profile with `cleared` set and `hot` left as the fresh door — which is a fixed seed,
 * but not necessarily the case the previous test cleared — used to say nothing today rather than
 * fail to find one. The day's choices come from the front line now, not from clear order, so a
 * spec that wants a particular case playable has to put the sickness on that case's region
 * itself, not just mark earlier ones cleared.
 */
function profileWith(cleared: readonly CaseId[], hot?: CaseId): Profile {
  const fresh = createFreshProfile();
  return {
    ...fresh,
    cleared,
    front: {
      ...fresh.front,
      infected: hot === undefined ? [] : [nodeOf(hot)],
      held: cleared.map((id) => nodeOf(id)),
    },
  };
}

test('the map offers each case in turn as the ones before it are cleared', async ({ page }) => {
  const cleared: CaseId[] = [];
  for (const definition of CASES) {
    await seedProfile(page, profileWith(cleared, definition.id));
    await expect(screen(page).getByText(definition.title, { exact: true })).toBeVisible();

    await onScreen(page, `pick-${definition.id}`).click();
    await expect(page).toHaveURL(`/brief/${definition.id}`);
    await expect(screen(page).getByText(definition.region, { exact: true })).toBeVisible();

    // The last stand is defended, never held: `clearCase` keeps it out of `cleared`, so a fixture
    // that pushed it here would seed a run the game cannot produce — and the count below is the
    // one the map gets wrong when it is counted.
    if (!isLastStand(definition.id)) cleared.push(definition.id);
  }

  /**
   * Every region held reads as all ten of ten. Both sides are stated against `CASE_REGIONS`, the
   * list the screen's own denominator is the length of, rather than against `CASES` — written as
   * `CASES.length` on both sides this moved when the season gained an eleventh case and went on
   * passing while the map said "11 / 10".
   *
   * Holding all ten at once is the win, so this is also the run's ending. It used to assert a
   * **Sleep** button here, which is what the map really drew: a won run read as "All clear",
   * indefinitely, with nothing to say the run was over.
   */
  await seedProfile(page, profileWith(cleared));
  const held = String(CASE_REGIONS.length);
  await expect(onScreen(page, 'held-count')).toHaveText(`${held} / ${held}`);
  await expect(onScreen(page, 'run-won')).toContainText('The body holds every region');
  await expect(onScreen(page, 'sleep')).toHaveCount(0);
});

/**
 * Reported from review: the fight screen's own header icon left through every phase, including
 * over a result sheet, with a bare route push and nothing else. Leaving through it after the
 * first wave had started cost nothing — a free retry no unit test happened to exercise, because
 * every unit test that reached the header used it before starting a wave. A browser is what
 * proves the whole page, header included, agrees on the rule.
 */
test('leaving through the header after a wave has started still spends the day', async ({ page }) => {
  await seedProfile(page, profileWith([], 'forearm'));
  await onScreen(page, 'pick-forearm').click();
  await onScreen(page, 'get-in-there').click();
  await expect(onScreen(page, 'board-canvas').locator('canvas')).toBeAttached();

  await onScreen(page, 'start-wave').click();
  await expectWaveRunning(page);

  await onScreen(page, 'leave').click();
  await expect(page).toHaveURL('/');
  await expect(screen(page).getByText('DAY 2 · MORNING', { exact: true })).toBeVisible();
});

/**
 * Reported from re-review: the map stopped offering the day's choices once the run was lost, but
 * nothing at the route level asked the same question. A player whose body was gone could still
 * reach a fight through browser Back to a brief visited earlier, or by typing either URL directly.
 * Driven the way a player actually would — a fresh navigation to the URL, not a client-side push —
 * because that is exactly what typing a URL or restoring a bookmark does, and what the earlier
 * hole let through.
 */
test('a lost run cannot be reached by URL — the brief and the fight both send it back to the map', async ({ page }) => {
  const fresh = createFreshProfile();
  // `lost` is what makes this a lost run — the sickness merely reaching the core starts the last
  // stand rather than ending the run, so `infected` alone would not reproduce what this test
  // needs (see `front.ts`).
  const lost: Profile = { ...fresh, front: { ...fresh.front, infected: ['heart'], lost: true } };
  await seedProfile(page, lost);

  await page.goto('/play/forearm');
  await expect(page).toHaveURL('/');
  await expect(onScreen(page, 'run-lost')).toBeVisible();

  await page.goto('/brief/forearm');
  await expect(page).toHaveURL('/');
  await expect(onScreen(page, 'run-lost')).toBeVisible();
});

/**
 * The same guard, for the other ending. A won run has nothing on fire, so the only way into a
 * case is a stale URL — and a fight taken from there spends a day and lets the sickness step,
 * which would un-win a run the player had already finished.
 */
test('a won run cannot be reached by URL either', async ({ page }) => {
  const fresh = createFreshProfile();
  const won: Profile = {
    ...fresh,
    front: { ...fresh.front, infected: [], held: CASE_REGIONS.map((node) => node.id) },
  };
  await seedProfile(page, won);

  await page.goto('/play/forearm');
  await expect(page).toHaveURL('/');
  await expect(onScreen(page, 'run-won')).toBeVisible();

  await page.goto('/brief/forearm');
  await expect(page).toHaveURL('/');
  await expect(onScreen(page, 'run-won')).toBeVisible();
});

for (const definition of CASES) {
  test(`${definition.id}: a cell can be placed and its wave started`, async ({ page }) => {
    await seedProfile(page, profileWith([], definition.id));
    await openCase(page, definition.id);
    await expect(onScreen(page, 'energy')).toHaveText(String(definition.startingEnergy));
    await expect(onScreen(page, 'fight-wave'))
      .toHaveText(`Wave 1 of ${String(definition.waves.length)}`);

    await placeCell(page, definition.id, 'phago', 1);
    await expect(onScreen(page, 'start-wave')).toHaveText('Start wave 1');

    await onScreen(page, 'start-wave').click();
    await expectWaveRunning(page);
    await expect(onScreen(page, 'board-modifier'))
      .toContainText(caseHasRule(definition, 'allergy') ? 'INFLAMED 0/12' : ruleLabels(definition).toUpperCase());
    await expect(onScreen(page, 'board-hint'))
      .toContainText(caseHasRule(definition, 'allergy') ? 'TAP A CELL TO NAP' : /INCOMING|IN THE VESSEL/);

    // Every corner of the board is a build spot in some case, so its words stay off it altogether.
    const board = await onScreen(page, 'board-canvas').boundingBox();
    for (const words of ['board-hint', 'board-modifier']) {
      const box = await onScreen(page, words).boundingBox();
      if (board === null || box === null) throw new Error(`${words} or the board is not on screen`);
      expect(box.y, `${words} is over the board`).toBeGreaterThanOrEqual(board.y + board.height);
    }
  });
}

test('the address of a region that is not under attack leads to the map', async ({ page }) => {
  await seedProfile(page, profileWith(['forearm'], 'throat'));
  for (const address of ['/brief/forearm', '/play/forearm', '/play/heart']) {
    await page.goto(address);
    await expect(page).toHaveURL('/');
    await expect(onScreen(page, 'pick-throat')).toBeVisible();
  }
});
