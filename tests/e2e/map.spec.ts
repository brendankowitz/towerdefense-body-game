import { expect, test, type Page } from '@playwright/test';
import type { Front } from '../../src/game/front';
import { IMMUNITY_MAX, OUTBREAK_INTERVAL } from '../../src/game/content/rules';
import { STRAIN_ROWS } from '../../src/game/content/vaccines';
import { dailyFight, dayAfter } from '../../src/game/daily';
import { SLEEP_CAP, createFreshProfile, sleep, type Profile } from '../../src/game/progression';
import { onScreen, screen, seedProfile, stopAt } from './helpers';

const FRESH = createFreshProfile();

/** Every vaccine, which is the most an ended run has to say. */
const VACCINES = STRAIN_ROWS.map((row) => row.key);

const PHONES = [
  { width: 375, height: 667 }, { width: 390, height: 844 }, { width: 402, height: 874 }, { width: 430, height: 932 },
] as const;

/** The body on its first day, holding, hard pressed, and at each of its two ends. */
const BODIES: Readonly<Record<string, Partial<Front>>> = {
  'on the first day': {},
  'part way through': { infected: ['throat', 'footR'], held: ['forearm', 'stomach'], siege: { stomach: 2 }, day: 5 },
  'hard pressed': {
    infected: ['lungL', 'lungR', 'throat', 'shoulderR', 'gut'],
    held: ['heart', 'forearm', 'handR', 'sinus', 'stomach', 'footL', 'footR'],
    siege: { heart: 2, handR: 1, sinus: 3, stomach: 2, footL: 1, footR: 2 },
    day: 12,
  },
  lost: { infected: ['heart', 'lungL', 'lungR', 'stomach', 'gut'], held: ['forearm'], lost: true, day: 9 },
  won: {
    infected: [], day: 20,
    held: ['sinus', 'throat', 'lungL', 'lungR', 'stomach', 'gut', 'forearm', 'handR', 'footL', 'footR'],
  },
};

/** A day whose rule has the widest name of them all, for the button that carries it. */
function widestDay(): string {
  for (let key = '2027-01-01'; ; key = dayAfter(key)) if (dailyFight(key).twist === 'stubbornFever') return key;
}

/** Under this a name has to be brought up to the eye. */
const READABLE = 12;
const MIN_TAP_TARGET = 44;

interface Drawn { readonly name: string; readonly kind: 'words' | 'region' | 'control'; readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** Everything on the map that must not sit on anything else, as it is really laid out. */
async function drawn(page: Page): Promise<readonly Drawn[]> {
  return page.locator('.ion-page:not(.ion-page-hidden) .map-field').evaluate((field) => {
    const kinds = {
      words: 'svg.body-map text, .map-legend span',
      region: 'svg.body-map circle[data-state]:not([data-state="link"])',
      control: '.map-season, .map-progress',
    } as const;
    return (['words', 'region', 'control'] as const).flatMap((kind) => (
      [...field.querySelectorAll(kinds[kind])]
        // A joint is a bend in a vessel, not a region.
        .filter((element) => Number(element.getAttribute('r') ?? 99) > 4)
        .map((element) => {
          const box = element.getBoundingClientRect();
          return {
            name: element.getAttribute('data-testid') ?? element.textContent, kind,
            x: box.x, y: box.y, w: box.width, h: box.height,
          };
        })
    ));
  });
}

/** How far into each other two things reach, with a circle treated as one and not as its box. */
function overlaps(a: Drawn, b: Drawn): boolean {
  if (a.kind === 'region' && b.kind === 'region') {
    return Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2) < (a.w + b.w) / 2;
  }
  if (a.kind === 'region' || b.kind === 'region') {
    const [circle, box] = a.kind === 'region' ? [a, b] : [b, a];
    const cx = circle.x + circle.w / 2;
    const cy = circle.y + circle.h / 2;
    const dx = cx - Math.max(box.x, Math.min(cx, box.x + box.w));
    const dy = cy - Math.max(box.y, Math.min(cy, box.y + box.h));
    return Math.hypot(dx, dy) < circle.w / 2;
  }
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

for (const phone of PHONES) {
  for (const [state, front] of Object.entries(BODIES)) {
    test(`the map can be read ${state} at ${String(phone.width)}x${String(phone.height)}`, async ({ page }) => {
      await page.setViewportSize(phone);
      await stopAt(page, widestDay());
      await seedProfile(page, { ...FRESH, vaccines: VACCINES, front: { ...FRESH.front, ...front } });
      await expect(onScreen(page, 'map-label-heart')).toBeVisible();
      await expect(onScreen(page, 'daily')).toBeVisible();
      const ended = front.lost === true || state === 'won';
      await expect(onScreen(page, 'vaccine-list')).toHaveCount(ended ? 1 : 0);

      const things = await drawn(page);
      const clashes = things.flatMap((a, i) => things.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => `${a.name} / ${b.name}`));
      expect(clashes).toEqual([]);
      for (const thing of things) {
        expect(thing.x, thing.name).toBeGreaterThanOrEqual(0);
        expect(thing.x + thing.w, thing.name).toBeLessThanOrEqual(phone.width);
      }

      const sizes = await page.locator('.ion-page:not(.ion-page-hidden) .map-label').evaluateAll((labels) => labels.map((label) => {
        const scale = (label as SVGTextElement).getScreenCTM()?.a ?? 0;
        return parseFloat(getComputedStyle(label).fontSize) * scale;
      }));
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(READABLE);

      const targets = await page.locator('.ion-page:not(.ion-page-hidden) circle[fill="transparent"]').evaluateAll(
        (circles) => circles.map((circle) => circle.getBoundingClientRect().width),
      );
      for (const width of targets) expect(width).toBeGreaterThanOrEqual(MIN_TAP_TARGET - 0.01);
    });
  }

  test(`two cases show without scrolling at ${String(phone.width)}x${String(phone.height)}`, async ({ page }) => {
    await page.setViewportSize(phone);
    await seedProfile(page, { ...FRESH, front: { ...FRESH.front, ...BODIES['hard pressed'] } });
    const list = onScreen(page, 'day-choices');
    await expect(list).toBeVisible();
    const hidden = await list.evaluate((element) => {
      const bottom = element.getBoundingClientRect().bottom;
      return [...element.children].slice(0, 2).filter((row) => row.getBoundingClientRect().bottom > bottom).length;
    });
    expect(hidden).toBe(0);
  });
}

/** A body that shrugs off nearly everything, on a seed where it goes on doing so for a while. */
function sleepyBody(day = 10): Profile {
  const immunity = { staph: IMMUNITY_MAX, film: IMMUNITY_MAX, virus: IMMUNITY_MAX };
  for (let rngState = 0; rngState < 500; rngState += 1) {
    const body: Profile = { ...FRESH, immunity, front: { ...FRESH.front, infected: [], day, rngState } };
    const { days } = sleep(body);
    // Short of the cap, so it is a case that ends it.
    if (days > OUTBREAK_INTERVAL * 3 && days < SLEEP_CAP) return body;
  }
  throw new Error('No seed keeps this body asleep for long');
}

test('one tap on Sleep passes every empty day, says how many, and moves nothing', async ({ page }) => {
  await page.setViewportSize(PHONES[0]);
  const body = sleepyBody();
  const { days, profile: after } = sleep(body);
  // Nothing on the map is bold in this font until the player has slept, so that is when its file is
  // first asked for. Kept back, so the line is measured in the font that stands in for it.
  await page.route(/dm-mono-latin-500/, () => undefined);
  await seedProfile(page, body);

  const layout = (): Promise<readonly number[]> => screen(page).evaluate(
    (shown) => ['.screen-header', '[data-testid="patient"]', '[data-testid="bank"]'].flatMap((selector) => {
      const box = shown.querySelector(selector)?.getBoundingClientRect();
      // Not the width: the name's box is as wide as the line above it, and its words stay put.
      return box === undefined ? [] : [box.x, box.y, box.height];
    }),
  );
  const day = onScreen(page, 'day');
  await expect(day).toHaveText(`DAY ${String(body.front.day)} · MORNING`);
  // The words sit half a pixel higher until their font has loaded.
  await page.evaluate(async () => { await document.fonts.ready; });
  const before = await layout();

  await onScreen(page, 'sleep').click();
  await expect(day).toHaveText(`DAY ${String(after.front.day)} · SLEPT ${String(days)} DAYS`);
  await expect(onScreen(page, 'day-choices')).toBeVisible();
  expect(await layout()).toEqual(before);
  await expect(day).toBeInViewport({ ratio: 1 });
});

for (const width of [320, 360, 375]) {
  test(`a long sleep late in a run ends before the bank at ${String(width)} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 667 });
    const body = { ...sleepyBody(110), bank: 2480 };
    const { days, profile: after } = sleep(body);
    expect([String(after.front.day).length, String(days).length]).toEqual([3, 2]);
    await seedProfile(page, body);
    await onScreen(page, 'sleep').click();
    await expect(onScreen(page, 'day')).toContainText('SLEPT');

    const [ends, starts] = await screen(page).evaluate((shown) => {
      const day = shown.querySelector('[data-testid="day"]');
      const pill = shown.querySelector('.energy-pill');
      if (day === null || pill === null) throw new Error('The header is missing');
      // The words themselves: a box that is squeezed is narrower than what spills out of it.
      const words = document.createRange();
      words.selectNodeContents(day);
      return [words.getBoundingClientRect().right, pill.getBoundingClientRect().left];
    });
    expect(ends).toBeLessThan(starts);
  });
}
