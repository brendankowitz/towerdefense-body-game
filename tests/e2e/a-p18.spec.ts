import { test } from '@playwright/test';
import { createFreshProfile } from '../../src/game/progression';
import { onScreen, seedProfile } from './helpers';

// Temporary: after a page's code failed, what makes WebKit ask for it again?
const BRIEF = /\/assets\/BriefPage-[^/]*\.js$/;
const CURES: Record<string, string> = {
  reload: 'location.reload()',
  reloadLater: 'setTimeout(() => location.reload(), 1500)',
  replace: 'location.replace(location.href)',
  query: 'location.replace(location.pathname + "?again=1")',
  fetchReload: `Promise.all([...document.querySelectorAll('link[rel=modulepreload]')].map((l) => fetch(l.href, { cache: 'reload' }))).then(() => location.reload())`,
  fetchCorsReload: `Promise.all([...document.querySelectorAll('link[rel=modulepreload]')].map((l) => fetch(l.href, { cache: 'reload', mode: 'cors', credentials: 'same-origin' }).then((r) => r.text()))).then(() => setTimeout(() => location.reload(), 300))`,
};
for (const [name, cure] of Object.entries(CURES)) {
  for (const how of ['abort', '404'] as const) {
    test(`p18 ${name} ${how}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'phone-webkit', 'WebKit only');
      const from = Date.now();
      const said: string[] = [];
      const note = (text: string): void => { said.push(`${String(Date.now() - from)} ${text}`); };
      const name_ = (url: string): string => url.split('/').pop() ?? '';
      page.on('request', (r) => { if (r.isNavigationRequest() || /Brief/.test(r.url())) note(`ask ${r.isNavigationRequest() ? 'NAV' : name_(r.url())}`); });
      page.on('requestfinished', (r) => { if (/Brief/.test(r.url())) note(`got ${name_(r.url())}`); });
      page.on('requestfailed', (r) => { note(`lost ${name_(r.url())} ${r.failure()?.errorText ?? ''}`); });
      page.on('pageerror', (e) => { note(`error ${e.message}`); });
      page.on('console', (m) => { note(`says ${m.text().slice(0, 160)}`); });
      const look = () => page.evaluate(() => ({
        text: document.body.innerText.slice(0, 80), url: location.href, tried: sessionStorage.getItem('bodydefense.reloaded'),
        entry: document.getElementById('entry-failed')?.hidden, root: document.getElementById('root')?.innerHTML.slice(0, 160),
      })).catch((e: unknown) => String(e));
      await seedProfile(page, createFreshProfile());
      let down = true;
      await page.route(BRIEF, (route) => (down ? (how === 'abort' ? route.abort() : route.fulfill({ status: 404, body: '' })) : route.continue()));
      await onScreen(page, 'pick-forearm').click();
      const noticed = await page.getByTestId('could-not-load').waitFor({ timeout: 6000 }).then(() => true, () => false);
      const before = await look();
      down = false;
      note('--- cure');
      await page.evaluate(cure).catch((e: unknown) => { note(String(e).slice(0, 80)); });
      const ok = await onScreen(page, 'brief-shield').waitFor({ timeout: 5000 }).then(() => true, () => false);
      console.log('P18', JSON.stringify({ name, how, noticed, before, ok, after: await look(), said }));
    });
  }
}
