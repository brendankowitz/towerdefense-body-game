import { useRise } from '@app/state/useRise';

interface EnergyPillProps {
  readonly energy: number;
  /** Times this case that energy has been taken in place of tissue, and what each one costs. */
  readonly reservesSpent?: number;
  readonly tissuePrice?: number;
}

/**
 * The currency, and the only feedback a kill gets — kills are instant, so this number
 * ticking up is what the player reads. `--energy` tints the pill and fills the dot; it is
 * never a button fill.
 *
 * Going down is normally the player's own doing. When it pays for tissue it is not, so that one
 * says what it took.
 */
export function EnergyPill({ energy, reservesSpent = 0, tissuePrice = 0 }: EnergyPillProps) {
  const paid = useRise(reservesSpent);

  return (
    <div className="energy-pill">
      <span className="energy-dot" />
      <span className="mono energy-value" data-testid="energy">{String(energy)}</span>
      {paid.by > 0 && (
        <span key={paid.nth} className="mono energy-paid" data-testid="energy-paid">
          {`−${String(paid.by * tissuePrice)}`}
        </span>
      )}
    </div>
  );
}
