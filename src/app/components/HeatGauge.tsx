import { BODY_TEMPERATURE, FEVER_BREAK_FROM, FEVER_BURN_AT, FEVER_MAX } from '@game/content/rules';
import { useThermometer } from '@app/temperature';

const share = (temperature: number): number =>
  (temperature - BODY_TEMPERATURE) / (FEVER_MAX - BODY_TEMPERATURE);

interface HeatGaugeProps {
  readonly temperature: number;
  /** A fever was just broken and the germs are still slowed by it. */
  readonly relief: boolean;
}

/**
 * How hot the body is, and where it starts to burn. The burn zone is always drawn, never sprung.
 *
 * The gauge drops when a fever is broken, which on its own reads as the cells slowing down with it.
 * They do not until the germs speed up again, so it says so for that long.
 */
export function HeatGauge({ temperature, relief }: HeatGaugeProps) {
  const { reading } = useThermometer();
  const burning = temperature >= FEVER_BURN_AT;
  const level = burning ? 'burning' : temperature >= FEVER_BREAK_FROM ? 'fever' : 'rest';

  return (
    <div className="heat" data-testid="heat" data-level={level} data-relief={String(relief)}>
      <span className="mono heat-figure" data-testid="heat-temperature">{reading(temperature)}</span>
      <div className="heat-tube" aria-hidden="true">
        <div className="heat-burn" style={{ left: `${String(share(FEVER_BURN_AT) * 100)}%` }} />
        <div className="heat-fill" style={{ width: `${String(share(temperature) * 100)}%` }} />
      </div>
      <span className="mono heat-note" role="status">{burning ? 'BURNING TISSUE' : relief ? 'CELLS STILL FAST' : ''}</span>
    </div>
  );
}
