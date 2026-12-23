import type { CSSProperties } from 'react';
import { CASE_REGIONS } from '@game/content/body';
import { heldRegionCount } from '@game/front';
import type { Profile } from '@game/progression';
import { PatientPortrait } from './PatientPortrait';
import { VaccineList } from './VaccineList';
import './RunEnding.css';

const CONFETTI_COLOURS = ['#ffd34d', '#ff8fa3', '#5fd9c8', '#b69cff', '#ff9d4d'] as const;

/** Thrown out to both sides from the middle. Placed by sum rather than chance, so every render agrees. */
const CONFETTI: readonly CSSProperties[] = Array.from({ length: 24 }, (_, piece) => ({
  background: CONFETTI_COLOURS[piece % CONFETTI_COLOURS.length],
  '--across': `${String(((piece * 37) % 100) - 50)}vw`,
  '--up': `${String(-90 - ((piece * 53) % 130))}px`,
  '--turn': `${String(((piece * 97) % 720) - 360)}deg`,
  animationDelay: `${String((piece % 6) * 70)}ms`,
}));

interface RunEndingProps {
  readonly won: boolean;
  readonly profile: Profile;
  readonly onNewBody: () => void;
}

/** How a body's story ends, and the one thing left to do. Never the day's choices: a finished run has none. */
export function RunEnding({ won, profile, onNewBody }: RunEndingProps) {
  return (
    <div className="run-ending" data-won={won}>
      {won && (
        <div className="confetti" aria-hidden="true">
          {CONFETTI.map((style, piece) => <span key={piece} style={style} />)}
        </div>
      )}
      <div className="run-ending-story">
        <div className="run-ending-patient">
          <PatientPortrait patient={profile.patient} size={120} mood={won ? 'cheering' : 'poorly'} />
        </div>
        <div className="run-ending-words" data-testid={won ? 'run-won' : 'run-lost'}>
          <h1 className="screen-heading-sm">{won ? 'The body holds every region' : 'The sickness reached the heart'}</h1>
          <p>{won ? 'The sickness has nowhere left to be' : 'This run is over'}</p>
        </div>
      </div>
      <dl className="run-ending-numbers">
        <div><dt>{profile.front.day === 1 ? 'Day' : 'Days'}</dt><dd className="mono">{String(profile.front.day)}</dd></div>
        <div><dt>Germs beaten</dt><dd className="mono">{String(profile.kills)}</dd></div>
        <div>
          <dt>Regions held</dt>
          <dd className="mono" data-testid="held-count">
            {`${String(heldRegionCount(profile.front))} / ${String(CASE_REGIONS.length)}`}
          </dd>
        </div>
      </dl>
      <VaccineList label="GOES WITH YOU" vaccines={profile.vaccines} />
      <button type="button" className="primary" data-testid="reset-run" onClick={onNewBody}>
        Start a new body
      </button>
    </div>
  );
}
