import { useCallback, useEffect, useRef, useState } from 'react';
import { Redirect, useHistory, useParams } from 'react-router-dom';
import { advanceToNextWave, takeMutation } from '@game/commands';
import { CASES, CASE_BY_ID } from '@game/content/cases';
import { hotCases, isFinalStand, isLastStand } from '@game/front';
import { GameLoop } from '@game/loop';
import { blocksAmnesia, germToughness, keepOffer, lessonOf, type Profile } from '@game/progression';
import { mixSeed } from '@game/rng';
import { createSimState } from '@game/state';
import type { CaseId } from '@game/types';
import { FightScreen, type Run } from '@app/components/FightScreen';
import type { KeepChoice } from '@app/components/KeepPicks';
import { ResultSheet } from '@app/components/ResultSheet';
import { useProfile } from '@app/state/ProfileProvider';
import { useHud } from '@app/state/useHud';
import { isUntouched } from '@app/tips/tipsSeen';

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
  const history = useHistory();
  const { profile, recordClear, recordLoss, keep, endDay } = useProfile();

  // A case that is lost or won both leave this screen (`endDay` and `goToMap`) rather than
  // rebuilding the board in place, so nothing here ever needs to replace the loop after mount.
  const [loop] = useState<GameLoop>(() => createLoop(caseId, profile));
  const [openingKills] = useState(() => loop.state.totalKills);
  // Held for the length of the fight, because winning it settles the very thing this asks.
  const [finalStand] = useState(() => isLastStand(caseId) && isFinalStand(profile.front));
  // Read once: the day this fight costs must not end its tips while it is still being fought.
  const [firstFight] = useState(() => isUntouched(profile));
  const hud = useHud(loop);

  const lastStand = isLastStand(caseId);

  /**
   * Losing the last stand is remembered on the way *out* of this screen, whichever way that is.
   * The result sheet's action and the browser's Back button both unmount the
   * fight, and both have to mean the same thing — a loss recorded by one button is a run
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
   * keeps that backstop from charging a second day for the in-app exits, which
   * unmount this page immediately afterward.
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
   * Replaced, never pushed. Ionic keeps a page alive when another is pushed over it, so a fight left that
   * way is still there, result and all, the next time its case is opened, and nothing above that waits
   * for the unmount ever runs.
   */
  const goToMap = (): void => { history.replace('/'); };

  /**
   * The only way off this screen once the fight has begun, and the header icon's whole handler
   * before then too — so there is exactly one place that decides whether leaving costs a day,
   * not a copy of the rule at every exit. "Try this case again" was a free retry; a header icon
   * that skipped this same check would just be a second one, and a win discarded through it
   * would be worse than a free retry — the clear, the reward and the held region gone with it.
   */
  const leaveFight = (): void => {
    if (fightHasBegun) spendDay();
    goToMap();
  };

  const onResultPrimary = (run: Run, choice: KeepChoice | null): void => {
    switch (hud.result) {
      case 'wave':
        run(() => { advanceToNextWave(loop.state); });
        return;
      case 'case':
        recordClear(caseId, loop.state.totalKills);
        if (choice !== null) keep(choice.id, choice.replacing);
        spendDay();
        goToMap();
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

  return (
    <FightScreen
      loop={loop}
      caseId={caseId}
      path={`/play/${caseId}`}
      firstFight={firstFight}
      kept={profile.kept}
      keptLabel="KEPT"
      // No way out once the final stand has begun: no day presses on that body, so leaving would be a
      // free retry.
      onLeave={finalStand && fightHasBegun ? null : leaveFight}
      sheet={(run) => hud.result !== null && (
        <ResultSheet
          result={hud.result}
          waveIndex={hud.waveIndex}
          waveCount={hud.waveCount}
          kills={hud.result === 'lost' ? loop.state.totalKills - openingKills : hud.waveKills}
          leaks={hud.waveLeaks}
          losses={loop.state.losses}
          caseTitle={CASE_BY_ID[caseId].title}
          lastStand={lastStand}
          finalStand={finalStand}
          vaccinated={profile.vaccines.length > 0}
          offer={hud.offer}
          lesson={lessonOf(profile, caseId)}
          keepable={hud.result === 'case' ? keepOffer(profile, caseId, loop.state.heat?.mutations ?? []) : []}
          kept={profile.kept}
          onTake={(id) => { run(() => { if (takeMutation(loop.state, id)) advanceToNextWave(loop.state); }); }}
          onPrimary={(choice) => { onResultPrimary(run, choice); }}
          onLeave={leaveFight}
        />
      )}
    />
  );
}

/** Only a region under attack can be fought for. Asked on the way in, because winning is what ends that. */
function WayIn({ caseId }: { readonly caseId: CaseId }) {
  const { profile } = useProfile();
  const [isHot] = useState(() => hotCases(profile.front).includes(caseId));
  return isHot ? <Fight caseId={caseId} /> : <Redirect to="/" />;
}

export function FightPage() {
  const { caseId } = useParams<{ caseId: string }>();
  if (!isCaseId(caseId)) return <Redirect to="/" />;
  return <WayIn key={caseId} caseId={caseId} />;
}
