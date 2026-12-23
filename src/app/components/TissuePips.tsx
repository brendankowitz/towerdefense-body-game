import { useState } from 'react';
import { TISSUE_PIPS } from '@game/content/rules';
import { useRise } from '@app/state/useRise';

interface TissuePipsProps {
  readonly tissue: number;
  /** Tissue healed so far this case by breaking a fever. */
  readonly regrown?: number;
}

/**
 * Tissue as discrete lives, never a bar or a percentage: one pip greys per leak, so the
 * cost of letting something through stays countable at a glance.
 *
 * A pip that grows back lights up for a moment. Everything else on this row is a loss, and one
 * coming back in the middle of a fight is easily missed.
 */
export function TissuePips({ tissue, regrown = 0 }: TissuePipsProps) {
  const remaining = Math.max(0, Math.min(TISSUE_PIPS, tissue));
  const { by, nth } = useRise(regrown);
  // Which pips came back is settled when they do: tissue lost straight after must not hand the
  // light on to a pip that was there all along.
  const [healed, setHealed] = useState({ nth, from: 0, to: 0 });
  if (healed.nth !== nth) setHealed({ nth, from: remaining - by, to: remaining });

  return (
    <div className="pips">
      {Array.from({ length: TISSUE_PIPS }, (_, index) => {
        const isRegrown = index >= healed.from && index < healed.to;
        return (
          <span
            // Named after the healing, so the same pip growing back twice lights up twice.
            key={isRegrown ? `${String(index)}-${String(healed.nth)}` : index}
            data-testid="pip"
            data-lit={String(index < remaining)}
            data-regrown={isRegrown || undefined}
            className="pip"
          />
        );
      })}
      <span className="mono pips-label">
        {`TISSUE ${String(remaining)}/${String(TISSUE_PIPS)}`}
      </span>
    </div>
  );
}
