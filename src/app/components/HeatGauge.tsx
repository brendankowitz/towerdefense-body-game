import { BODY_TEMPERATURE, FEVER_BREAK_FROM, FEVER_BURN_AT, FEVER_MAX } from '@game/content/rules';
import { useThermometer } from '@app/temperature';
import './HeatGauge.css';

const share = (temperature: number): number =>
  (temperature - BODY_TEMPERATURE) / (FEVER_MAX - BODY_TEMPERATURE);

const along = (temperature: number): string => `${String(share(temperature) * 100)}%`;

/** Every half degree short of the burn zone, with the whole ones longer. */
const TICKS = Array.from({ length: Math.ceil((FEVER_BURN_AT - BODY_TEMPERATURE) * 2) - 1 }, (_, i) => ({
  at: BODY_TEMPERATURE + (i + 1) / 2,
  whole: i % 2 === 1,
}));

const LETTER = { celsius: 'C', fahrenheit: 'F' } as const;

interface HeatGaugeProps {
  readonly temperature: number;
  /** A fever was just broken and the germs are still slowed by it. */
  readonly relief: boolean;
}

/**
 * How hot the body is, as a thermometer lying down: a bulb, a glass tube, and marks where a fever can
 * first be broken and where it starts to burn. Both marks are always there, never sprung.
 *
 * The red drops when a fever is broken, which on its own reads as the cells slowing down with it.
 * They do not until the germs speed up again, so it says so for that long. What it says lies on the
 * tube rather than after it, or the tube would change length whenever there was something to say.
 *
 * A tap on the number reads it in the other unit.
 */
export function HeatGauge({ temperature, relief }: HeatGaugeProps) {
  const { reading, unit, switchUnit } = useThermometer();
  const burning = temperature >= FEVER_BURN_AT;
  const level = burning ? 'burning' : temperature >= FEVER_BREAK_FROM ? 'fever' : 'rest';

  return (
    <div className="heat" data-testid="heat" data-level={level} data-relief={String(relief)}>
      <button
        type="button"
        className="heat-figure"
        data-testid="heat-unit"
        aria-label={`${reading(temperature)}${LETTER[unit]}, switch to ${unit === 'celsius' ? 'Fahrenheit' : 'Celsius'}`}
        onClick={switchUnit}
      >
        <span className="heat-reading">
          <span data-testid="heat-temperature">{reading(temperature)}</span>
          <span className="heat-letter">{LETTER[unit]}</span>
        </span>
      </button>
      <div className="heat-glass">
        <span className="heat-bulb" aria-hidden="true" />
        <div className="heat-tube" aria-hidden="true">
          <div className="heat-burn" style={{ left: along(FEVER_BURN_AT) }} />
          <div className="heat-fill" style={{ width: along(temperature) }} />
          {TICKS.map(({ at, whole }) => (
            <span key={at} className="heat-tick" data-whole={whole} style={{ left: along(at) }} />
          ))}
        </div>
        <span className="heat-break" aria-hidden="true" style={{ left: along(FEVER_BREAK_FROM) }} />
        <svg className="heat-flame" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8.6 1 C9 4 13 5.8 13 10 A5 5 0 0 1 3 10 C3 7.8 4.2 6.4 5.2 5.4 C5.4 6.8 6 7.4 6.8 7.6 C6.4 5 7 2.6 8.6 1 Z" />
        </svg>
        <span className="mono heat-note" role="status">{burning ? 'BURNING TISSUE' : relief ? 'CELLS STILL FAST' : ''}</span>
      </div>
    </div>
  );
}
