import { IonContent, IonPage } from '@ionic/react';
import { useHistory } from 'react-router-dom';
import { PATIENTS, PATIENT_ORDER } from '@game/content/patients';
import { LAST_STAND_FROM } from '@game/content/rules';
import { isRunLost, isRunWon } from '@game/front';
import { PatientPortrait } from '@app/components/PatientPortrait';
import { VaccineList } from '@app/components/VaccineList';
import { useProfile } from '@app/state/ProfileProvider';
import '../screens.css';

/** What the vaccines coming along are worth now, said before a body is chosen: the sickness has met them. */
function vaccineNote(count: number): string {
  return count >= LAST_STAND_FROM
    ? 'They still work in fights, but no longer keep outbreaks away. Expect a last stand at the heart.'
    : 'It still works in fights, but no longer keeps outbreaks away.';
}

/** Whose body to defend next. Tapping one starts it, and leaving starts nothing. */
export function PatientPage() {
  const history = useHistory();
  const { profile, startBody } = useProfile();
  const over = isRunLost(profile.front) || isRunWon(profile.front);

  return (
    <IonPage>
      <IonContent fullscreen scrollY={false}>
        <div className="screen rise patient-screen">
          <div className="screen-body">
            <div className="screen-title">
              <h2 className="screen-heading">Who is it this time?</h2>
              {/* Only true of a body still being played, and the one thing worth knowing first. */}
              {!over && <p className="screen-lede">This ends the body you are playing now.</p>}
            </div>
            {profile.vaccines.length > 0 && (
              <div className="patient-vaccines">
                <VaccineList label="COMES WITH YOU" vaccines={profile.vaccines} />
                <p className="screen-lede" data-testid="vaccine-note">{vaccineNote(profile.vaccines.length)}</p>
              </div>
            )}
            <div className="patients">
              {PATIENT_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="patient"
                  data-testid={`patient-${id}`}
                  onClick={() => { startBody(id); history.push('/'); }}
                >
                  <PatientPortrait patient={id} size={72} />
                  <span className="patient-words">
                    <span className="patient-name">{PATIENTS[id].name}</span>
                    <span className="patient-text">{PATIENTS[id].text}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <footer className="screen-footer">
            <button
              type="button"
              className="secondary"
              data-testid="keep-body"
              onClick={() => { history.push('/'); }}
            >
              Back to the body
            </button>
          </footer>
        </div>
      </IonContent>
    </IonPage>
  );
}
