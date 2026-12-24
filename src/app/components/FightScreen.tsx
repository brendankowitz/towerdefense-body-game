import { IonContent, IonPage } from '@ionic/react';
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import {
  breakFever, placeDefender, refusalOf, selectDefender, startWave, takeNap, toggleSpeed, towerAt,
} from '@game/commands';
import { CASE_BY_ID, caseHasRule, ruleLabels } from '@game/content/cases';
import { MUTATIONS } from '@game/content/mutations';
import { TWISTS } from '@game/content/twists';
import { heatMultiplier } from '@game/score';
import { INFLAMMATION_PER_PIP } from '@game/content/rules';
import type { GameLoop } from '@game/loop';
import { sumOf } from '@game/systems/effects';
import type { CaseId, MutationId, SimState } from '@game/types';
import type { BoardRenderer } from '@render/BoardRenderer';
import { MuteButton } from '@app/audio/MuteButton';
import { useFightAudio } from '@app/audio/useFightAudio';
import { useGameLoop } from '@app/state/useGameLoop';
import { useHud } from '@app/state/useHud';
import { usePortraits } from '@app/state/usePortraits';
import { isCountHigh } from '@app/tips/allergyTips';
import { SpotRing } from '@app/tips/SpotRing';
import { TipBar } from '@app/tips/TipBar';
import type { Tip } from '@app/tips/tips';
import { useTips } from '@app/tips/useTips';
import { BoardCanvas } from './BoardCanvas';
import { ChosenCell } from './ChosenCell';
import { DefenderDock } from './DefenderDock';
import { EnergyPill } from './EnergyPill';
import { HeatGauge } from './HeatGauge';
import { PlacedCells } from './PlacedCells';
import { TissuePips } from './TissuePips';
import '../fight.css';

/** Long enough to read, and gone before the next tap is worth trying. */
const NAP_WAIT_SHOWN_MS = 1200;

/** What the strip of tips says while a cell is open. */
const BACK_TO_THE_BOARD: Tip = {
  text: 'This cell is open. Tap anywhere else on the board to go back.', target: { on: 'board' },
};

/** Does something to the fight and shows it straight away. */
export type Run = (mutate: () => void) => void;

interface FightScreenProps {
  /** Never replaced: another fight is another instance of this, under a key of its own. */
  readonly loop: GameLoop;
  readonly caseId: CaseId;
  /** This screen's own address. Ionic keeps a page it has left, and one that is not on screen is silent. */
  readonly path: string;
  /** Whether this is the very first fight, which teaches how to play. */
  readonly firstFight: boolean;
  /** Mutations in effect from the first wave. */
  readonly kept: readonly MutationId[];
  /** Where they came from. */
  readonly keptLabel: string;
  /** Shows what the kills have scored so far, for a fight that is played for a score. */
  readonly scored?: boolean;
  /** Null while there is no leaving. */
  readonly onLeave: (() => void) | null;
  /** What stands over the board once a wave is over. What a result means is for whoever set the fight. */
  readonly sheet: (run: Run) => ReactNode;
}

/** The board and everything around it, for whatever the fight is part of. */
export function FightScreen({ loop, caseId, path, firstFight, kept, keptLabel, scored = false, onLeave, sheet }: FightScreenProps) {
  usePortraits();
  const rendererRef = useRef<BoardRenderer | null>(null);
  /**
   * Which placed cell is open for reabsorbing or growing. It lives here rather than inside
   * PlacedCells so that tapping the cell on the board opens it too — that is the gesture a
   * player reaches for first, and it did nothing while the row owned its own selection.
   */
  const [chosenSpot, setChosenSpot] = useState<number | null>(null);
  /** Seconds until a cell can nap again, for a moment after a tap that came too soon. */
  const [napWait, setNapWait] = useState<number | null>(null);
  useEffect(() => {
    if (napWait === null) return;
    const timer = setTimeout(() => { setNapWait(null); }, NAP_WAIT_SHOWN_MS);
    return () => { clearTimeout(timer); };
  }, [napWait]);

  const hud = useHud(loop);
  const buildPhase = hud.phase === 'build' || hud.phase === 'built';
  const chosen = chosenSpot === null ? null : towerAt(loop.state, chosenSpot);
  // Whatever ends the build closes the cell with it, or it would be open again at the next one.
  if (chosenSpot !== null && !buildPhase) setChosenSpot(null);

  const { guided, active: tipsOn, tip: nextTip, watch, skip } = useTips(firstFight, loop.state);
  // An open cell covers the dock the tips point at, so the way back is the only thing to say.
  const tip = nextTip !== null && chosen !== null ? BACK_TO_THE_BOARD : nextTip;

  // Dev-only: dynamically imported so the panel and tuning.ts's export machinery are absent
  // from a production build (spec §4.1). `import.meta.env.DEV` is a compile-time constant Vite
  // replaces with `false` in production, which Rollup then tree-shakes this whole branch on.
  const [TuningPanel, setTuningPanel] = useState<ComponentType<{ readonly loop: GameLoop }> | null>(null);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let cancelled = false;
    void import('@app/dev/TuningPanel').then((module) => {
      if (!cancelled) setTuningPanel(() => module.TuningPanel);
    });
    return () => { cancelled = true; };
  }, []);

  const onRendererReady = useCallback((renderer: BoardRenderer | null) => {
    rendererRef.current = renderer;
  }, []);

  const { pathname } = useLocation();
  const { hear, muted, toggleMuted } = useFightAudio(pathname === path);

  const onFrame = useCallback((state: SimState, elapsedSeconds: number) => {
    rendererRef.current?.draw(state, elapsedSeconds);
    hear(state, elapsedSeconds);
    watch(state);
  }, [hear, watch]);

  useGameLoop(loop, onFrame);

  /**
   * Every command publishes straight away. The 10 Hz throttle governs the simulation's own
   * changes; a tap the player made should never read back up to 100 ms late.
   */
  const run = (mutate: () => void): void => {
    mutate();
    loop.publish();
  };

  const twist = loop.state.twist === null ? null : TWISTS[loop.state.twist];
  const refusal = hud.selected === null ? null : refusalOf(loop.state, hud.selected);
  const definition = CASE_BY_ID[caseId];
  const region = definition.region.split(' · ')[0] ?? definition.region;
  // Said when it is both possible and worth something: a fever that can be broken, and a count
  // more than half way to its next pip. Every kill moves the snapshot, so this is never behind.
  const allergic = caseHasRule(definition, 'allergy');
  const isAboutToOverreact = allergic && hud.feverPayout > 0 && isCountHigh(loop.state);

  const modifier = (allergic || hud.phase === 'wave') && (
    <span className="mono board-modifier" data-testid="board-modifier" data-count={String(allergic)}>
      {hud.phase === 'wave' && <span className="modifier-dot pulse" />}
      {/* An allergy shows its count, between waves too, because the count is carried over them. */}
      {allergic
        ? `INFLAMED ${String(loop.state.inflammation)}/${String(INFLAMMATION_PER_PIP)}`
        : ruleLabels(definition).toUpperCase()}
    </span>
  );

  return (
    <IonPage>
      <IonContent fullscreen scrollY={false}>
        <div className="fight">
          <header className="fight-header">
            <div className="fight-title">
              <span className="mono fight-region" data-testid="fight-region">
                {`${region} · ${ruleLabels(definition).toUpperCase()}`}
              </span>
              <span className="fight-wave" data-testid="fight-wave">
                {`Wave ${String(hud.waveIndex + 1)} of ${String(hud.waveCount)}`}
              </span>
            </div>
            {/* Read off the state rather than the snapshot. Whatever costs tissue changes something the
                snapshot does publish — a leak or the temperature — so this is never left behind. */}
            <EnergyPill
              energy={hud.energy}
              reservesSpent={loop.state.heat?.reservesSpent ?? 0}
              tissuePrice={sumOf(loop.state.heat, (effects) => effects.tissuePrice)}
            />
            <MuteButton muted={muted} onToggle={toggleMuted} />
            {hud.result === null && onLeave !== null && (
              // Hidden rather than disabled once a result is on screen: the sheet is the only way off the
              // page from there, never a second, cheaper door beside it.
              <button
                type="button"
                className="icon-button"
                aria-label="Leave the region"
                data-testid="leave"
                onClick={onLeave}
              >
                <span className="pause-bar" />
                <span className="pause-bar" />
              </button>
            )}
          </header>

          <TissuePips tissue={hud.tissue} regrown={loop.state.heat?.tissueRegrown ?? 0} />
          {hud.temperature !== null && (
            <HeatGauge temperature={hud.temperature} relief={hud.phase === 'wave' && hud.feverSeconds > 0} />
          )}

          <div className="board" data-guided={String(guided)}>
            <BoardCanvas
              caseId={caseId}
              onRendererReady={onRendererReady}
              onSpotTap={(spot) => {
                if (buildPhase && towerAt(loop.state, spot) !== null) {
                  setChosenSpot((open) => (open === spot ? null : spot));
                  return;
                }
                // The tap that puts a cell away only does that, so nothing is bought by accident.
                if (chosen !== null) {
                  setChosenSpot(null);
                  return;
                }
                // Only a cell that has napped this wave has any wait to say.
                const wait = towerAt(loop.state, spot)?.nap ?? 0;
                setNapWait(wait > 0 ? wait : null);
                run(() => { if (!takeNap(loop.state, spot)) placeDefender(loop.state, spot); });
              }}
              onMiss={() => { setChosenSpot(null); }}
            />
            {chosen !== null && <ChosenCell state={loop.state} tower={chosen} />}
            {tip?.target.on === 'spot' && <SpotRing caseId={caseId} spot={tip.target.spot} />}
            {tipsOn && <TipBar tip={tip} onSkip={skip}>{tip?.target.on === 'count' && modifier}</TipBar>}
            {tip === null && (
              <span className="mono board-hint" data-testid="board-hint">
                {chosen !== null ? 'TAP ELSEWHERE TO CLOSE'
                  : buildPhase
                  ? refusal === 'full' ? `${String(twist?.cells)} CELLS IS ALL TODAY`
                    : hud.selected === null || refusal !== null ? 'PICK A CELL BELOW' : 'TAP A JUNCTION TO PLACE'
                  : napWait !== null ? `NAPS AGAIN IN ${String(Math.ceil(napWait))}`
                  : isAboutToOverreact ? 'BREAK FEVER TO CALM'
                  : hud.napReady ? 'TAP A CELL TO NAP'
                  : hud.enemyCount > 0 ? `${String(hud.enemyCount)} IN THE VESSEL` : 'INCOMING'}
              </span>
            )}
            {tip === null && modifier}
          </div>

          <footer className="fight-footer">
            {kept.length > 0 && (
              <span className="fight-kept" data-testid="fight-kept">
                <span className="mono">{keptLabel}</span>
                <span className="fight-kept-names">
                  {[...(twist === null ? [] : [twist.name]), ...kept.map((id) => MUTATIONS[id].name)].join(' · ')}
                </span>
                {scored && loop.state.heat !== null && (
                  <span
                    className="mono fight-points" data-testid="points" role="img"
                    aria-label={`Score ${loop.state.heat.points.toLocaleString()}${hud.phase === 'wave' ? `, kills count ${String(heatMultiplier(loop.state.heat.temperature))} times` : ''}`}
                  >
                    {hud.phase === 'wave' && (
                      <span data-times={heatMultiplier(loop.state.heat.temperature)}>
                        {`×${String(heatMultiplier(loop.state.heat.temperature))}`}
                      </span>
                    )}
                    {loop.state.heat.points.toLocaleString()}
                  </span>
                )}
              </span>
            )}
            <PlacedCells loop={loop} chosenSpot={chosenSpot} onChoose={setChosenSpot}>
              <div className="dock-row">
                <DefenderDock
                  energy={hud.energy}
                  selected={hud.selected}
                  daysElapsed={loop.state.day - 1}
                  buildPhase={buildPhase}
                  refusalOf={twist === null ? undefined : (kind) => refusalOf(loop.state, kind)}
                  pointedAt={tip?.target.on === 'card' ? tip.target.kind : null}
                  onSelect={(kind) => { run(() => { selectDefender(loop.state, kind); }); }}
                />
              </div>
            </PlacedCells>
            <div className="action-row">
              {hud.phase === 'wave' ? (
                // The one decision a wave asks for takes the one big button, under the same thumb. Keyed so
                // it is a new element, which is what lets `arm` in fight.css run on it.
                <button
                  key="break-fever"
                  type="button"
                  className="fight-primary"
                  data-testid="break-fever"
                  data-enabled={String(hud.feverPayout > 0)}
                  data-fever={String(hud.feverPayout > 0)}
                  data-tip={String(tip?.target.on === 'fever')}
                  onClick={() => { run(() => { breakFever(loop.state); }); }}
                >
                  {twist?.noBreaks === true ? 'This fever will not break'
                    : hud.breaksLeft === 0 ? 'No breaks left this wave'
                    : hud.feverPayout > 0 ? `Break the fever +${String(hud.feverPayout)}` : 'Kills raise the fever'}
                  {' '}
                  {hud.breaksLeft > 0 && (
                    <span className="mono fight-breaks" data-testid="breaks-left">{`${String(hud.breaksLeft)} left`}</span>
                  )}
                </button>
              ) : (
                <button
                  key="start-wave"
                  type="button"
                  className="fight-primary"
                  data-testid="start-wave"
                  data-enabled={String(buildPhase)}
                  data-tip={String(tip?.target.on === 'start')}
                  onClick={() => { run(() => { startWave(loop.state); }); }}
                >
                  {buildPhase ? `Start wave ${String(hud.waveIndex + 1)}` : 'Wave in progress'}
                </button>
              )}
              <button
                type="button"
                className="mono fight-speed"
                data-testid="speed"
                onClick={() => { run(() => { toggleSpeed(loop.state); }); }}
              >
                {hud.fast ? '2×' : '1×'}
              </button>
            </div>
          </footer>

          {sheet(run)}

          {TuningPanel !== null && <TuningPanel loop={loop} />}
        </div>
      </IonContent>
    </IonPage>
  );
}
