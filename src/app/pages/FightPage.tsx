import { IonContent, IonPage } from '@ionic/react';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { Redirect, useHistory, useLocation, useParams } from 'react-router-dom';
import {
  advanceToNextWave, breakFever, placeDefender, selectDefender, startWave, takeMutation, takeNap, toggleSpeed, towerAt,
} from '@game/commands';
import { CASES, CASE_BY_ID, caseHasRule, ruleLabels } from '@game/content/cases';
import { MUTATIONS } from '@game/content/mutations';
import { INFLAMMATION_PER_PIP } from '@game/content/rules';
import { isFinalStand, isLastStand } from '@game/front';
import { GameLoop } from '@game/loop';
import { blocksAmnesia, germToughness, keepOffer, lessonOf, type Profile } from '@game/progression';
import { mixSeed } from '@game/rng';
import { createSimState } from '@game/state';
import { sumOf } from '@game/systems/effects';
import type { CaseId, SimState } from '@game/types';
import type { BoardRenderer } from '@render/BoardRenderer';
import { MuteButton } from '@app/audio/MuteButton';
import { useFightAudio } from '@app/audio/useFightAudio';
import { BoardCanvas } from '@app/components/BoardCanvas';
import { ChosenCell } from '@app/components/ChosenCell';
import { DefenderDock } from '@app/components/DefenderDock';
import { PlacedCells } from '@app/components/PlacedCells';
import { EnergyPill } from '@app/components/EnergyPill';
import { HeatGauge } from '@app/components/HeatGauge';
import type { KeepChoice } from '@app/components/KeepPicks';
import { ResultSheet } from '@app/components/ResultSheet';
import { TissuePips } from '@app/components/TissuePips';
import { useProfile } from '@app/state/ProfileProvider';
import { usePortraits } from '@app/state/usePortraits';
import { useGameLoop } from '@app/state/useGameLoop';
import { useHud } from '@app/state/useHud';
import { isCountHigh } from '@app/tips/allergyTips';
import { SpotRing } from '@app/tips/SpotRing';
import { TipBar } from '@app/tips/TipBar';
import type { Tip } from '@app/tips/tips';
import { useTips } from '@app/tips/useTips';
import '../fight.css';

/** Long enough to read, and gone before the next tap is worth trying. */
const NAP_WAIT_SHOWN_MS = 1200;

/** What the strip of tips says while a cell is open. */
const BACK_TO_THE_BOARD: Tip = {
  text: 'This cell is open. Tap anywhere else on the board to go back.', target: { on: 'board' },
};

function isCaseId(value: string): value is CaseId {
  return CASES.some((definition) => definition.id === value);
}

function createLoop(caseId: CaseId, profile: Profile): GameLoop {
  return new GameLoop(createSimState({
    caseId,
    immunity: profile.immunity,
    day: profile.front.day,
    totalKills: profile.kills,
    blocksAmnesia: blocksAmnesia(profile),
    // The run's own generator and the day, so the draft differs between bodies and between days but
    // backing out of the opening build cannot be used to shop for a better one.
    heat: {
      seed: mixSeed(profile.front.rngState, profile.front.day),
      patient: profile.patient,
      kept: profile.kept,
      toughness: germToughness(profile),
    },
  }));
}

/**
 * The fight itself. Mounted under a key of the case id, so a different case is a different
 * instance and nothing — loop, renderer, selection — can survive from the last one.
 */
function Fight({ caseId }: { readonly caseId: CaseId }) {
  usePortraits();
  const history = useHistory();
  const { profile, recordClear, recordLoss, keep, endDay } = useProfile();

  const rendererRef = useRef<BoardRenderer | null>(null);
  // A case that is lost or won both leave this screen (`endDay` and a route push) rather than
  // rebuilding the board in place, so nothing here ever needs to replace the loop after mount.
  const [loop] = useState<GameLoop>(() => createLoop(caseId, profile));
  const [openingKills] = useState(() => loop.state.totalKills);
  // Held for the length of the fight, because winning it settles the very thing this asks.
  const [finalStand] = useState(() => isLastStand(caseId) && isFinalStand(profile.front));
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

  const { guided, active: tipsOn, tip: nextTip, watch, skip } = useTips(profile, loop.state);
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
  const { hear, muted, toggleMuted } = useFightAudio(pathname === `/play/${caseId}`);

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

  const definition = CASE_BY_ID[caseId];
  const region = definition.region.split(' · ')[0] ?? definition.region;
  const lastStand = isLastStand(caseId);

  /**
   * Losing the last stand is remembered on the way *out* of this screen, whichever way that is.
   * The result sheet's action, the browser's Back button and any client-side push all unmount the
   * fight, and all of them have to mean the same thing — a loss recorded by one button is a run
   * that ends only if the player presses that button, which is exactly what the sheet's own
   * "Leave the region" control walked away from with the heart still fightable.
   *
   * On the way out rather than the moment the result lands, because `RequireLiveRun` redirects a
   * lost run off this route: recording it any earlier would take the sheet that announces the
   * ending off the screen before it could be read.
   */
  const lastStandLost = useRef(false);
  useEffect(() => {
    if (lastStand && hud.result === 'lost') lastStandLost.current = true;
  }, [lastStand, hud.result]);

  // `recordLoss` is a new closure on every profile change, so the cleanup below is written
  // against a ref instead: depending on the callback itself would fire it on the next save
  // rather than on the way out.
  const recordLossRef = useRef(recordLoss);
  useEffect(() => { recordLossRef.current = recordLoss; }, [recordLoss]);
  useEffect(() => () => { if (lastStandLost.current) recordLossRef.current(); }, []);

  /**
   * A day is spent once the fight has begun, not once it is resolved. Reading the brief and
   * backing out during the opening build costs nothing — nothing has happened yet for the
   * sickness to take advantage of. `startWave` moves the phase off `'build'` and it never comes
   * back to a first-ever build once it has: a case that returns to `'build'` between waves is at
   * `waveIndex > 0`, so this stays true for the rest of the case either way, win or lose.
   */
  const fightHasBegun = hud.phase !== 'build' || hud.waveIndex > 0;

  /**
   * The day itself, spent exactly once for this fight however the player leaves it.
   *
   * `leaveFight` covers every exit the app offers. The browser's own Back button is one it does
   * not: it unmounts the fight with no `endDay` at all, which is precisely the free retry this
   * rule exists to remove, on a web-deployed game where Back is an ordinary gesture. So the
   * unmount is the backstop, in the same shape as `lastStandLost` above — and `daySpent` is what
   * keeps that backstop from charging a second day for the in-app exits, whose route push
   * unmounts this page immediately afterward.
   *
   * Written against refs for the same reason the loss is: `endDay` is a new closure on every
   * profile change, so a cleanup that depended on the callback would fire on the next save
   * rather than on the way out.
   */
  const daySpent = useRef(false);
  const endDayRef = useRef(endDay);
  useEffect(() => { endDayRef.current = endDay; }, [endDay]);
  const spendDay = useCallback((): void => {
    if (daySpent.current) return;
    daySpent.current = true;
    endDayRef.current();
  }, []);

  const fightHasBegunRef = useRef(fightHasBegun);
  useEffect(() => { fightHasBegunRef.current = fightHasBegun; }, [fightHasBegun]);
  useEffect(() => () => { if (fightHasBegunRef.current) spendDay(); }, [spendDay]);

  /**
   * The only way off this screen once the fight has begun, and the header icon's whole handler
   * before then too — so there is exactly one place that decides whether leaving costs a day,
   * not a copy of the rule at every exit. "Try this case again" was a free retry; a header icon
   * that skipped this same check would just be a second one, and a win discarded through it
   * would be worse than a free retry — the clear, the reward and the held region gone with it.
   */
  const leaveFight = (): void => {
    if (fightHasBegun) spendDay();
    history.push('/');
  };

  const onResultPrimary = (choice: KeepChoice | null): void => {
    switch (hud.result) {
      case 'wave':
        run(() => { advanceToNextWave(loop.state); });
        return;
      case 'case':
        recordClear(caseId, loop.state.totalKills);
        if (choice !== null) keep(choice.id, choice.replacing);
        spendDay();
        history.push('/');
        return;
      case 'lost':
        // No branch for the heart here on purpose: every exit from a lost last stand records it,
        // and this is only one of them (see `lastStandLost` above).
        leaveFight();
        return;
      case null:
        return;
    }
  };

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
            {hud.result === null && !(finalStand && fightHasBegun) && (
              // Hidden rather than disabled once a result is on screen — the sheet is the only
              // way off the page from there, never a second, cheaper door beside it. Hidden too once
              // the final stand has begun: no day presses on that body, so leaving would be a free retry.
              <button
                type="button"
                className="icon-button"
                aria-label="Leave the region"
                data-testid="leave"
                onClick={leaveFight}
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
                  ? hud.selected === null ? 'PICK A CELL BELOW' : 'TAP A JUNCTION TO PLACE'
                  : napWait !== null ? `NAPS AGAIN IN ${String(Math.ceil(napWait))}`
                  : isAboutToOverreact ? 'BREAK FEVER TO CALM'
                  : hud.napReady ? 'TAP A CELL TO NAP'
                  : hud.enemyCount > 0 ? `${String(hud.enemyCount)} IN THE VESSEL` : 'INCOMING'}
              </span>
            )}
            {tip === null && modifier}
          </div>

          <footer className="fight-footer">
            {profile.kept.length > 0 && (
              <span className="fight-kept" data-testid="fight-kept">
                <span className="mono">KEPT</span>
                {profile.kept.map((id) => MUTATIONS[id].name).join(' · ')}
              </span>
            )}
            <PlacedCells loop={loop} chosenSpot={chosenSpot} onChoose={setChosenSpot}>
              <div className="dock-row">
                <DefenderDock
                  energy={hud.energy}
                  selected={hud.selected}
                  daysElapsed={loop.state.day - 1}
                  buildPhase={buildPhase}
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
                  {hud.feverPayout > 0 ? `Break the fever +${String(hud.feverPayout)}` : 'Kills raise the fever'}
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

          {hud.result !== null && (
            <ResultSheet
              result={hud.result}
              waveIndex={hud.waveIndex}
              waveCount={hud.waveCount}
              kills={hud.result === 'lost' ? loop.state.totalKills - openingKills : hud.waveKills}
              leaks={hud.waveLeaks}
              losses={loop.state.losses}
              caseTitle={definition.title}
              lastStand={lastStand}
              finalStand={finalStand}
              vaccinated={profile.vaccines.length > 0}
              offer={hud.offer}
              lesson={lessonOf(profile, caseId)}
              keepable={hud.result === 'case' ? keepOffer(profile, caseId, loop.state.heat?.mutations ?? []) : []}
              kept={profile.kept}
              onTake={(id) => { run(() => { if (takeMutation(loop.state, id)) advanceToNextWave(loop.state); }); }}
              onPrimary={onResultPrimary}
              onLeave={leaveFight}
            />
          )}

          {TuningPanel !== null && <TuningPanel loop={loop} />}
        </div>
      </IonContent>
    </IonPage>
  );
}

export function FightPage() {
  const { caseId } = useParams<{ caseId: string }>();
  if (!isCaseId(caseId)) return <Redirect to="/" />;
  return <Fight key={caseId} caseId={caseId} />;
}
