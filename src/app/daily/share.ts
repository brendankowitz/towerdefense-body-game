import { Capacitor } from '@capacitor/core';
import { CASE_BY_ID } from '@game/content/cases';
import { TWISTS } from '@game/content/twists';
import type { DailyFight, DailyRecord, WaveMark } from '@game/daily';

/** Where somebody without the app can play, which an installed app has no address of its own for. */
const HOME = 'https://brendankowitz.github.io/towerdefense-body-game/';

const SQUARE: Readonly<Record<WaveMark, string>> = { whole: '🟩', hurt: '🟨' };

/** A win, in words that give nothing away about how: which fight, the score, how many tries, and how each wave went. */
export function shareText(fight: DailyFight, record: DailyRecord): string {
  return [
    `Body Defense daily ${String(fight.number)}: ${TWISTS[fight.twist].name}`,
    `${CASE_BY_ID[fight.caseId].title}, ${record.best > 0 ? `${record.best.toLocaleString()} points, ` : ''}won on try ${String(record.tries)}`,
    record.waves.map((mark) => SQUARE[mark]).join(''),
    Capacitor.isNativePlatform() ? HOME : new URL(import.meta.env.BASE_URL, window.location.origin).href,
  ].join('\n');
}

export type Shared = 'shared' | 'copied' | 'failed';

/** Through the phone's own share sheet, or to the clipboard where there is none. */
export async function share(text: string): Promise<Shared> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (error) {
      // Closing the sheet is an answer, not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return 'shared';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
