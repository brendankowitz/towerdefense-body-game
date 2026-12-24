import { useEffect, useState } from 'react';
import { IonPage } from '@ionic/react';
import { Redirect, useHistory } from 'react-router-dom';
import { advanceToNextWave, takeMutation } from '@game/commands';
import { CASE_BY_ID } from '@game/content/cases';
import { TWISTS } from '@game/content/twists';
import {
  dailyFight, dailyInput, dayAfter, dayKey, dayOn, recordOn, startTry, streakOn, waveMarks, winDaily, winOf,
  type DailyFight, type DailyRecord,
} from '@game/daily';
import { GameLoop } from '@game/loop';
import { scoreOf } from '@game/score';
import { createSimState } from '@game/state';
import type { SimState } from '@game/types';
import { FightScreen } from '@app/components/FightScreen';
import { blameFor, ResultSheet } from '@app/components/ResultSheet';
import { RiseSheet } from '@app/components/RiseSheet';
import { ShareButton, WaveMarks } from '@app/daily/DailyWin';
import { updateDaily, useDailyRecord } from '@app/daily/dailyStore';
import { useDailyOpen } from '@app/daily/useDailyOpen';
import { useToday } from '@app/daily/useToday';
import { useHud } from '@app/state/useHud';
import { useThermometer } from '@app/temperature';
import '../screens.css';
import '../daily/daily.css';

const PATH = '/daily/fight';

const lostSoFar = ({ losses }: SimState): number => losses.through + losses.overreaction + losses.burn;

interface TryProps {
  readonly fight: DailyFight;
  readonly onAgain: () => void;
}

/** One try. Mounted under a key of its own, so that another one starts from nothing. */
function Try({ fight, onAgain }: TryProps) {
  const history = useHistory();
  const { words } = useThermometer();
  const stored = useDailyRecord();
  const today = useToday();
  const [loop] = useState(() => new GameLoop(createSimState(dailyInput(fight))));
  const [lostByWave, setLostByWave] = useState<readonly number[]>([]);
  const hud = useHud(loop);

  const hasBegun = hud.phase !== 'build' || hud.waveIndex > 0;
  // As it happens rather than on the way out, so that closing the game does not give the try back.
  useEffect(() => { if (hasBegun) updateDaily((record) => startTry(record, fight.key)); }, [hasBegun, fight.key]);

  const isHeld = hud.result === 'wave' || hud.result === 'case';
  if (isHeld && lostByWave.length === hud.waveIndex) setLostByWave([...lostByWave, lostSoFar(loop.state)]);
  const isWon = hud.result === 'case' && lostByWave.length === hud.waveCount;
  useEffect(() => {
    if (isWon) updateDaily((record) => winDaily(record, fight.key, waveMarks(lostByWave), scoreOf(loop.state).total));
  }, [isWon, lostByWave, fight.key, loop]);

  // Held from the moment it is won: another tab can move the stored record on to the next day, and must not
  // take this result off the screen.
  const [bestBefore] = useState(() => (stored === null ? 0 : recordOn(stored, fight.key).best));
  const [winner, setWinner] = useState<DailyRecord | null>(null);
  if (isWon && winner === null && stored !== null) {
    const mine = recordOn(stored, fight.key);
    const { total } = scoreOf(loop.state);
    const kept = winDaily(mine, fight.key, waveMarks(lostByWave), total);
    setWinner(kept.lastWon === fight.key ? kept : winOf(mine, fight.key, waveMarks(lostByWave), total));
  }
  const record = winner ?? (stored === null ? null : recordOn(stored, fight.key));
  // Replaced for the reason `FightPage` gives: a page pushed over is kept, and the fight would play on in it.
  const leave = (): void => { history.replace('/daily'); };
  const blame = blameFor(loop.state.losses, words);
  // Every hint there is ends in breaking the fever.
  const hint = TWISTS[fight.twist].noBreaks === true ? null : blame.hint;

  return (
    <FightScreen
      loop={loop}
      caseId={fight.caseId}
      path={PATH}
      firstFight={false}
      kept={[fight.gift]}
      keptLabel="TODAY"
      scored
      onLeave={leave}
      sheet={(run) => {
        if (hud.result === null || record === null) return null;
        if (hud.result === 'wave') {
          return (
            <ResultSheet
              result="wave"
              waveIndex={hud.waveIndex}
              waveCount={hud.waveCount}
              kills={hud.waveKills}
              leaks={hud.waveLeaks}
              losses={loop.state.losses}
              {...(TWISTS[fight.twist].budget === undefined ? {} : { waveReward: 0 })}
              caseTitle={CASE_BY_ID[fight.caseId].title}
              lastStand={false}
              finalStand={false}
              vaccinated={false}
              offer={hud.offer}
              lesson="known"
              keepable={[]}
              kept={[]}
              onTake={(id) => { run(() => { if (takeMutation(loop.state, id)) advanceToNextWave(loop.state); }); }}
              onPrimary={() => { run(() => { advanceToNextWave(loop.state); }); }}
              onLeave={leave}
            />
          );
        }
        const won = winner !== null;
        const score = scoreOf(loop.state);
        const isBest = won && score.total > bestBefore;
        if (hud.result === 'case' && !won) return null;
        return (
          <RiseSheet>
            <div className="result-head">
              <span className="mono result-kicker daily-kicker" data-won={won} data-testid="result-kicker">
                {won
                  ? `DAILY ${String(fight.number)} WON`
                  : `DAILY ${String(fight.number)} · LOST ON WAVE ${String(hud.waveIndex + 1)}`}
              </span>
              <h2 className="result-title" data-testid="result-title">
                {won ? `${score.total.toLocaleString()} points` : blame.title}
              </h2>
              {won
                ? <WaveMarks waves={waveMarks(lostByWave)} />
                : blame.cause !== null && <p className="result-cause" data-testid="result-cause">{blame.cause}</p>}
              <p className="result-body">
                {won
                  ? `${bestBefore === 0 ? '' : isBest ? 'Your best today! ' : `Your best today is still ${bestBefore.toLocaleString()}. `}${today === fight.key
                    ? `Tomorrow: ${TWISTS[dailyFight(dayAfter(fight.key)).twist].name}.` : 'The next fight is already open.'}`
                  : hint ?? 'The same germs come in the same order. Try another way.'}
              </p>
            </div>
            {won && (
              <dl className="daily-sum" data-testid="daily-sum">
                <div><dt>Germs, worth more in a fever</dt><dd className="mono">{score.kills.toLocaleString()}</dd></div>
                <div><dt>Tissue kept</dt><dd className="mono">{score.tissue.toLocaleString()}</dd></div>
                <div><dt>Energy left</dt><dd className="mono">{score.energy.toLocaleString()}</dd></div>
              </dl>
            )}
            <div className="result-stats">
              <div className="result-stat">
                <span className="mono result-figure" data-testid="daily-tries">{String(record.tries)}</span>
                <span className="result-caption">{record.tries === 1 ? 'Try' : 'Tries'}</span>
              </div>
              <div className="result-stat">
                <span className="mono result-figure" data-testid="daily-streak">
                  {String(streakOn(record, fight.key))}
                </span>
                <span className="result-caption">In a row</span>
              </div>
            </div>
            <div className="result-actions">
              {won && <ShareButton fight={fight} record={record} />}
              <button
                type="button" className={won ? 'fight-secondary' : 'fight-primary'} data-testid="result-cta" onClick={onAgain}
              >
                {today !== fight.key ? 'Play the next one' : won ? 'Beat your score' : 'Try again'}
              </button>
              <button type="button" className="fight-secondary" data-testid="result-leave" onClick={leave}>
                {won ? 'Done' : 'Stop for now'}
              </button>
            </div>
          </RiseSheet>
        );
      }}
    />
  );
}

/** Shown once the record is known. */
function Tries({ stored }: { readonly stored: DailyRecord }) {
  const fightNow = (): DailyFight => dailyFight(dayOn(stored, dayKey(new Date())));
  // Read as each try begins: one begun before midnight is still about the day it began on, and the next is not.
  const [{ fight, attempt }, setTry] = useState(() => ({ fight: fightNow(), attempt: 0 }));
  return <Try key={attempt} fight={fight} onAgain={() => { setTry({ fight: fightNow(), attempt: attempt + 1 }); }} />;
}

export function DailyFightPage() {
  const open = useDailyOpen();
  const stored = useDailyRecord();
  if (open === false) return <Redirect to="/" />;
  if (open === null || stored === null) return <IonPage />;
  return <Tries stored={stored} />;
}
