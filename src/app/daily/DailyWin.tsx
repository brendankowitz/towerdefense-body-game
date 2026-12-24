import { useState } from 'react';
import type { DailyFight, DailyRecord } from '@game/daily';
import { share, shareText, type Shared } from './share';

const SHARE_WORDS: Readonly<Record<Shared, string>> = {
  shared: 'Share result', copied: 'Copied', failed: 'Could not share',
};

/** How the winning try went, a wave to a square, in the shape it is shared in. */
export function WaveMarks({ record }: { readonly record: DailyRecord }) {
  const hurt = record.waves.filter((mark) => mark === 'hurt').length;
  const said = `${String(record.waves.length)} waves held, ${String(hurt)} of them with tissue lost`;
  return (
    <div className="daily-marks" role="img" aria-label={said} data-testid="daily-marks">
      {record.waves.map((mark, wave) => <span key={wave} data-mark={mark} />)}
    </div>
  );
}

export function ShareButton({ fight, record }: { readonly fight: DailyFight; readonly record: DailyRecord }) {
  const [done, setDone] = useState<Shared>('shared');
  return (
    <button
      type="button" className="primary daily-share" data-testid="daily-share"
      onClick={() => { void share(shareText(fight, record)).then(setDone); }}
    >
      {SHARE_WORDS[done]}
    </button>
  );
}
