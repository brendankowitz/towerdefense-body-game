import { Suspense, lazy, type ReactNode } from 'react';
import { IonApp, IonRouterOutlet, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { Redirect, Route } from 'react-router-dom';
import { isRunLost, isRunWon } from '@game/front';
import { CouldNotLoad } from '@app/components/CouldNotLoad';
import { SaveErrorBanner } from '@app/components/SaveErrorBanner';
import { loadPage } from '@app/loadPage';
import { useProfile } from '@app/state/ProfileProvider';

const MapPage = lazy(() => loadPage(() => import('./pages/MapPage').then((m) => m.MapPage)));
const BriefPage = lazy(() => loadPage(() => import('./pages/BriefPage').then((m) => m.BriefPage)));
const FightPage = lazy(() => loadPage(() => import('./pages/FightPage').then((m) => m.FightPage)));
const ImmunityPage = lazy(() => loadPage(() => import('./pages/ImmunityPage').then((m) => m.ImmunityPage)));
const DailyPage = lazy(() => loadPage(() => import('./pages/DailyPage').then((m) => m.DailyPage)));
const DailyFightPage = lazy(() => loadPage(() => import('./pages/DailyFightPage').then((m) => m.DailyFightPage)));
const SeasonPage = lazy(() => loadPage(() => import('./pages/SeasonPage').then((m) => m.SeasonPage)));

const PatientPage = lazy(() => loadPage(() => import('./pages/PatientPage').then((m) => m.PatientPage)));

setupIonicReact({ mode: 'ios' });

/**
 * The map is the one screen that explains why a decided run stops offering anything, so any route
 * reached by a case id has to send the player back there rather than let them wander into a case
 * through Back or a typed URL. Wrapping the route here, once, is what makes that automatic for a
 * screen added later — it inherits the guard by being declared through this rather than by
 * whoever writes it remembering to ask themselves, the way `FightPage` already redirects on a
 * case id that does not exist.
 *
 * Both endings, not only the loss. A won run has no region left on fire, so the only way into a
 * case from there is a stale URL — and a fight taken from a won run would spend a day, let the
 * sickness step, and quietly un-win the run the player had already finished.
 */
function RequireLiveRun({ children }: { readonly children: ReactNode }) {
  const { profile } = useProfile();
  if (isRunLost(profile.front) || isRunWon(profile.front)) return <Redirect to="/" />;
  return <>{children}</>;
}

export function App() {
  return (
    <IonApp>
      <CouldNotLoad>
        <SaveErrorBanner />
        {/* Vite's BASE_URL carries a trailing slash and is bare "/" at the site root; react-router
            wants neither, so an empty basename is the correct value in the common case. */}
        <IonReactRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <Suspense fallback={null}>
            {/* Ionic's iOS mode slides a page in from the side, and every screen then runs its own
                14px rise — two entrances for one navigation, which reads as a stutter. The design's
                motion rules say nothing slides sideways, so the slide is the one to drop. */}
            <IonRouterOutlet animated={false}>
              <Route exact path="/" component={MapPage} />
              <Route
                exact
                path="/brief/:caseId"
                render={() => <RequireLiveRun><BriefPage /></RequireLiveRun>}
              />
              <Route
                exact
                path="/play/:caseId"
                render={() => <RequireLiveRun><FightPage /></RequireLiveRun>}
              />
              {/* Outside the run on purpose: a body that is lost or won still has today's fight. */}
              <Route exact path="/daily" component={DailyPage} />
              <Route exact path="/daily/fight" component={DailyFightPage} />
              <Route exact path="/new-body" component={PatientPage} />
              <Route exact path="/immunity" component={ImmunityPage} />
              <Route exact path="/season" component={SeasonPage} />
              <Route><Redirect to="/" /></Route>
            </IonRouterOutlet>
          </Suspense>
        </IonReactRouter>
      </CouldNotLoad>
    </IonApp>
  );
}
