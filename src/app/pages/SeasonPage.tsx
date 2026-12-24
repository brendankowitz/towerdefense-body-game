import { IonContent, IonPage } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import { seasonRows } from '@game/progression';
import { Season } from '@app/components/Season';
import { useProfile } from '@app/state/ProfileProvider';
import { usePortraits } from '@app/state/usePortraits';
import '../screens.css';

export function SeasonPage() {
  const history = useHistory();
  const { profile } = useProfile();
  usePortraits();

  return (
    <IonPage>
      <IonContent fullscreen scrollY={false}>
        <Season
          day={profile.front.day}
          season={seasonRows(profile)}
          onImmunityClick={() => { history.push('/immunity'); }}
          onMapClick={() => { history.push('/'); }}
        />
      </IonContent>
    </IonPage>
  );
}
