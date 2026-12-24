import { useEffect, useRef } from 'react';
import { matureDefender, maturationAt, reabsorbDefender, reabsorbValue } from '@game/commands';
import { DEFENDER_BLURBS } from '@game/content/defenders';
import { maturedChanges, maturedFormOf } from '@game/content/maturation';
import { twistOf } from '@game/content/twists';
import type { GameLoop } from '@game/loop';
import type { DefenderKind, Tower } from '@game/types';
import { CellPortrait, cellColor } from './CellPortrait';
import { cellName } from './cellName';
import './CellPanel.css';

const PORTRAIT_SIZE = 32;

/**
 * The two sides of a growth, and the order they read in. Told apart by headings, not by colour.
 *
 * Which side a stat falls on is content's to say, not this file's: `maturedChanges` knows that a
 * longer mark is a gain and a longer pulse is not.
 */
const TRADE_SIDES: readonly { readonly gain: boolean; readonly heading: string }[] = [
  { gain: true, heading: 'Gains' },
  { gain: false, heading: 'Gives up' },
];

const TRADE_ID = 'cell-trade';

function Trade({ kind, testId }: { readonly kind: DefenderKind; readonly testId: string }) {
  const trade = maturedChanges(kind);
  return (
    <span className="cell-trade" id={TRADE_ID} data-testid={testId}>
      {TRADE_SIDES.map(({ gain, heading }) => {
        const changes = trade.filter((change) => change.gain === gain);
        if (changes.length === 0) return null;
        return (
          <span className="cell-trade-side" key={heading} data-gain={String(gain)}>
            <span className="cell-trade-heading">{heading}</span>
            {changes.map((change) => (
              <span key={change.field} className="cell-trade-item">
                <span>{change.label}</span>{' '}
                <span>{`${change.from} → ${change.to}`}</span>
              </span>
            ))}
          </span>
        );
      })}
    </span>
  );
}

interface CellPanelProps {
  readonly loop: GameLoop;
  readonly tower: Tower;
  readonly onClose: () => void;
}

/**
 * One placed cell, opened: what it is, taking it back, and growing it on.
 *
 * It lies over the row of chips and the dock at their own size, so opening it moves nothing. A matured
 * form is a trade, so both sides of it are read before the energy goes, and on the button that spends it.
 */
export function CellPanel({ loop, tower, onClose }: CellPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { state } = loop;
  const form = tower.matured ? null : maturedFormOf(tower.kind);
  const offer = maturationAt(state, tower.spotIndex);
  const { noTakeBacks, noGrowing } = twistOf(state);
  const refund = String(reabsorbValue(tower));
  const short = offer === null ? 0 : Math.max(0, Math.ceil(offer.cost - state.energy));

  // Growing the cell takes its own button away, so what has been grown is a reason to hold on to focus too.
  useEffect(() => { panelRef.current?.focus({ preventScroll: true }); }, [tower.spotIndex, tower.matured]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const run = (mutate: () => void): void => {
    mutate();
    loop.publish();
  };

  return (
    <div
      ref={panelRef}
      className="cell-panel"
      role="group"
      aria-label={cellName(tower)}
      tabIndex={-1}
      data-testid="cell-panel"
      style={{
        borderColor: cellColor(tower.kind),
        background: `color-mix(in oklch, ${cellColor(tower.kind)} 13%, var(--screen-paper))`,
      }}
    >
      <div className="cell-panel-head">
        <span className="cell-face" data-matured={String(tower.matured)}>
          <CellPortrait kind={tower.kind} size={PORTRAIT_SIZE} />
        </span>
        <span className="cell-panel-name" data-testid="cell-open">{cellName(tower)}</span>
        {noTakeBacks === true ? <span className="cell-growth-when" data-testid="stays">Here to stay</span> : <button
          type="button"
          className="cell-reabsorb"
          data-testid="reabsorb"
          aria-label={`Reabsorb this cell for ${refund} energy`}
          onClick={() => {
            run(() => { reabsorbDefender(state, tower.spotIndex); });
            onClose();
          }}
        >
          <span>Reabsorb</span>
          <span className="mono cell-refund">{`+${refund}`}</span>
        </button>}
        <button type="button" className="cell-close" aria-label="Close" data-testid="cell-close" onClick={onClose}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>

      {offer !== null && (
        <button
          type="button"
          className="cell-growth"
          data-testid="mature"
          disabled={short > 0}
          // Starts with the words on it, so that a player who says what they see presses it.
          aria-label={`${short > 0 ? '' : 'Grow: '}${offer.name}, ${String(offer.cost)} energy${short > 0 ? `, ${String(short)} short` : ''}`}
          aria-describedby={TRADE_ID}
          onClick={() => { run(() => { matureDefender(state, tower.spotIndex); }); }}
        >
          <span className="cell-growth-title">
            <span>{short > 0 ? '' : 'Grow: '}<span className="cell-growth-name">{offer.name}</span></span>
            <span className="mono cell-growth-cost">
              {`−${String(offer.cost)}`}
              {short > 0 && <span className="cell-short">{` · ${String(short)} short`}</span>}
            </span>
          </span>
          <Trade kind={tower.kind} testId="mature-trade" />
        </button>
      )}

      {offer === null && (
        <div className="cell-growth" data-testid="no-growth">
          {/* A form the season has not opened names its day, so a player can plan for it. The
              simulation counts days gone by, and the map counts from one. */}
          <span className="cell-growth-title">
            {form === null ? (
              <span>{tower.matured ? 'Grown as far as it goes.' : 'This cell does not grow.'}</span>
            ) : (
              <>
                <span className="cell-growth-name">{form.name}</span>
                <span className="cell-growth-when">{noGrowing === true ? 'Not today' : `Can grow from day ${String(form.unlock + 1)}`}</span>
              </>
            )}
          </span>
          {maturedFormOf(tower.kind) === null
            ? <span className="cell-growth-text">{DEFENDER_BLURBS[tower.kind].text}</span>
            : <Trade kind={tower.kind} testId={tower.matured ? 'grown-trade' : 'later-trade'} />}
        </div>
      )}
    </div>
  );
}
