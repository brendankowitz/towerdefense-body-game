import { useEffect } from 'react';
import { portraitSheet } from '@render/portraits';

let printing = false;

/**
 * Has the portraits printed, once, by whichever page that shows them comes first. It loads the
 * renderer to do it, after that page is up, and the next fight then has it already.
 */
export function usePortraits(): void {
  useEffect(() => {
    if (printing || portraitSheet() !== null) return;
    printing = true;
    import('@render/figures/printPortraits')
      .then(({ printPortraits }) => printPortraits())
      // Without them a portrait stays a plain ball in the right colour, and the next page tries again.
      .catch(() => undefined)
      .finally(() => { printing = false; });
  }, []);
}
