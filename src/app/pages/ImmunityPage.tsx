import { IonContent, IonPage } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import { heldRegionCount } from '@game/front';
import { strainRows, vaccineRows } from '@game/progression';
import { Immunity } from '@app/components/Immunity';
import { useProfile } from '@app/state/ProfileProvider';
import { usePortraits } from '@app/state/usePortraits';
import '../screens.css';

export function ImmunityPage() {
  const history = useHistory();
  const { profile } = useProfile();
  usePortraits();

  return (
    <IonPage>
      <IonContent fullscreen scrollY={false}>
        <Immunity
          rows={strainRows(profile)}
          vaccines={vaccineRows(profile)}
          day={profile.front.day}
          kills={profile.kills}
          regionsHeld={heldRegionCount(profile.front)}
          onSeasonClick={() => { history.push('/season'); }}
          onResetClick={() => { history.push('/new-body'); }}
        />
      </IonContent>
    </IonPage>
  );
}
