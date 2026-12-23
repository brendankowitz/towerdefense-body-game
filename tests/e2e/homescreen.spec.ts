import { expect, test } from '@playwright/test';

/**
 * What a phone reads when the game is added to its Home Screen. No browser here can press that button,
 * so this holds what it depends on: every file it asks for is there and is what it says it is. A
 * missing file would not show, because a phone falls back to a plain letter for an icon.
 */
interface Manifest {
  readonly name: string;
  readonly display: string;
  readonly start_url: string;
  readonly icons: readonly { readonly src: string; readonly sizes: string }[];
}

/** A PNG's own width and height, which sit at a fixed place at its start. */
function sizeOf(png: Buffer): string {
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return `${String(png.readUInt32BE(16))}x${String(png.readUInt32BE(20))}`;
}

test('a Home Screen gets an icon, a name and a full screen, from any page', async ({ page, request }) => {
  await page.goto('/season');
  const linked = async (rel: string): Promise<string> =>
    page.locator(`link[rel="${rel}"]`).evaluate((link) => (link as HTMLLinkElement).href);

  const touchIcon = await request.get(await linked('apple-touch-icon'));
  expect(sizeOf(await touchIcon.body())).toBe('180x180');

  const manifestUrl = await linked('manifest');
  const manifest = await (await request.get(manifestUrl)).json() as Manifest;
  expect(manifest.name).toBe(await page.title());
  expect(manifest.display).toBe('standalone');
  // Whichever page it was added from, it opens on the map.
  expect(new URL(manifest.start_url, manifestUrl).pathname).toBe('/');
  for (const { src, sizes } of manifest.icons) {
    const icon = await request.get(new URL(src, manifestUrl).href);
    expect(sizeOf(await icon.body())).toBe(sizes);
  }
});
