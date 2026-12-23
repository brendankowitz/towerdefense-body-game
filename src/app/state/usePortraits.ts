import { useEffect } from 'react';
import { portraitSheet, publishPortraits } from '@render/portraits';
import sheet from '../components/portraits.webp';

let fetching = false;

/** Unpacked before it is shown, or everybody would be blank for a moment between the plain ball and the face. */
async function fetchPortraits(): Promise<void> {
  const picture = new Image();
  picture.src = sheet;
  await picture.decode();
  publishPortraits(sheet);
}

/** Has the portraits fetched, once, by whichever page that shows them comes first. */
export function usePortraits(): void {
  useEffect(() => {
    if (fetching || portraitSheet() !== null) return;
    fetching = true;
    fetchPortraits()
      // Without them a portrait stays a plain ball in the right colour, and the next page tries again.
      .catch(() => undefined)
      .finally(() => { fetching = false; });
  }, []);
}
