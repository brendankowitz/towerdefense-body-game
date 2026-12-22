import { useSyncExternalStore } from 'react';
import { DEFENDER_ORDER } from '@game/content/defenders';
import type { DefenderKind } from '@game/types';
import { CELL_RAMPS } from '@render/art/palette';
import { onPortraits, portraitOffset, portraitStrip } from '@render/portraits';

/** The colour a cell is on the board, for whatever goes round its portrait. */
export function cellColor(kind: DefenderKind): string {
  return CELL_RAMPS[kind].base;
}

interface CellPortraitProps {
  readonly kind: DefenderKind;
  readonly size: number;
}

/**
 * The cell as it looks on the board. Always beside its name, so it is hidden from a screen reader.
 *
 * Until the board has printed the pictures it is a plain ball in the cell's own colours and of the
 * same size, so nothing on the dock moves when the face arrives.
 */
export function CellPortrait({ kind, size }: CellPortraitProps) {
  const strip = useSyncExternalStore(onPortraits, portraitStrip);
  const { lit, base, deep } = CELL_RAMPS[kind];
  return (
    <span
      className="cell-portrait"
      data-cell={kind}
      aria-hidden="true"
      style={{
        display: 'block', flex: 'none', width: `${String(size)}px`, height: `${String(size)}px`,
        backgroundRepeat: 'no-repeat',
        ...(strip === null
          ? {
            backgroundImage: `radial-gradient(circle at 50% 56%, ${lit}, ${base} 18%, ${deep} 34%, transparent 35%)`,
          }
          : {
            backgroundImage: `url(${strip})`,
            backgroundSize: `${String(DEFENDER_ORDER.length * 100)}% 100%`,
            backgroundPosition: `${String(portraitOffset(kind) * 100)}% 0`,
          }),
      }}
    />
  );
}
