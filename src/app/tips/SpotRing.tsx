import { CASE_BY_ID } from '@game/content/cases';
import { BOARD_HEIGHT, BOARD_WIDTH } from '@game/content/rules';
import type { CaseId } from '@game/types';

/** Clear of the socket it goes round, and of the cell-sized art inside it. */
const RING_RADIUS = 27;

/**
 * A ring round one build spot. The viewBox is the board and `meet` is the same contain fit the canvas
 * uses, so it lands on the spot at every size. Touches go through it to the board.
 */
export function SpotRing({ caseId, spot }: { readonly caseId: CaseId; readonly spot: number }) {
  const at = CASE_BY_ID[caseId].spots[spot];
  if (at === undefined) return null;
  return (
    <svg
      className="tip-spot"
      viewBox={`0 0 ${String(BOARD_WIDTH)} ${String(BOARD_HEIGHT)}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      data-testid="tip-spot"
      data-spot={spot}
    >
      <circle cx={at[0]} cy={at[1]} r={RING_RADIUS} />
    </svg>
  );
}
