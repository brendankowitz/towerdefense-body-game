import { BOARD_HEIGHT, BOARD_WIDTH } from '@game/content/rules';
import { boardStats } from '@game/systems/stats';
import type { SimState, Tower } from '@game/types';
import { CELL_RAMPS } from '@render/art/palette';
import './ChosenCell.css';

/** Clear of the cell's own art. */
const RING_RADIUS = 29;
/** Past the board's edge on every side, since the canvas is wider or taller than the board it fits. */
const BLEED = 2000;

const MASK_ID = 'chosen-cell-reach';

/**
 * Which cell is open, on the board: a ring round it, its reach left lit, and the rest dimmed.
 *
 * The viewBox is the board and `meet` is the same contain fit the canvas uses, so it lands on the cell
 * at every size. Touches go through it to the board.
 */
export function ChosenCell({ state, tower }: { readonly state: SimState; readonly tower: Tower }) {
  const { range } = boardStats(state, tower);
  const { x, y } = tower;
  const everywhere = { x: -BLEED, y: -BLEED, width: 2 * BLEED + BOARD_WIDTH, height: 2 * BLEED + BOARD_HEIGHT };
  return (
    <svg
      className="chosen-cell"
      viewBox={`0 0 ${String(BOARD_WIDTH)} ${String(BOARD_HEIGHT)}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      data-testid="chosen-cell"
      data-spot={tower.spotIndex}
    >
      <mask id={MASK_ID} maskUnits="userSpaceOnUse" {...everywhere}>
        <rect {...everywhere} fill="white" />
        <circle cx={x} cy={y} r={range} fill="black" />
      </mask>
      <rect className="chosen-dim" {...everywhere} mask={`url(#${MASK_ID})`} />
      <circle className="chosen-reach" cx={x} cy={y} r={range} stroke={CELL_RAMPS[tower.kind].lit} />
      <circle className="chosen-ring" cx={x} cy={y} r={RING_RADIUS} />
    </svg>
  );
}
