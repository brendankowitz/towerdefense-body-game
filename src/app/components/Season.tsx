import { CASE_BY_ID } from '@game/content/cases';
import type { SeasonRow } from '@game/progression';
import { CasePoster } from './CasePoster';

interface SeasonProps {
  readonly day: number;
  readonly season: readonly SeasonRow[];
  readonly onImmunityClick: () => void;
  readonly onMapClick: () => void;
}

/** The run so far as a short timeline: the ground won, in the order it was won, down to today. */
export function Season({ day, season, onImmunityClick, onMapClick }: SeasonProps) {
  return (
    <div className="screen rise">
      <div className="screen-body">
        <div className="screen-title">
          <span className="mono kicker">{`SEASON · DAY ${String(day)}`}</span>
          <h2 className="screen-heading">What&apos;s happened</h2>
        </div>

        {season.length === 0 ? (
          <p className="screen-lede">Nothing yet. All is quiet.</p>
        ) : (
          <ol className="season-line">
            {season.map((row) => (
              <li key={row.id} className="season-row" data-testid="season-row" data-state={row.state}>
                <span className="season-face">
                  <CasePoster definition={CASE_BY_ID[row.id]} size={40} beaten={row.state === 'done'} />
                </span>
                <div className="row-text">
                  <span className="row-name">{row.name}</span>
                  <span className="row-note">{row.region}</span>
                </div>
                <span className="season-status">{row.status}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <footer className="screen-footer">
        <button type="button" className="pale" onClick={onImmunityClick}>
          Immunity
        </button>
        <button type="button" className="ink" onClick={onMapClick}>
          Back to the body
        </button>
      </footer>
    </div>
  );
}
