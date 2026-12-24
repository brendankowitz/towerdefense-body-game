import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { cleanup, act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, useHistory, useLocation } from 'react-router-dom';
import { CASES, CASE_BY_ID, ruleLabels } from '@game/content/cases';
import { DEFENDERS, DEFENDER_ORDER } from '@game/content/defenders';
import { MUTATIONS } from '@game/content/mutations';
import { endDay as gameEndDay, isFinalStand, isRunWon, nodeOf } from '@game/front';
import { clearCase, createFreshProfile, type Profile } from '@game/progression';
import {
  TISSUE_PIPS, FEVER_BURN_AT, INFLAMMATION_PER_PIP, NAP_SECONDS, NAP_WAIT_SECONDS,
} from '@game/content/rules';
import { applyInflammation } from '@game/systems/hazards';
import { loseTissue } from '@game/systems/heat';
import { isNapping } from '@game/state';
import type { MutationId, SimState } from '@game/types';
import { addEnemy, bodyAtFinalStand, underAttack } from '@game/testing';
import { STORAGE_KEY, encode } from '@progress/ProgressRepository';
import { ProfileProvider } from '@app/state/ProfileProvider';
import { ALLERGY_TIPS_KEY, TIPS_KEY } from '@app/tips/tipsSeen';
import { FightPage } from './FightPage';

/**
 * Pixi needs a GPU context jsdom does not have, and the board is not what these tests are
 * about. Only the renderer is replaced: `BoardCanvas`, `screenToWorld` and `hitBuildSpot`
 * are the real ones, so a tap here really does go through the board's hit testing.
 */
const viewport = { scale: 1, offsetX: 0, offsetY: 0 };

vi.mock('@render/BoardRenderer', () => ({
  BoardRenderer: {
    create: () => Promise.resolve({
      viewport,
      draw: () => undefined,
      resize: () => undefined,
      destroy: () => undefined,
    }),
  },
}));

/**
 * The only way to reach a case-clear result is to defeat every wave, which would make the
 * outcome a balance assertion in disguise (Global Constraints). Instead the real simulation
 * state is captured as it is built, and the one test that needs a "case cleared" result sets
 * it by construction rather than by out-damaging the content.
 */
const captured = vi.hoisted((): { state: SimState | undefined; heat: unknown } => (
  { state: undefined, heat: undefined }
));

vi.mock('@game/state', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@game/state')>();
  return {
    ...actual,
    createSimState: (input: Parameters<typeof actual.createSimState>[0]): SimState => {
      captured.heat = input.heat;
      captured.state = actual.createSimState(input);
      return captured.state;
    },
  };
});

const CASE = CASE_BY_ID.forearm;
const PROFILE = createFreshProfile();

/** Hand-driven animation frames, so a test decides how much time passes. */
const frames: ((timestamp: number) => void)[] = [];

/** The router's own history, so a test can leave a screen the way a browser's Back button does. */
const routerHistoryRef: { current: ReturnType<typeof useHistory> | null } = { current: null };

function LocationProbe() {
  const location = useLocation();
  const history = useHistory();
  useEffect(() => { routerHistoryRef.current = history; }, [history]);
  return <span data-testid="location">{location.pathname}</span>;
}

/**
 * Renders and lets the profile load and the board's asynchronous start settle. `entries` is the
 * history the page is reached through — a second entry is what gives a test somewhere to go Back
 * to, which is one of the ways a player leaves a fight.
 */
/** Puts the sickness at the case a path opens, in the saved run or a new one, unless it is there already. */
function seedAttack(path: string): void {
  const definition = CASES.find(({ id }) => path.endsWith(`/${id}`));
  if (definition === undefined) return;
  const stored = localStorage.getItem(STORAGE_KEY);
  const before = stored === null ? createFreshProfile() : (JSON.parse(stored) as { profile: Profile }).profile;
  const after = underAttack(before, definition.id);
  if (after !== before) localStorage.setItem(STORAGE_KEY, encode(after));
}

async function renderFight(
  path = `/play/${CASE.id}`, entries: readonly string[] = [path],
): Promise<void> {
  seedAttack(path);
  render(
    <ProfileProvider>
      {/* `initialIndex` because the history package starts at the *first* entry: without it the
          page a test asked for is the one it can only reach by going forward. */}
      <MemoryRouter initialEntries={[...entries]} initialIndex={entries.length - 1}>
        <Route exact path="/play/:caseId" component={FightPage} />
        <Route component={LocationProbe} />
      </MemoryRouter>
    </ProfileProvider>,
  );
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

/** What `ProfileProvider` actually wrote, read back the way the app itself would on reload. */
function persistedProfile(): Profile {
  const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { profile?: Profile };
  if (stored.profile === undefined) throw new Error('no profile was persisted');
  return stored.profile;
}

/**
 * Starts the wave and runs frames until the result sheet is up. With nothing built nothing can
 * kill anything, so the result it arrives at is a loss — asserted by the tests that care rather
 * than assumed here. The frame budget bounds the wait: a hang should fail, not stall the suite.
 */
function playToResult(): void {
  act(() => { screen.getByTestId('start-wave').click(); });

  let seconds = 0;
  for (let frame = 0; frame < 4000 && screen.queryByTestId('result-cta') === null; frame += 1) {
    seconds += 1 / 30;
    tickFrame(seconds);
  }
  if (screen.queryByTestId('result-cta') === null) {
    throw new Error(`no result after ${String(seconds)}s of simulation with nothing built`);
  }
}

/** Runs a case to a loss with nothing built, takes the result's only action, and settles. */
async function renderFightLost(): Promise<{ readonly profile: Profile }> {
  await renderFight();
  playToResult();

  act(() => { screen.getByTestId('result-cta').click(); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return { profile: persistedProfile() };
}

/** Forces a case win by construction (see `captured` above) and takes the result's action. */
async function renderFightCleared(): Promise<{ readonly profile: Profile }> {
  await renderFight();
  if (captured.state === undefined) throw new Error('createSimState was never called');
  captured.state.totalKills = 1;
  captured.state.result = 'case';
  // Two frames: the first only establishes the previous timestamp (elapsed is always zero on
  // it), the second supplies the elapsed time the HUD publish timer needs to fire.
  tickFrame(0);
  tickFrame(0.2);

  act(() => { screen.getByTestId('result-cta').click(); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return { profile: persistedProfile() };
}

function board(): HTMLElement {
  return screen.getByTestId('board-canvas');
}

function tickFrame(seconds: number): void {
  const due = frames.splice(0, frames.length);
  act(() => {
    for (const callback of due) callback(seconds * 1000);
  });
}

function energy(): number {
  return Number(screen.getByTestId('energy').textContent);
}

function tapSpot(host: HTMLElement, spotIndex: number, onCase = CASE): void {
  const spot = onCase.spots[spotIndex];
  if (spot === undefined) throw new Error(`case ${onCase.id} has no spot ${String(spotIndex)}`);
  // Identity viewport and jsdom's zero-origin bounding box make client == world here.
  act(() => {
    host.dispatchEvent(new MouseEvent('pointerdown', {
      bubbles: true, clientX: spot[0], clientY: spot[1],
    }));
  });
}

function tapEmptyBoard(host: HTMLElement): void {
  act(() => {
    host.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 0 }));
  });
}

beforeEach(() => {
  localStorage.clear();
  // A player past all the tips; the tests about those take this away again.
  localStorage.setItem(TIPS_KEY, 'seen');
  localStorage.setItem(ALLERGY_TIPS_KEY, 'seen');
  captured.state = undefined;
  frames.length = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: (timestamp: number) => void): number => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', (): void => undefined);
  vi.stubGlobal('ResizeObserver', class {
    observe(): void { /* the board never resizes under test */ }
    unobserve(): void { /* no-op */ }
    disconnect(): void { /* no-op */ }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('FightPage', () => {
  it('sends an unknown case back to the body rather than showing an empty board', async () => {
    await renderFight('/play/not-a-case');
    expect(screen.getByTestId('location').textContent).toBe('/');
  });

  it('names the region and the rule the case is fought under', async () => {
    await renderFight();
    const region = CASE.region.split(' · ')[0] ?? '';
    expect(screen.getByTestId('fight-region').textContent)
      .toBe(`${region} · ${ruleLabels(CASE).toUpperCase()}`);
  });

  it('counts the wave against the number of waves the case defines', async () => {
    await renderFight();
    expect(screen.getByTestId('fight-wave').textContent)
      .toBe(`Wave 1 of ${String(CASE.waves.length)}`);
  });

  it('opens with the case energy the content gives it', async () => {
    await renderFight();
    expect(energy()).toBe(CASE.startingEnergy);
  });

  it('changes the board hint when a cell is picked up and put back down', async () => {
    await renderFight();
    expect(screen.getByTestId('board-hint').textContent).toBe('TAP A JUNCTION TO PLACE');

    // The dock opens on a default selection, so the first tap on it clears the selection.
    act(() => { screen.getByTestId('dock-card-phago').click(); });
    expect(screen.getByTestId('board-hint').textContent).toBe('PICK A CELL BELOW');

    act(() => { screen.getByTestId('dock-card-clot').click(); });
    expect(screen.getByTestId('board-hint').textContent).toBe('TAP A JUNCTION TO PLACE');
  });

  it('spends exactly the cost of the selected cell when a junction is tapped', async () => {
    await renderFight();
    const host = board();

    act(() => { screen.getByTestId('dock-card-clot').click(); });
    const before = energy();
    tapSpot(host, 0);

    expect(energy()).toBe(before - DEFENDERS.clot.cost);
  });

  /**
   * Reported from play: the reabsorb and grow actions were only reachable from the chip row, so
   * tapping the cell you wanted to change — the gesture anyone reaches for first — did nothing.
   */
  it('opens a placed cell for reabsorbing or growing when it is tapped on the board', async () => {
    await renderFight();
    const host = board();

    // Not the dock's default pick: clicking that card would toggle the selection off.
    act(() => { screen.getByTestId('dock-card-clot').click(); });
    tapSpot(host, 0);
    expect(screen.getByTestId('cell-chip-0')).toBeInTheDocument();
    expect(screen.queryByTestId('reabsorb')).not.toBeInTheDocument();

    tapSpot(host, 0);
    expect(screen.getByTestId('reabsorb')).toBeInTheDocument();

    // Tapping it again closes it, so the gesture is a toggle rather than a one-way door.
    tapSpot(host, 0);
    expect(screen.queryByTestId('reabsorb')).not.toBeInTheDocument();
  });

  it('puts an open cell away for a tap on an empty junction or on bare tissue, and buys nothing', async () => {
    await renderFight();
    const host = board();
    tapSpot(host, 0);
    const before = energy();

    for (const elsewhere of [() => { tapSpot(host, 1); }, () => { tapEmptyBoard(host); }]) {
      tapSpot(host, 0);
      expect(screen.getByTestId('cell-panel')).toBeInTheDocument();
      expect(screen.getByTestId('chosen-cell')).toHaveAttribute('data-spot', '0');
      elsewhere();
      expect(screen.queryByTestId('cell-panel')).not.toBeInTheDocument();
      expect(screen.queryByTestId('chosen-cell')).not.toBeInTheDocument();
    }
    expect(energy()).toBe(before);
    expect(screen.queryByTestId('cell-chip-1')).not.toBeInTheDocument();
  });

  it('closes an open cell when the wave starts, and leaves it closed at the next build', async () => {
    await renderFight();
    tapSpot(board(), 0);
    tapSpot(board(), 0);
    expect(screen.getByTestId('cell-panel')).toBeInTheDocument();

    act(() => { screen.getByTestId('start-wave').click(); });
    expect(screen.queryByTestId('cell-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('chosen-cell')).not.toBeInTheDocument();

    if (captured.state === undefined) throw new Error('createSimState was never called');
    captured.state.phase = 'build';
    tickFrame(0);
    tickFrame(0.2);
    expect(screen.getByTestId('cell-chip-0')).toBeInTheDocument();
    expect(screen.queryByTestId('cell-panel')).not.toBeInTheDocument();
  });

  it('says how to get back when a cell is opened during the tips of the first fight', async () => {
    localStorage.removeItem(TIPS_KEY);
    await renderFight();
    tapSpot(board(), 0);
    tickFrame(0);
    const before = screen.getByTestId('tip').textContent;

    tapSpot(board(), 0);
    expect(screen.getByTestId('tip')).toHaveTextContent('Tap anywhere else on the board');
    expect(screen.queryByTestId('tip-spot')).not.toBeInTheDocument();
    tapSpot(board(), 0);
    expect(screen.getByTestId('tip').textContent).toBe(before);
  });

  it('spends nothing for a tap that lands on no junction', async () => {
    await renderFight();
    const host = board();
    const before = energy();

    tapEmptyBoard(host);

    expect(energy()).toBe(before);
  });

  it('spends nothing for a second cell on a junction that is already taken', async () => {
    await renderFight();
    const host = board();

    tapSpot(host, 1);
    const afterFirst = energy();
    tapSpot(host, 1);

    expect(energy()).toBe(afterFirst);
    expect(afterFirst).toBe(CASE.startingEnergy - DEFENDERS.phago.cost);
  });

  it('cannot place a cell the profile has not unlocked', async () => {
    await renderFight();
    const locked = screen.getByTestId('dock-card-mem');
    expect(locked).toHaveAttribute('data-locked', 'true');
    expect(DEFENDERS.mem.unlock).toBeGreaterThan(PROFILE.cleared.length);

    act(() => { locked.click(); });
    expect(screen.getByTestId('dock-card-mem')).toHaveAttribute('aria-pressed', 'false');
  });

  /**
   * Build and fight are meant to be separate decisions. The dock going dead is the visible half;
   * the tap being refused with a cell still in hand is the half that matters, so the selection is
   * put back on the state directly rather than through the dock the test has just proved is dead.
   */
  it('builds nothing once the wave is running', async () => {
    await renderFight();
    if (captured.state === undefined) throw new Error('createSimState was never called');
    const host = board();

    act(() => { screen.getByTestId('start-wave').click(); });

    const banked = energy();
    expect(banked, 'the refusal has to be about the phase, not the price')
      .toBeGreaterThanOrEqual(DEFENDERS.clot.cost);
    for (const kind of DEFENDER_ORDER) {
      expect(screen.getByTestId(`dock-card-${kind}`), kind).toBeDisabled();
    }

    captured.state.selected = 'clot';
    tapSpot(host, 0);

    expect(energy()).toBe(banked);
    expect(captured.state.towers).toHaveLength(0);
  });

  it('shows the case rule on the board only while a wave is running', async () => {
    await renderFight();
    expect(screen.queryByTestId('board-modifier')).not.toBeInTheDocument();

    act(() => { screen.getByTestId('start-wave').click(); });

    const modifier = screen.getByTestId('board-modifier');
    expect(modifier.textContent).toBe(ruleLabels(CASE).toUpperCase());
    expect(modifier.querySelectorAll('.pulse')).toHaveLength(1);
  });

  it.each(CASES.map((definition) => definition.id))('plays %s with a fever, and nothing left to start a second wave with', async (caseId) => {
    await renderFight(`/play/${caseId}`);
    const start = screen.getByTestId('start-wave');
    expect(start.textContent).toBe('Start wave 1');
    expect(start).toHaveAttribute('data-enabled', 'true');

    act(() => { start.click(); });

    expect(screen.queryByTestId('start-wave')).toBeNull();
    expect(screen.getByTestId('break-fever')).toBeInTheDocument();
  });

  it('trades the start control for breaking the fever, which pays what it says', async () => {
    await renderFight();
    act(() => { screen.getByTestId('start-wave').click(); });
    expect(screen.getByTestId('break-fever')).toHaveAttribute('data-enabled', 'false');

    const { state } = captured;
    if (state?.heat == null) throw new Error('forearm is played with a fever');
    state.heat.temperature = 40;
    tickFrame(1);
    tickFrame(1.2);
    const before = state.energy;
    const promised = Number(/\d+/.exec(screen.getByTestId('break-fever').textContent)?.[0]);
    act(() => { screen.getByTestId('break-fever').click(); });
    expect(promised).toBeGreaterThan(0);
    expect(state.energy - before).toBe(promised);
  });

  it('says the cells are still fast after a break, for as long as the germs are slowed', async () => {
    await renderFight();
    act(() => { screen.getByTestId('start-wave').click(); });
    const { state } = captured;
    if (state?.heat == null) throw new Error('forearm is played with a fever');
    state.heat.temperature = 40;
    tickFrame(1);
    tickFrame(1.2);
    expect(screen.getByTestId('heat')).not.toHaveTextContent('CELLS STILL FAST');

    act(() => { screen.getByTestId('break-fever').click(); });
    expect(screen.getByTestId('heat')).toHaveTextContent('CELLS STILL FAST');

    state.fever = 0;
    tickFrame(1.4);
    expect(screen.getByTestId('heat')).not.toHaveTextContent('CELLS STILL FAST');
  });

  it('goes on to the next wave by taking a mutation, and not without one', async () => {
    await renderFight();
    const { state } = captured;
    if (state?.heat == null) throw new Error('forearm is played with a fever');
    state.phase = 'built';
    state.result = 'wave';
    state.heat.offer = ['longArms', 'slowBurn', 'stemCells'];
    tickFrame(1);
    tickFrame(1.2);
    expect(screen.queryByTestId('result-cta')).toBeNull();

    act(() => { screen.getByTestId('mutation-longArms').click(); });
    expect(state.heat.mutations).toEqual(['longArms']);
    expect(state.phase).toBe('build');
    expect(state.waveIndex).toBe(1);
  });

  it('toggles the pace', async () => {
    await renderFight();
    expect(screen.getByTestId('speed').textContent).toBe('1×');

    act(() => { screen.getByTestId('speed').click(); });
    expect(screen.getByTestId('speed').textContent).toBe('2×');

    act(() => { screen.getByTestId('speed').click(); });
    expect(screen.getByTestId('speed').textContent).toBe('1×');
  });

  it('leaves the region for free when the header control is used before the fight begins', async () => {
    await renderFight();
    act(() => { screen.getByTestId('leave').click(); });
    expect(screen.getByTestId('location').textContent).toBe('/');
    // Nothing was read, nothing was fought — nothing should have been written either.
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  /**
   * Reported from review: the header's own leave icon rendered through every phase, including
   * over a result sheet, and its handler was a bare route push — no day, no `endDay`, nothing.
   * Losing and tapping it instead of the sheet's own button was a completely free retry; winning
   * and tapping it threw the clear away along with the reward and the held region. The rule is
   * that a day is spent once the fight has begun, and it has to hold everywhere off this screen,
   * not just through the sheet.
   */
  it('spends the day when the header control is used after the first wave has started', async () => {
    await renderFight();
    act(() => { screen.getByTestId('start-wave').click(); });
    act(() => { screen.getByTestId('leave').click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(persistedProfile().front.day).toBe(2);
  });

  /**
   * Reported from review: every exit the app itself offers was routed through `leaveFight`, and
   * the browser's own Back button is one it does not offer. It unmounted the fight with no
   * `endDay`, which is the free retry the whole rule exists to remove — on a web-deployed game
   * where Back is an ordinary gesture, not an edge.
   */
  it('spends the day when the fight is left by Back after the first wave has started', async () => {
    await renderFight(`/play/${CASE.id}`, ['/', `/play/${CASE.id}`]);
    act(() => { screen.getByTestId('start-wave').click(); });

    act(() => { routerHistoryRef.current?.goBack(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(persistedProfile().front.day).toBe(2);
  });

  /** Back before a wave has started is the same free exit the header control offers. */
  it('leaves the region for free when Back is used before the fight begins', async () => {
    await renderFight(`/play/${CASE.id}`, ['/', `/play/${CASE.id}`]);

    act(() => { routerHistoryRef.current?.goBack(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  /**
   * The unmount backstop above must not charge a second day for an exit that already paid one.
   * Both in-app exits replace the route, which unmounts this page — so without the guard the
   * header control would advance the day twice.
   */
  it('spends exactly one day when the header control is used and the page then unmounts', async () => {
    await renderFight();
    act(() => { screen.getByTestId('start-wave').click(); });
    act(() => { screen.getByTestId('leave').click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(persistedProfile().front.day).toBe(2);
  });

  /**
   * The other half of the same finding: once a result is showing, the header icon must not be a
   * second, cheaper way off the page beside the sheet's own buttons — especially not on a win,
   * where a bare route push would silently discard the clear, the reward and the held region.
   */
  it('hides the header leave control once a result is on screen', async () => {
    await renderFight();
    if (captured.state === undefined) throw new Error('createSimState was never called');
    captured.state.totalKills = 1;
    captured.state.result = 'case';
    tickFrame(0);
    tickFrame(0.2);

    expect(screen.queryByTestId('leave')).not.toBeInTheDocument();
  });

  /**
   * The rule reaches a held-but-unfinished wave too: the "Leave the region" button on a `'wave'`
   * result is reached only after the first wave was already fought and held, so the player has
   * committed exactly as much as a loss did, and walking away from here costs the same day.
   */
  it('spends the day when the result sheet\'s own leave control is used after a wave is held', async () => {
    await renderFight();
    if (captured.state === undefined) throw new Error('createSimState was never called');
    captured.state.phase = 'built';
    captured.state.result = 'wave';
    tickFrame(0);
    tickFrame(0.2);

    act(() => { screen.getByTestId('result-leave').click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(persistedProfile().front.day).toBe(2);
  });

  it('states the loss and offers the case again when every pathogen walks through', async () => {
    // Not a balance assertion: with nothing built, nothing can kill anything, so every
    // pathogen in the wave reaches the end and each one costs a pip.
    const firstWave = CASE.waves[0] ?? [];
    const bodies = firstWave.reduce((total, entry) => total + entry.count, 0);
    expect(bodies).toBeGreaterThanOrEqual(TISSUE_PIPS);

    await renderFight();
    act(() => { screen.getByTestId('start-wave').click(); });

    // The frame budget bounds the wait: a hang here should fail, not stall the suite.
    let seconds = 0;
    for (let frame = 0; frame < 4000 && screen.queryByTestId('result-title') === null; frame += 1) {
      seconds += 1 / 30;
      tickFrame(seconds);
    }

    const title = screen.queryByTestId('result-title');
    if (title === null) {
      throw new Error(`no result after ${String(seconds)}s of simulation with nothing built`);
    }
    expect(title.textContent).toBe('It got into the blood.');
    expect(screen.getByTestId('result-cta').textContent).toBe('Come back tomorrow');
    expect(screen.getAllByTestId('pip').filter((p) => p.dataset['lit'] === 'true')).toHaveLength(0);
  });

  /**
   * Losing used to rebuild the same board in place — "Try this case again" was a free retry.
   * A front line cannot allow that (the whole layer is that a day is spent either way), so the
   * result's only action now leaves the fight entirely rather than handing back a fresh board.
   */
  it('returns to the map, rather than rebuilding the board, when a lost case\'s result is taken', async () => {
    await renderFight();
    act(() => { screen.getByTestId('start-wave').click(); });

    let seconds = 0;
    for (let frame = 0; frame < 4000 && screen.queryByTestId('result-cta') === null; frame += 1) {
      seconds += 1 / 30;
      tickFrame(seconds);
    }
    const cta = screen.queryByTestId('result-cta');
    if (cta === null) throw new Error('the case was expected to be lost with nothing built');

    act(() => { cta.click(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
  });

  /**
   * The brief's own required tests, verbatim: a clear holds the region and ends the day, and a
   * loss ends the day and lets the sickness move, rather than being a free retry.
   */
  it('ends the day and lets the sickness move when a case is lost', async () => {
    const { profile } = await renderFightLost();
    expect(profile.front.day).toBe(2);
    expect(profile.front.infected.length).toBeGreaterThan(1);
    // An ordinary loss is not the run ending — only the heart case does that (see below).
    expect(profile.front.lost).toBe(false);
  });

  /**
   * The one case where losing does not just cost a day: the heart has no next day to try again
   * on, so losing it has to leave a mark `endDay` alone would not — `front.lost`, which is the
   * only thing `isRunLost` reads. Driven through the real page rather than through `front.ts`
   * directly, because the fact this proves is that `FightPage` is the caller that makes the call.
   */
  it('marks the run lost, and keeps it lost, when the heart case is lost', async () => {
    await renderFight(`/play/${CASE_BY_ID.heart.id}`);
    playToResult();

    act(() => { screen.getByTestId('result-cta').click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(persistedProfile().front.lost).toBe(true);
  });

  /**
   * Reported from review: the loss was recorded by the result sheet's primary button alone, so
   * the *other* button on that same sheet — and browser Back, and any other way off the screen —
   * left the run alive with the heart still in `infected` and still offered by `hotCases`. The
   * ending was decided by which of two adjacent buttons was pressed.
   *
   * Back is the exit the sheet cannot take away, so it is the one this drives: the sheet's second
   * button is gone now (`ResultSheet` sets `canLeave: false` for the last stand, asserted below),
   * and a fix that only removed the button would leave this hole open.
   */
  it('marks the run lost when the last stand is left by Back rather than by the sheet', async () => {
    await renderFight(`/play/${CASE_BY_ID.heart.id}`, ['/', `/play/${CASE_BY_ID.heart.id}`]);
    playToResult();

    act(() => { routerHistoryRef.current?.goBack(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(persistedProfile().front.lost).toBe(true);
  });

  it('offers no way off a lost last stand except the one that ends the run', async () => {
    await renderFight(`/play/${CASE_BY_ID.heart.id}`);
    playToResult();

    expect(screen.queryByTestId('result-leave')).not.toBeInTheDocument();
    expect(screen.getByTestId('result-cta').textContent).toBe('End the run');
  });

  it('offers no way out of the final stand once it has begun, and still owes it after Back', async () => {
    localStorage.setItem(STORAGE_KEY, encode(bodyAtFinalStand()));
    await renderFight(`/play/${CASE_BY_ID.heart.id}`, ['/', `/play/${CASE_BY_ID.heart.id}`]);
    expect(captured.state?.heat?.toughness).toBeGreaterThan(0);
    expect(screen.getByTestId('leave')).toBeInTheDocument();
    act(() => { screen.getByTestId('start-wave').click(); });
    expect(screen.queryByTestId('leave')).not.toBeInTheDocument();

    act(() => { routerHistoryRef.current?.goBack(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(isFinalStand(persistedProfile().front)).toBe(true);
  });

  it('brings a later body to its final stand when the last region is won', async () => {
    const standing = bodyAtFinalStand();
    const node = nodeOf(CASE.id);
    localStorage.setItem(STORAGE_KEY, encode({
      ...standing,
      front: { ...standing.front, infected: [node], held: standing.front.held.filter((id) => id !== node) },
    }));
    const { profile } = await renderFightCleared();
    expect(isFinalStand(profile.front)).toBe(true);
    expect(isRunWon(profile.front)).toBe(false);
  });

  it('holds the region and ends the day when a case is cleared', async () => {
    const { profile } = await renderFightCleared();
    expect(profile.front.held).toHaveLength(1);
    expect(profile.front.day).toBe(2);
  });

  it('banks the clear and credits the strain, and persists it, when a case is won', async () => {
    await renderFight();
    if (captured.state === undefined) throw new Error('createSimState was never called');

    captured.state.totalKills = 42;
    captured.state.result = 'case';
    // Two frames: the first only establishes the previous timestamp (elapsed is always zero
    // on it), the second supplies the elapsed time the HUD publish timer needs to fire.
    tickFrame(0);
    tickFrame(0.2);

    const cta = screen.getByTestId('result-cta');
    expect(cta.textContent).toBe('Back to the body');
    act(() => { cta.click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/');
    const cleared = clearCase(PROFILE, CASE.id, 42);
    const expected: Profile = { ...cleared, front: gameEndDay(cleared.front, cleared.immunity) };
    expect(persistedProfile()).toEqual(expected);
  });

  /** Wins the case with these drafted in it, and leaves the sheet up. */
  async function winWith(drafted: readonly MutationId[], profile: Profile = PROFILE): Promise<void> {
    localStorage.setItem(STORAGE_KEY, encode(profile));
    await renderFight();
    const heat = captured.state?.heat;
    if (captured.state === undefined || heat === null || heat === undefined) throw new Error('the case has no fever');
    heat.mutations = [...profile.kept, ...drafted];
    captured.state.result = 'case';
    tickFrame(0);
    tickFrame(0.2);
  }

  async function goOn(): Promise<Profile> {
    act(() => { screen.getByTestId('result-cta').click(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    return persistedProfile();
  }

  it('hands the case its patient and what the body kept', async () => {
    const profile: Profile = { ...PROFILE, patient: 'toddler', kept: ['longArms'] };
    localStorage.setItem(STORAGE_KEY, encode(profile));
    await renderFight();
    expect(captured.heat).toMatchObject({ patient: 'toddler', kept: ['longArms'] });
    expect(screen.getByTestId('fight-kept')).toHaveTextContent(MUTATIONS.longArms.name);
  });

  it('keeps the chosen mutation along with everything else a win records', async () => {
    await winWith(['longArms', 'hotBlooded']);
    act(() => { screen.getByTestId('keep-hotBlooded').click(); });
    const profile = await goOn();
    expect(profile.kept).toEqual(['hotBlooded']);
    expect(profile.front.held).toContain(CASE.node);
    expect(profile.front.day).toBe(PROFILE.front.day + 1);
  });

  it('lets a win keep nothing', async () => {
    await winWith(['longArms']);
    const profile = await goOn();
    expect(profile.kept).toEqual([]);
    expect(profile.front.held).toContain(CASE.node);
  });

  it('waits to be told which to give up when every slot is full', async () => {
    const kept: readonly MutationId[] = ['bottomless', 'longArms', 'kissOfDeath'];
    await winWith(['hotBlooded'], { ...PROFILE, kept });
    act(() => { screen.getByTestId('keep-hotBlooded').click(); });
    expect(screen.getByTestId('result-cta')).toBeDisabled();

    act(() => { screen.getByTestId('replace-longArms').click(); });
    expect((await goOn()).kept).toEqual(['bottomless', 'hotBlooded', 'kissOfDeath']);
  });

  it('offers nothing to keep when the case is lost', async () => {
    await winWith(['longArms']);
    if (captured.state === undefined) throw new Error('createSimState was never called');
    captured.state.result = 'lost';
    tickFrame(0.4);
    tickFrame(0.6);
    expect(screen.queryByTestId('keep-picks')).not.toBeInTheDocument();
  });

  it('counts the tissue a toddler lost in the fight, not what it came without', async () => {
    localStorage.setItem(STORAGE_KEY, encode({ ...PROFILE, patient: 'toddler' }));
    await renderFight();
    if (captured.state === undefined) throw new Error('createSimState was never called');
    const opened = captured.state.tissue;
    expect(opened).toBeLessThan(TISSUE_PIPS);
    loseTissue(captured.state, TISSUE_PIPS, 'through');
    captured.state.result = 'lost';
    tickFrame(0);
    tickFrame(0.2);
    expect(screen.getByTestId('result-leaks').textContent).toBe(String(opened));
  });

  it('says that breaking the fever calms an allergy, once the count is nearly up', async () => {
    await renderFight('/play/sinus');
    if (captured.state?.heat == null) throw new Error('createSimState was never called with a fever');
    const { state } = captured;
    act(() => { screen.getByTestId('start-wave').click(); });
    state.heat = { ...captured.state.heat, temperature: FEVER_BURN_AT };
    tickFrame(0);
    tickFrame(0.2);
    expect(screen.getByTestId('board-hint')).not.toHaveTextContent('CALM');

    // The kill that takes the count there is also what makes the screen look again.
    state.inflammation = INFLAMMATION_PER_PIP - 1;
    state.waveKills += 1;
    tickFrame(0.4);
    tickFrame(0.6);
    expect(screen.getByTestId('board-hint')).toHaveTextContent('BREAK FEVER TO CALM');
  });

  it('shows an allergy its count all the time, and what the count came to on a loss', async () => {
    await renderFight('/play/sinus');
    if (captured.state === undefined) throw new Error('createSimState was never called');
    const { state } = captured;
    const count = (): string | null => screen.getByTestId('board-modifier').textContent;
    expect(count()).toBe(`INFLAMED 0/${String(INFLAMMATION_PER_PIP)}`);

    act(() => { screen.getByTestId('start-wave').click(); });
    for (let kills = 0; kills < INFLAMMATION_PER_PIP + 1; kills += 1) {
      applyInflammation(state);
      state.waveKills += 1;
      state.totalKills += 1;
    }
    tickFrame(0);
    tickFrame(0.2);
    expect(count()).toBe(`INFLAMED 1/${String(INFLAMMATION_PER_PIP)}`);

    // A later wave, so that the sheet has to count kills from the whole case, as it does tissue.
    state.waveKills = 0;
    state.result = 'lost';
    tickFrame(0.4);
    tickFrame(0.6);
    expect(screen.getByTestId('result-kills').textContent).toBe(String(INFLAMMATION_PER_PIP + 1));
    expect(screen.getByTestId('result-leaks').textContent).toBe('1');
    expect(screen.getByTestId('result-title').textContent).toBe('Your own body did this.');
  });

  it('sends a cell for a nap when it is tapped in a wave of an allergy case', async () => {
    await renderFight('/play/sinus');
    if (captured.state === undefined) throw new Error('createSimState was never called');
    const { state } = captured;
    tapSpot(board(), 0, CASE_BY_ID.sinus);
    act(() => { screen.getByTestId('start-wave').click(); });
    expect(screen.getByTestId('board-hint')).toHaveTextContent('NAP');

    tapSpot(board(), 0, CASE_BY_ID.sinus);
    expect(state.towers.map(isNapping)).toEqual([true]);
    // Not offered while the only cell there is cannot take another.
    tickFrame(0);
    expect(screen.getByTestId('board-hint')).not.toHaveTextContent('NAP');

    // A tap that comes too soon is answered rather than ignored, and changes nothing.
    const [before] = state.towers.map(({ nap }) => nap);
    tapSpot(board(), 0, CASE_BY_ID.sinus);
    expect(screen.getByTestId('board-hint')).toHaveTextContent(`NAPS AGAIN IN ${String(NAP_SECONDS + NAP_WAIT_SECONDS)}`);
    expect(state.towers.map(({ nap }) => nap)).toEqual([before]);
  });
});

describe('the tips of the first fight', () => {
  const tip = (): string => screen.queryByTestId('tip')?.textContent ?? 'no tips';

  beforeEach(() => { localStorage.removeItem(TIPS_KEY); });

  it('leads from the first cell to the first wave, by what is done', async () => {
    await renderFight();
    expect(tip()).toContain('Tap the glowing spot');
    expect(screen.getByTestId('tip')).toHaveAttribute('role', 'status');

    tapSpot(board(), Number(screen.getByTestId('tip-spot').dataset['spot']));
    tickFrame(0);
    expect(tip()).toContain('Pick Tag');
    expect(screen.getByTestId('dock-card-anti').dataset['tip']).toBe('true');

    act(() => { screen.getByTestId('dock-card-anti').click(); });
    expect(tip()).toContain('Place it');
    tapSpot(board(), Number(screen.getByTestId('tip-spot').dataset['spot']));
    expect(tip()).toContain('start the wave');
    expect(screen.queryByTestId('tip-spot')).toBeNull();
    expect(screen.getByTestId('start-wave').dataset['tip']).toBe('true');

    act(() => { screen.getByTestId('start-wave').click(); });
    expect(tip()).toBe('');
    expect(screen.getByTestId('board-hint')).toBeInTheDocument();
  });

  it('points at the fever once it is worth breaking, and is over for good when it is broken', async () => {
    await renderFight();
    const state = captured.state;
    if (state?.heat == null) throw new Error('no fever in this case');
    tapSpot(board(), 0);
    act(() => { screen.getByTestId('start-wave').click(); });
    addEnemy(state, 'staph', { tag: 5 });
    state.heat.temperature = FEVER_BURN_AT - 0.5;
    tickFrame(0);
    tickFrame(0.2);
    expect(tip()).toContain('Break the fever');
    expect(screen.getByTestId('break-fever').dataset['tip']).toBe('true');
    expect(localStorage.getItem(TIPS_KEY)).toBeNull();

    act(() => { screen.getByTestId('break-fever').click(); });
    tickFrame(0.25);
    expect(tip()).toBe('no tips');
    expect(localStorage.getItem(TIPS_KEY)).toBe('seen');
  });

  it('locks nothing: a player who ignores them can start the wave at once', async () => {
    await renderFight();
    act(() => { screen.getByTestId('start-wave').click(); });
    expect(screen.getByTestId('break-fever')).toBeInTheDocument();
  });

  it('ends them for good on "Skip tips"', async () => {
    await renderFight();
    act(() => { screen.getByTestId('skip-tips').click(); });
    expect(tip()).toBe('no tips');
    expect(screen.getByTestId('board-hint')).toBeInTheDocument();
    expect(localStorage.getItem(TIPS_KEY)).toBe('seen');
  });

  it.each<[string, Profile]>([
    ['a clear', { ...PROFILE, cleared: ['forearm'] }],
    ['a vaccine', { ...PROFILE, vaccines: ['staph'] }],
    ['a day behind it', { ...PROFILE, front: { ...PROFILE.front, day: 2 } }],
  ])('never shows them to a save with %s', async (_, profile) => {
    localStorage.setItem(STORAGE_KEY, encode(profile));
    await renderFight();
    expect(tip()).toBe('no tips');
  });
});

describe('the tips of the first allergy', () => {
  const tip = (): string => screen.queryByTestId('tip')?.textContent ?? 'no tips';

  beforeEach(() => { localStorage.removeItem(ALLERGY_TIPS_KEY); });

  it('shows the count while it is what the tip is about, and is not shown twice', async () => {
    await renderFight('/play/sinus');
    const { state } = captured;
    if (state === undefined) throw new Error('createSimState was never called');
    expect(tip()).toContain('Pollen is harmless');
    act(() => { screen.getByTestId('start-wave').click(); });
    expect(screen.getByTestId('board-hint')).toBeInTheDocument();

    applyInflammation(state);
    state.waveKills += 1;
    tickFrame(0);
    tickFrame(0.2);
    expect(tip()).toContain('Each kill inflames you');
    expect(screen.getByTestId('board-modifier').textContent).toBe(`INFLAMED 1/${String(INFLAMMATION_PER_PIP)}`);
    expect(localStorage.getItem(ALLERGY_TIPS_KEY)).toBe('seen');
    cleanup();

    await renderFight('/play/sinus');
    expect(tip()).toBe('no tips');
  });

  it('waits its turn behind the tips of the first fight, and skipping one does not skip the other', async () => {
    localStorage.removeItem(TIPS_KEY);
    await renderFight('/play/sinus');
    expect(tip()).toContain('Tap the glowing spot');
    act(() => { screen.getByRole('button', { name: 'Skip tips' }).click(); });
    expect(tip()).toBe('no tips');
    expect(localStorage.getItem(ALLERGY_TIPS_KEY)).toBeNull();
  });

  it('is only for a case with an allergy in it', async () => {
    await renderFight();
    expect(tip()).toBe('no tips');
  });
});
