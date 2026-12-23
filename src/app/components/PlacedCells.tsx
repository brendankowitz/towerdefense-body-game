import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { isBuildPhase, towerAt } from '@game/commands';
import type { GameLoop } from '@game/loop';
import { useHud } from '@app/state/useHud';
import { CellPanel } from './CellPanel';
import { CellPortrait, cellColor } from './CellPortrait';
import { cellName } from './cellName';
import './PlacedCells.css';

const CHIP_PORTRAIT_SIZE = 24;

interface PlacedCellsProps {
  readonly loop: GameLoop;
  /** Which placed cell is open. Controlled by the page so a tap on the board reaches it too. */
  readonly chosenSpot: number | null;
  readonly onChoose: (spot: number | null) => void;
  /** The dock, which an opened cell takes the place of. */
  readonly children?: ReactNode;
}

/**
 * The cells already on the board, over the dock that buys more, and the panel for the one that is open.
 *
 * The chips are the way to a placed cell without touching the board, so they are how a keyboard or a
 * screen reader opens one. They and the panel are build-phase only: the simulation refuses to take a
 * cell back or grow one mid-wave.
 *
 * State is read straight off the loop rather than mirrored into React. Every command here moves energy,
 * and energy is in the HUD snapshot, so `useHud` re-renders this on the same tick as the change it caused.
 */
export function PlacedCells({ loop, chosenSpot, onChoose, children }: PlacedCellsProps) {
  const hud = useHud(loop);
  const coveredRef = useRef<HTMLDivElement>(null);

  const building = isBuildPhase(hud);
  const { towers } = loop.state;
  const chosen = !building || chosenSpot === null ? null : towerAt(loop.state, chosenSpot);
  const openSpot = chosen === null ? null : chosen.spotIndex;
  const onClose = useCallback(() => { onChoose(null); }, [onChoose]);

  // A closed panel hands focus back to its cell's chip, or to another's if the cell is gone, or to the dock.
  useEffect(() => {
    const covered = coveredRef.current;
    if (openSpot === null || covered === null) return;
    return () => {
      if (covered.inert || document.activeElement !== document.body) return;
      const next = covered.querySelector<HTMLElement>(`[data-spot='${String(openSpot)}']`)
        ?? covered.querySelector<HTMLElement>('.cell-chip')
        ?? covered.querySelector<HTMLElement>("[aria-pressed='true']")
        ?? covered.querySelector<HTMLElement>('button:enabled');
      next?.focus({ preventScroll: true });
    };
  }, [openSpot]);

  return (
    <div className="cells">
      {/* Behind the panel, so out of reach of everything until it closes. */}
      <div className="cells-covered" ref={coveredRef} inert={chosen !== null}>
        {building && (
          <div className="cells-row" data-testid="placed-cells">
            <span className="mono cells-label">CELLS IN PLACE</span>
            {towers.length === 0 && <span className="mono cells-empty">NONE YET</span>}
            {towers.map((tower) => {
              const color = cellColor(tower.kind);
              const on = tower.spotIndex === openSpot;
              return (
                <button
                  key={tower.spotIndex}
                  type="button"
                  className="cell-chip"
                  data-testid={`cell-chip-${String(tower.spotIndex)}`}
                  data-spot={tower.spotIndex}
                  aria-pressed={on}
                  style={{
                    borderColor: on ? color : 'transparent',
                    background: on ? `color-mix(in oklch, ${color} 14%, transparent)` : 'var(--surface)',
                  }}
                  onClick={() => { onChoose(on ? null : tower.spotIndex); }}
                >
                  <span className="cell-face" data-matured={String(tower.matured)}>
                    <CellPortrait kind={tower.kind} size={CHIP_PORTRAIT_SIZE} />
                  </span>
                  <span className="cell-name">{cellName(tower)}</span>
                </button>
              );
            })}
          </div>
        )}
        {children}
      </div>
      {chosen !== null && <CellPanel loop={loop} tower={chosen} onClose={onClose} />}
    </div>
  );
}
