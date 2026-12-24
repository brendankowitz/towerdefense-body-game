import { IonContent, IonPage, useIonViewDidEnter } from '@ionic/react';
import { Redirect, useHistory, useParams } from 'react-router-dom';
import { CASES, CASE_BY_ID } from '@game/content/cases';
import { hotCases, isFinalStand, isLastStand, isRunLost, isRunWon } from '@game/front';
import { blocksAmnesia } from '@game/progression';
import { immunityFor } from '@game/state';
import type { CaseId } from '@game/types';
import { Brief } from '@app/components/Brief';
import { useProfile } from '@app/state/ProfileProvider';
import { usePortraits } from '@app/state/usePortraits';
import '../screens.css';

/** The heart when the sickness has gathered there: no road has fallen, so the case's own story is not true. */
const FINAL_STAND_STORY = 'Every region is yours, and the sickness has gathered here, tougher for every vaccine you '
  + 'brought. Win, and the body is safe. Lose, and the body is lost, but not your vaccines.';

function isCaseId(value: string): value is CaseId {
  return CASES.some((definition) => definition.id === value);
}

export function BriefPage() {
  const { caseId } = useParams<{ caseId: string }>();
  const history = useHistory();
  const { profile } = useProfile();
  usePortraits();

  // Back from the map comes here once the fight is over: to a region already held, or to a run that has
  // ended. Not a `Redirect`, and not before the page
  // has arrived: Ionic is still bringing it in, and sent elsewhere halfway it is left showing nothing.
  const { front } = profile;
  const isOver = isCaseId(caseId) && (isRunLost(front) || isRunWon(front) || !hotCases(front).includes(caseId));
  useIonViewDidEnter(() => { if (isOver) history.replace('/'); }, [isOver, history]);

  if (!isCaseId(caseId)) return <Redirect to="/" />;
  const definition = isLastStand(caseId) && isFinalStand(profile.front)
    ? { ...CASE_BY_ID[caseId], story: FINAL_STAND_STORY }
    : CASE_BY_ID[caseId];

  const strainClears = profile.immunity[definition.credits];
  // The same masking `createLoop` hands `createSimState` on the next screen, from the same
  // function: what this brief promises has to be what the fight will actually read, and an
  // amnesia case is about to take one strain away for its whole duration.
  const memory = immunityFor(profile.immunity, definition.wipes, blocksAmnesia(profile));

  return (
    <IonPage>
      <IonContent fullscreen scrollY={false}>
        <Brief
          definition={definition}
          strainClears={strainClears}
          memory={memory}
          kept={profile.kept}
          onStartCase={() => { history.push(`/play/${caseId}`); }}
          onBack={() => { history.push('/'); }}
        />
      </IonContent>
    </IonPage>
  );
}
