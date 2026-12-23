import { STRAIN_NAME } from '@game/content/vaccines';
import { GERM_RAMPS } from '@render/art/palette';
import type { StrainId } from '@game/types';
import './VaccineList.css';

interface VaccineListProps {
  /** What having them means here: that they are coming along, or have come. */
  readonly label: string;
  readonly vaccines: readonly StrainId[];
}

/**
 * The vaccines earned for good, shown where one body ends and the next begins. Nothing at all while
 * there are none: an empty reward reads as a scolding.
 */
export function VaccineList({ label, vaccines }: VaccineListProps) {
  if (vaccines.length === 0) return null;
  return (
    <div className="vaccine-list" data-testid="vaccine-list">
      <span className="mono kicker">{label}</span>
      <ul>
        {vaccines.map((strain) => (
          <li key={strain} data-testid={`vaccine-${strain}`}>
            {/* The germ's own colour inside the ring that means held, the same mark the map uses. */}
            <span className="vaccine-list-dot" style={{ background: GERM_RAMPS[strain].base }} />
            {STRAIN_NAME[strain]}
          </li>
        ))}
      </ul>
    </div>
  );
}
