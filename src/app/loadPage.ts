import type { ComponentType } from 'react';

/** Set while a reload is being tried, so a second failure in a row is shown and not reloaded again. */
const TRIED = 'bodydefense.reloaded';

/** What loading a page needs of the browser, so a test can stand in for it. */
export interface PageHost {
  readonly storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  readonly online: () => boolean;
  readonly reload: () => void;
}

/** The files the page itself asks for, which Vite and the browser both name in the head. */
function linkedFiles(): readonly string[] {
  return [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"], link[rel="stylesheet"]')]
    .map((link) => link.href);
}

/** What was there before any screen was asked for. It arrived, or this would not be running. */
const ENTRY_FILES: ReadonlySet<string> = new Set(linkedFiles());

/** Long enough for a slow connection, and short enough that Try again never looks dead. */
const FETCH_AGAIN_MS = 5000;

/**
 * Fetches the screens' files afresh and then reloads. The fetch is what makes the reload work in
 * WebKit: it remembers that a file failed and does not ask for it again, on a reload or at any other
 * address, until something else has fetched it past the cache.
 */
async function reloadAfresh(): Promise<void> {
  const files = linkedFiles().filter((file) => !ENTRY_FILES.has(file));
  await Promise.allSettled(files.map((file) => (
    fetch(file, { cache: 'reload', signal: AbortSignal.timeout(FETCH_AGAIN_MS) })
  )));
  window.location.reload();
}

export const BROWSER: PageHost = {
  // Reached through a function because reading `sessionStorage` at all throws where it is blocked.
  storage: () => window.sessionStorage,
  online: () => navigator.onLine,
  reload: () => { void reloadAfresh(); },
};

/** Whether a reload may be tried now, and notes that it was. Not where it could not be noted. */
function mayReload(host: PageHost): boolean {
  // Offline, a reload trades the game for the browser's own error page.
  if (!host.online()) return false;
  try {
    const storage = host.storage();
    if (storage.getItem(TRIED) !== null) return false;
    storage.setItem(TRIED, '1');
    // Read back: a store that drops what it is given would otherwise reload for ever.
    return storage.getItem(TRIED) !== null;
  } catch {
    return false;
  }
}

/**
 * Loads a page's code, and reloads the game once by itself when it does not come: the connection
 * dropped, or a deploy replaced the file this tab was going to ask for. A reload and not another
 * `import()`, because some browsers remember a failed import and a replaced file is gone for good.
 *
 * A second failure is thrown, for `CouldNotLoad` to show.
 */
export async function loadPage<P>(
  load: () => Promise<ComponentType<P>>, host: PageHost = BROWSER,
): Promise<{ default: ComponentType<P> }> {
  try {
    const page = await load();
    try {
      host.storage().removeItem(TRIED);
    } catch {
      // Nothing was noted either, so there is nothing to clear.
    }
    return { default: page };
  } catch (error) {
    if (!mayReload(host)) throw error;
    host.reload();
    // Never settles: the page is on its way out, and showing an error for that moment is a flash.
    return new Promise(() => undefined);
  }
}
