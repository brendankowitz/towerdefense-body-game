import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { createServer, type Plugin } from 'vite';

/**
 * Saves the icons of the web version and of the iPhone app, drawn by `draw.ts` in a real browser. Run it with `npm run icons`
 * after the phagocyte changes, look at what it wrote, and commit it.
 */

/**
 * Pixi gives a curve its corners by how big it is modelled, and a cell is modelled for a board: at the
 * size of an icon its circles are polygons. So for this page alone, everything is modelled larger.
 */
const modelledLarge: Plugin = {
  name: 'modelled-large',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/render/art/stencils.ts')) return null;
    const large = code.replace(/export const UNIT = \d+;/, 'export const UNIT = 400;');
    if (large === code) throw new Error('stencils.ts no longer sets UNIT the way this expects');
    return large;
  },
};

/**
 * `cell` is the cell's size against its usual one. iOS only rounds the corners, so there it fills the
 * square. Android may cut a circle out of a maskable icon, so there it keeps to the middle.
 */
const APP_ICON = 'ios/App/App/Assets.xcassets/AppIcon.appiconset';
const STORE_ICON = `${APP_ICON}/AppIcon.png`;

const ICONS: readonly { file: string; pixels: number; cell: number; look: 'full' | 'dark' | 'tinted' }[] = [
  { file: 'public/apple-touch-icon.png', pixels: 180, cell: 1.16, look: 'full' },
  { file: 'public/icon-192.png', pixels: 192, cell: 1.16, look: 'full' },
  { file: 'public/icon-512.png', pixels: 512, cell: 1.16, look: 'full' },
  { file: 'public/icon-maskable-512.png', pixels: 512, cell: 0.96, look: 'full' },
  { file: STORE_ICON, pixels: 1024, cell: 1.16, look: 'full' },
  { file: `${APP_ICON}/AppIcon-dark.png`, pixels: 1024, cell: 1.16, look: 'dark' },
  { file: `${APP_ICON}/AppIcon-tinted.png`, pixels: 1024, cell: 1.16, look: 'tinted' },
];

const server = await createServer({
  plugins: [modelledLarge], server: { port: 0, host: '127.0.0.1' }, logLevel: 'error',
  // Apart from the dev server's own, which may be running and must not be given the larger cells.
  cacheDir: 'node_modules/.vite-icons',
});
await server.listen();
const address = server.httpServer?.address();
if (address === null || address === undefined || typeof address === 'string') throw new Error('No port to draw on');

const executablePath = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });

/** The App Store turns away an icon with an alpha channel, even an unused one. A screenshot has none. */
async function withoutAlpha(image: string, pixels: number): Promise<Buffer> {
  const sheet = await browser.newPage({ viewport: { width: pixels, height: pixels } });
  await sheet.setContent(`<style>body { margin: 0 } img { display: block }</style><img src="${image}">`);
  const saved = await sheet.screenshot();
  await sheet.close();
  return saved;
}

try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${String(address.port)}/tools/icon/index.html`);
  await page.waitForFunction('window.drawIcon !== undefined');
  for (const { file, pixels, cell, look } of ICONS) {
    const image: string = await page.evaluate(`window.drawIcon(${String(pixels)}, ${String(cell)}, '${look}')`);
    await writeFile(file, file === STORE_ICON ? await withoutAlpha(image, pixels) : Buffer.from(image.slice(image.indexOf(',') + 1), 'base64'));
  }
} finally {
  await browser.close();
  await server.close();
}
