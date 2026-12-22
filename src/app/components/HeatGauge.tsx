import { BODY_TEMPERATURE, FEVER_BREAK_FROM, FEVER_BURN_AT, FEVER_MAX } from '@game/content/rules';

const share = (temperature: number): number =>
  (temperature - BODY_TEMPERATURE) / (FEVER_MAX - BODY_TEMPERATURE);

/** How hot the body is, and where it starts to burn. The burn zone is always drawn, never sprung. */
export function HeatGauge({ temperature }: { readonly temperature: number }) {
  const burning = temperature >= FEVER_BURN_AT;
  const level = burning ? 'burning' : temperature >= FEVER_BREAK_FROM ? 'fever' : 'rest';

  return (
    <div className="heat" data-testid="heat" data-level={level}>
      <span className="mono heat-figure" data-testid="heat-temperature">{`${temperature.toFixed(1)}°`}</span>
      <div className="heat-tube" aria-hidden="true">
        <div className="heat-burn" style={{ left: `${String(share(FEVER_BURN_AT) * 100)}%` }} />
        <div className="heat-fill" style={{ width: `${String(share(temperature) * 100)}%` }} />
      </div>
      <span className="mono heat-note" role="status">{burning ? 'BURNING TISSUE' : ''}</span>
    </div>
  );
}
