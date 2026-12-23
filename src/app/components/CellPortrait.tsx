import { useId, useSyncExternalStore } from 'react';
import type { DefenderKind, PathogenKind } from '@game/types';
import { CELL_RAMPS, GERM_RAMPS, type Ramp } from '@render/art/palette';
import {
  CAST, PORTRAIT_POSES, onPortraits, portraitOffset, portraitSheet, type Character,
} from '@render/portraits';
import './portrait.css';

/** The colour a cell is on the board, for whatever goes round its portrait. */
export function cellColor(kind: DefenderKind): string {
  return CELL_RAMPS[kind].base;
}

interface PortraitProps<Kind> {
  readonly kind: Kind;
  readonly size: number;
  /** Blinks and looks about. For a page that is read, not for a fight, where it would distract. */
  readonly alive?: boolean;
  /** Beaten for good, and seeing stars: a germ there is a vaccine for. It does not look about. */
  readonly dizzy?: boolean;
}

/** Any number from a string, the same each time: enough to keep a list from blinking all at once. */
function scatter(text: string): number {
  let n = 0;
  for (const letter of text) n = (n * 31 + letter.charCodeAt(0)) % 997;
  return n / 997;
}

/**
 * A character as it looks on the board. Always beside its name, so it is hidden from a screen reader.
 *
 * Until the pictures are printed it is a plain ball in the character's own colours and of the same
 * size, so nothing moves when the face arrives.
 */
function Portrait({ kind, size, alive = false, dizzy = false, ramp }: PortraitProps<Character> & { readonly ramp: Ramp }) {
  const sheet = useSyncExternalStore(onPortraits, portraitSheet);
  const own = scatter(useId() + kind);
  const { lit, base, deep } = ramp;
  return (
    <span
      className={`cell-portrait${alive && !dizzy && sheet !== null ? ' portrait-alive' : ''}`}
      data-character={kind}
      aria-hidden="true"
      style={{
        display: 'block', flex: 'none', width: `${String(size)}px`, height: `${String(size)}px`,
        backgroundRepeat: 'no-repeat',
        ...(sheet === null
          ? {
            backgroundImage: `radial-gradient(circle at 50% 56%, ${lit}, ${base} 18%, ${deep} 34%, transparent 35%)`,
          }
          : {
            backgroundImage: `url(${sheet})`,
            backgroundSize: `${String(CAST.length * 100)}% ${String(PORTRAIT_POSES.length * 100)}%`,
            backgroundPosition: `${String(portraitOffset(kind) * 100)}% ${dizzy ? '100%' : '0'}`,
          }),
        // Started somewhere in the middle, each at its own pace.
        ...(alive ? { animationDuration: `${(6 + own * 3).toFixed(2)}s, 2.8s`, animationDelay: `${(-own * 9).toFixed(2)}s` } : {}),
      }}
    />
  );
}

export function CellPortrait(props: PortraitProps<DefenderKind>) {
  return <Portrait {...props} ramp={CELL_RAMPS[props.kind]} />;
}

export function GermPortrait(props: PortraitProps<PathogenKind>) {
  return <Portrait {...props} ramp={GERM_RAMPS[props.kind]} />;
}
