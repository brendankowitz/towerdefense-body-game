import { useEffect } from 'react';
import { portraitSheet } from '@render/portraits';

let printing = false;

/**
 * Has the portraits printed for a page that can be reached before any board has opened. It loads the
 * renderer to do it, so it is for a page whose next step is a fight, which needs the renderer anyway.
 */
export function usePortraits(): void {
  useEffect(() => {
    if (printing || portraitSheet() !== null) return;
    printing = true;
    import('@render/figures/printPortraits')
      .then(({ printWithoutBoard }) => printWithoutBoard())
      // Without them a portrait stays a plain ball in the right colour, and the board will try again.
      .catch(() => undefined)
      .finally(() => { printing = false; });
  }, []);
}
