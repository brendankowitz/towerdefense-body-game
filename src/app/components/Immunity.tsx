import type { StrainRow, VaccineRow } from '@game/progression';
import { GermPortrait } from './CellPortrait';
import { RuleSymbol } from './RuleSymbol';

interface ImmunityProps {
  readonly rows: readonly StrainRow[];
  readonly vaccines: readonly VaccineRow[];
  readonly day: number;
  readonly kills: number;
  readonly regionsHeld: number;
  readonly onSeasonClick: () => void;
  readonly onResetClick: () => void;
}

/** One strain: what its vaccine does, and how much of it is learned. */
function StrainCard({ row }: { readonly row: StrainRow }) {
  return (
    <div className="strain-card" data-testid={`strain-${row.key}`} data-held={String(row.held)}>
      {/* The germ itself, dizzy once there is a vaccine for it. The card says so too, in words. */}
      <GermPortrait kind={row.key} size={52} alive dizzy={row.held} />
      <div className="row-text">
        <span className="row-name">{row.name}</span>
        <span className="row-note">{row.effect}</span>
      </div>
      <span className="mono strain-progress">{row.progress}</span>
    </div>
  );
}

/**
 * The immunity screen: the vaccines earned, which every later body starts with, and apart from them
 * what this body has learned of the rest and what clearing cases has brought it, which go when it does.
 */
export function Immunity({ rows, vaccines, day, kills, regionsHeld, onSeasonClick, onResetClick }: ImmunityProps) {
  const kept = rows.filter((row) => row.held);
  const learning = rows.filter((row) => !row.held);

  return (
    <div className="screen rise">
      <div className="screen-body">
        <div className="screen-title">
          <h2 className="screen-heading">Immunity</h2>
          <p className="screen-lede">
            {/* No count of clears: patients start with different amounts and learn at different rates,
                and each row already says how far along it is. */}
            Every case you clear teaches its strain. Learn all of a strain, and every body after this
            one starts with the vaccine.
          </p>
        </div>

        {kept.length > 0 && (
          <section data-testid="kept-for-good">
            <span className="mono kicker">{`KEPT FOR GOOD · ${String(kept.length)} of ${String(rows.length)}`}</span>
            {kept.map((row) => <StrainCard key={row.key} row={row} />)}
          </section>
        )}
        {learning.length > 0 && (
          <section data-testid="this-body">
            <span className="mono kicker">STILL LEARNING · FILL TO KEEP</span>
            {learning.map((row) => <StrainCard key={row.key} row={row} />)}
          </section>
        )}

        <section data-testid="from-clearing">
          <span className="mono kicker">CASES CLEARED · NOT KEPT</span>
          {vaccines.map((row) => (
            <div key={row.name} className="strain-card" data-testid="vaccine-row" data-held={String(row.held)}>
              <RuleSymbol rule={row.symbol} />
              <div className="row-text">
                <span className="row-name">{row.name}</span>
                <span className="row-note">{row.effect}</span>
              </div>
              <span className="mono strain-progress">{row.progress}</span>
            </div>
          ))}
        </section>

        <div className="stats-card">
          <span className="mono kicker">RUN SO FAR</span>
          <div className="stats">
            <div className="stat-tile">
              <span className="mono stat-value" data-testid="stat-days">{String(day)}</span>
              <span className="stat-label">Days</span>
            </div>
            <div className="stat-tile">
              <span className="mono stat-value" data-testid="stat-kills">{String(kills)}</span>
              <span className="stat-label">Germs</span>
            </div>
            <div className="stat-tile">
              <span className="mono stat-value" data-testid="stat-regions">{String(regionsHeld)}</span>
              <span className="stat-label">Regions</span>
            </div>
          </div>
        </div>
      </div>

      <footer className="screen-footer">
        <button type="button" className="ink" onClick={onSeasonClick}>
          The season so far
        </button>
        <button type="button" className="secondary" data-testid="reset-run" onClick={onResetClick}>
          Start a new body
        </button>
      </footer>
    </div>
  );
}
