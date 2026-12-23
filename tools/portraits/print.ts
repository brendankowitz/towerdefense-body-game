import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

/**
 * Saves the picture of every cell and germ that the screens outside the board show, drawn by `draw.ts`
 * in a real browser. Run it with `npm run portraits` after a character changes or joins, look at what it
 * wrote, and commit it.
 *
 * It used to be drawn on the player's own device when the game opened. On a slow phone that held up the
 * first tap on the map for most of a second.
 */
const SHEET = 'src/app/components/portraits.webp';

const server = await createServer({
  server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', cacheDir: 'node_modules/.vite-portraits',
});
await server.listen();
const address = server.httpServer?.address();
if (address === null || address === undefined || typeof address === 'string') throw new Error('No port to draw on');

const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${String(address.port)}/tools/portraits/index.html`);
  await page.waitForFunction('window.drawPortraits !== undefined');
  const image: string = await page.evaluate('window.drawPortraits()');
  if (!image.startsWith('data:image/webp')) throw new Error('This browser cannot write WebP');
  await writeFile(SHEET, Buffer.from(image.slice(image.indexOf(',') + 1), 'base64'));
} finally {
  await browser.close();
  await server.close();
}
