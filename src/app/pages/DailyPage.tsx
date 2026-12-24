import { useEffect, useState } from 'react';
import { IonContent, IonPage } from '@ionic/react';
import { Redirect, useHistory } from 'react-router-dom';
import { CASE_BY_ID } from '@game/content/cases';
import { MUTATIONS } from '@game/content/mutations';
import { TWISTS } from '@game/content/twists';
import { dailyFight, dayAfter, dayOn, isWonOn, recordOn, streakOn } from '@game/daily';
import { ComingThrough, RuleCards } from '@app/components/CaseFacts';
import { CasePoster } from '@app/components/CasePoster';
import { CellPortrait } from '@app/components/CellPortrait';
import { ShareButton, WaveMarks } from '@app/daily/DailyWin';
import { useDailyRecord } from '@app/daily/dailyStore';
import { useDailyOpen } from '@app/daily/useDailyOpen';
import { untilTomorrow, useToday } from '@app/daily/useToday';
import { usePortraits } from '@app/state/usePortraits';
import { useThermometer } from '@app/temperature';
import '../screens.css';
import '../daily/daily.css';

const MINUTE = 60_000;

/** "5 h 12 min", rounded up so that it never says nothing is left. */
function useTimeLeft(isDayAhead: boolean): string {
  const [left, setLeft] = useState(() => untilTomorrow(new Date()));
  useEffect(() => {
    const timer = setInterval(() => { setLeft(untilTomorrow(new Date())); }, MINUTE / 4);
    return () => { clearInterval(timer); };
  }, []);
  const minutes = Math.ceil(left / MINUTE) + (isDayAhead ? 24 * 60 : 0);
  const hours = Math.floor(minutes / 60);
  return `${hours > 0 ? `${String(hours)} h ` : ''}${String(minutes % 60)} min`;
}

/** Today's fight: what it is, how it has gone, and the way in. */
export function DailyPage() {
  const history = useHistory();
  const calendar = useToday();
  const stored = useDailyRecord();
  const open = useDailyOpen();
  const today = stored === null ? calendar : dayOn(stored, calendar);
  const left = useTimeLeft(today !== calendar);
  const { words } = useThermometer();
  usePortraits();
  if (open === false) return <Redirect to="/" />;
  if (open === null || stored === null) return <IonPage />;

  const fight = dailyFight(today);
  const definition = CASE_BY_ID[fight.caseId];
  const twist = TWISTS[fight.twist];
  const gift = MUTATIONS[fight.gift];
  const record = recordOn(stored, today);
  const won = isWonOn(stored, today);
  // Gone once a later day has been tried: only the one record is kept.
  const hasResult = won && record.tries > 0;
  const streak = streakOn(stored, today);

  return (
    <IonPage>
      <IonContent fullscreen scrollY={false}>
        <div className="screen rise brief-screen daily-screen">
          <div className="screen-body">
            <div className="daily-head">
              <div className="screen-title">
                <span className="mono kicker" data-testid="daily-number">{`DAILY ${String(fight.number)}`}</span>
                <h2 className="screen-heading" data-testid="daily-twist">{twist.name}</h2>
                <p className="screen-lede">{twist.text}</p>
                <span className="daily-next" data-testid="daily-next">{won ? `Next: ${TWISTS[dailyFight(dayAfter(today)).twist].name}, in ${left}` : `Next one in ${left}`}</span>
              </div>
              <CasePoster definition={definition} size={72} beaten={won} />
            </div>

            <div className="daily-score" data-testid="daily-score" data-won={won}>
              {hasResult && <WaveMarks waves={record.waves} />}
              {record.best > 0 && <span className="mono daily-best" data-testid="daily-best">{`Best ${record.best.toLocaleString()}`}</span>}
              <span>
                {won
                  ? hasResult ? `Won on try ${String(record.tries)}` : 'Won'
                  : record.tries === 0 ? 'Not tried yet' : `Tries so far: ${String(record.tries)}`}
              </span>
              <span>{streak > 0 ? `${String(streak)} in a row` : 'Win to start a streak'}</span>
            </div>

            <p className="daily-how">
              A germ killed in a fever scores double, and triple once it burns. Tissue and energy you keep count too.
              Everyone has the same fight, and your own body is not at risk.
            </p>

            <section>
              <span className="mono kicker">YOURS TODAY</span>
              <div className="row row-stacked" data-testid="daily-gift">
                <CellPortrait kind={gift.kind} size={42} alive />
                <div className="row-text">
                  <span className="row-name">{gift.name}</span>
                  <span className="row-note">{words(gift.text)}</span>
                </div>
              </div>
            </section>

            <span className="mono kicker">{`WHERE: ${definition.title.toUpperCase()}`}</span>
            <RuleCards definition={definition} />
            <ComingThrough definition={definition} />
          </div>

          <footer className="screen-footer">
            {hasResult && <ShareButton fight={fight} record={record} />}
            <button
              type="button" className={hasResult ? 'secondary' : 'primary'} data-testid="daily-fight"
              onClick={() => { history.push('/daily/fight'); }}
            >
              {won ? record.best > 0 ? 'Beat your score' : 'Play for a score' : record.tries === 0 ? 'Fight' : 'Try again'}
            </button>
            <button type="button" className="secondary" onClick={() => { history.push('/'); }}>
              Back to the body
            </button>
          </footer>
        </div>
      </IonContent>
    </IonPage>
  );
}
