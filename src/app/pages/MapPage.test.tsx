import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, useLocation } from 'react-router-dom';
import { MapPage } from './MapPage';
import { BODY_NODES, CASE_REGIONS } from '@game/content/body';
import { CASE_BY_ID } from '@game/content/cases';
import { PATIENTS } from '@game/content/patients';
import { SHORE_UP_COST } from '@game/content/rules';
import { hotCases, nodeOf } from '@game/front';
import { clearCase, createFreshProfile, sleep, strainRows, type Profile } from '@game/progression';
import { bodyAtFinalStand } from '@game/testing';
import { encode, STORAGE_KEY } from '@progress/ProgressRepository';
import { ProfileProvider } from '@app/state/ProfileProvider';
import type { BodyNodeId } from '@game/types';

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

async function renderMap() {
  const result = render(
    <ProfileProvider>
      <MemoryRouter initialEntries={['/']}>
        <MapPage />
        <Route component={LocationProbe} />
      </MemoryRouter>
    </ProfileProvider>,
  );
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return result;
}

const PROFILE = createFreshProfile();
const TODAY = hotCases(PROFILE.front).map((id) => CASE_BY_ID[id]);

beforeEach(() => {
  localStorage.clear();
});

describe('MapPage', () => {
  it('shows the day and the bank from the profile', async () => {
    await renderMap();
    expect(screen.getByText(`DAY ${String(PROFILE.front.day)} · MORNING`)).toBeInTheDocument();
    expect(screen.getByTestId('bank').textContent).toBe(String(PROFILE.bank));
  });

  /**
   * The denominator is the promise the map makes, so it counts the regions a case can be fought
   * over and not every circle drawn: a joint is pass-through and no season will ever hold one.
   *
   * Counted here from `BODY_NODES` rather than read off `CASE_REGIONS`, which is what the page
   * itself uses. Reading the same derived list would make this move whenever that list did — the
   * expectation would follow the code it is meant to hold, and a `CASE_REGIONS` that quietly went
   * back to counting joints would still pass. Two independent counts is the whole of the check.
   */
  it('reports regions held against the regions a case can be fought over', async () => {
    await renderMap();
    const regions = BODY_NODES.filter((n) => n.core !== true && n.connective !== true);

    expect(regions.length).toBeLessThan(BODY_NODES.length);
    expect(screen.getByTestId('held-count').textContent).toBe(
      `${String(PROFILE.front.held.length)} / ${String(regions.length)}`,
    );
  });

  /**
   * The numerator counts ground the body has, not cases it once won. `cleared` never shrinks, so
   * a run that cleared a region and then lost it back reads as still holding it — the map's
   * headline number disagreeing with the wall list two hundred pixels below it and with the
   * ending, both of which read `front.held`.
   */
  it('stops counting a region once the sickness has retaken it', async () => {
    const fresh = createFreshProfile();
    const [firstHot] = hotCases(fresh.front);
    if (firstHot === undefined) throw new Error('fixture expects an open front');
    const cleared = clearCase(fresh, firstHot, 0);
    const node = nodeOf(firstHot);
    const retaken: Profile = {
      ...cleared,
      front: { ...cleared.front, held: [], infected: [...cleared.front.infected, node] },
    };

    expect(retaken.cleared).toContain(firstHot);
    localStorage.setItem(STORAGE_KEY, encode(retaken));
    await renderMap();

    expect(screen.getByTestId('held-count').textContent).toMatch(/^0 \//);
    expect(screen.queryByTestId('wall-list')).not.toBeInTheDocument();
  });

  /** A fresh body opens with exactly one door under attack — this is the fixture, not a guess. */
  it('lists the case at the door the front line opened on as today\'s choice', async () => {
    await renderMap();
    expect(TODAY).toHaveLength(1);
    const only = TODAY[0];
    if (only === undefined) throw new Error('fixture expects an open front');
    expect(screen.getByText(only.title)).toBeInTheDocument();
  });

  it('navigates to the brief when a day choice is tapped', async () => {
    await renderMap();
    const only = TODAY[0];
    if (only === undefined) throw new Error('fixture expects an open front');
    fireEvent.click(screen.getByTestId(`pick-${only.id}`));
    expect(screen.getByTestId('location').textContent).toBe(`/brief/${only.id}`);
  });

  it('navigates to the brief when the region under attack is tapped on the map', async () => {
    await renderMap();
    const only = TODAY[0];
    if (only === undefined) throw new Error('fixture expects an open front');
    fireEvent.click(screen.getByTestId(`map-node-${only.node}`));
    expect(screen.getByTestId('location').textContent).toBe(`/brief/${only.id}`);
  });

  it('navigates to the season screen when "Season" is tapped', async () => {
    await renderMap();
    fireEvent.click(screen.getByText('Season'));
    expect(screen.getByTestId('location').textContent).toBe('/season');
  });

  it('shows one immunity chip per strain from strainRows, with its exact progress', async () => {
    await renderMap();
    const rows = strainRows(PROFILE);
    expect(screen.getAllByTestId(/^map-strain-/)).toHaveLength(rows.length);
    for (const row of rows) {
      const chip = screen.getByTestId(`map-strain-${row.key}`);
      expect(chip).toHaveAttribute('data-held', String(row.held));
      expect(chip.querySelector('.map-progress-value')?.textContent).toBe(row.progress);
    }
  });

  it('navigates to the immunity screen when the progress card is tapped', async () => {
    await renderMap();
    fireEvent.click(screen.getByTestId('map-progress'));
    expect(screen.getByTestId('location').textContent).toBe('/immunity');
  });

  /**
   * A fresh body opens with `FRESH_PROFILE.bank = 240` and `SHORE_UP_COST = 120`, so shoring up
   * is affordable from day one — the map has no held ground yet to offer it on, though, which is
   * what this actually proves: the affordance is gated on ground held, not only on the bank.
   */
  it('offers no shore up affordance before any ground is held', async () => {
    await renderMap();
    expect(PROFILE.bank).toBeGreaterThanOrEqual(SHORE_UP_COST);
    expect(screen.queryByText('SHORE UP')).not.toBeInTheDocument();
    expect(screen.queryByTestId('wall-list')).not.toBeInTheDocument();
  });

  /**
   * With nothing on fire there is nothing to fight into, but the day still has to end — the
   * sickness does not wait for the player to have something to do.
   */
  it('sleeps until something needs the player, and says how long that was', async () => {
    const quiet: Profile = { ...createFreshProfile(), front: { ...createFreshProfile().front, infected: [] } };
    localStorage.setItem(STORAGE_KEY, encode(quiet));

    await renderMap();
    expect(screen.queryByTestId('day-choices')).not.toBeInTheDocument();
    expect(screen.getByText(`DAY ${String(quiet.front.day)} · MORNING`)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('sleep'));
    await act(async () => { await Promise.resolve(); });

    const { days, profile: after } = sleep(quiet);
    expect(screen.getByRole('status')).toHaveTextContent(
      new RegExp(`^DAY ${String(after.front.day)} · SLEPT ${String(days)} DAY`),
    );
  });

  /**
   * `BodyMap`'s root is `<svg role="img">`, which flattens everything inside it for assistive
   * technology — so the map's own "SHORE UP" hint can never be the real control. These tests
   * cover the real one: a focusable button in the page's own DOM, next to the day's choices,
   * whose visible (and so accessible) name states the region and what it costs, with the wall's
   * countdown reachable as ordinary text beside it rather than only as a mark on the picture.
   */
  describe('shoring up a wall', () => {
    function heldProfile(): { readonly profile: Profile; readonly node: BodyNodeId; readonly title: string } {
      const fresh = createFreshProfile();
      const [firstHot] = hotCases(fresh.front);
      if (firstHot === undefined) throw new Error('fixture expects an open front');
      return {
        profile: clearCase(fresh, firstHot, 0),
        node: nodeOf(firstHot),
        title: CASE_BY_ID[firstHot].title,
      };
    }

    it('lists a real, focusable control naming the region held and what it costs', async () => {
      const { profile, node, title } = heldProfile();
      localStorage.setItem(STORAGE_KEY, encode(profile));
      await renderMap();

      expect(screen.getByRole('button', { name: `Shore up ${title} · ${String(SHORE_UP_COST)}` }))
        .toBeInTheDocument();
      expect(screen.getByTestId(`wall-${node}`)).toHaveTextContent('Holding');
    });

    it('spends the bank, reinforces the wall and moves the day when the control is activated', async () => {
      const { profile, node } = heldProfile();
      localStorage.setItem(STORAGE_KEY, encode(profile));
      await renderMap();

      fireEvent.click(screen.getByTestId(`shoreup-${node}`));
      await act(async () => { await Promise.resolve(); });

      expect(screen.getByTestId('bank').textContent).toBe(String(profile.bank - SHORE_UP_COST));
      expect(screen.getByTestId(`wall-${node}`)).toHaveTextContent('day');
      // Reinforcing costs exactly as much of the day as fighting does — the wall growing on its
      // own proves nothing about that; only the header's own day count does.
      expect(screen.getByText(`DAY ${String(profile.front.day + 1)} · MORNING`)).toBeInTheDocument();
    });

    it('still lists the wall, and its countdown as reachable text, when the bank cannot afford it', async () => {
      const { profile, node } = heldProfile();
      localStorage.setItem(STORAGE_KEY, encode({ ...profile, bank: SHORE_UP_COST - 1 }));
      await renderMap();

      expect(screen.getByTestId(`wall-${node}`)).toHaveTextContent('Holding');
      expect(screen.queryByTestId(`shoreup-${node}`)).not.toBeInTheDocument();
    });
  });

  it('says the sickness waits at the heart, and sells no walls, once every region is held', async () => {
    localStorage.setItem(STORAGE_KEY, encode({ ...bodyAtFinalStand(), bank: SHORE_UP_COST }));
    await renderMap();

    expect(screen.getByTestId('pick-heart')).toHaveTextContent('It waits here until you are ready.');
    expect(screen.getByTestId('wall-list')).toBeInTheDocument();
    expect(screen.queryByText(/^Shore up/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('sleep')).not.toBeInTheDocument();
    expect(screen.queryByTestId('run-won')).not.toBeInTheDocument();
  });

  /**
   * `isRunLost` used to be read by nothing in the app — a run could reach the core and the map
   * would keep offering the day's choices forever, with no signal the body was gone. This is
   * the one place that reads it.
   */
  describe('when the run is lost', () => {
    /**
     * `lost` is what makes this a lost run, not `infected` — the sickness merely reaching the
     * core is the last stand starting, not the run ending (`front.ts`). `'heart'` is kept in
     * `infected` anyway because that is what a genuinely lost run looks like: the last stand was
     * fought there and lost, so the sickness is still standing on it.
     */
    function lostProfile(): Profile {
      const fresh = createFreshProfile();
      const [firstHot] = hotCases(fresh.front);
      if (firstHot === undefined) throw new Error('fixture expects an open front');
      return {
        ...fresh,
        front: { ...fresh.front, infected: ['heart', nodeOf(firstHot)], lost: true },
      };
    }

    it('says the sickness reached the heart and offers only starting a new body', async () => {
      localStorage.setItem(STORAGE_KEY, encode(lostProfile()));
      await renderMap();

      expect(screen.getByTestId('run-lost')).toHaveTextContent('The sickness reached the heart');
      expect(screen.queryByTestId('day-choices')).not.toBeInTheDocument();
      expect(screen.queryByTestId('wall-list')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sleep')).not.toBeInTheDocument();
      expect(screen.queryByText('Season')).not.toBeInTheDocument();
      expect(screen.getByTestId('reset-run')).toHaveTextContent('Start a new body');
    });

    it('does not let a map node lead to a fight once the run is lost', async () => {
      const lost = lostProfile();
      localStorage.setItem(STORAGE_KEY, encode(lost));
      await renderMap();

      const [, hotNode] = lost.front.infected;
      if (hotNode === undefined) throw new Error('fixture expects a second hot node');
      fireEvent.click(screen.getByTestId(`map-node-${hotNode}`));

      expect(screen.getByTestId('location').textContent).toBe('/');
    });

    it('asks whose body it is when a new one is started', async () => {
      localStorage.setItem(STORAGE_KEY, encode(lostProfile()));
      await renderMap();
      fireEvent.click(screen.getByTestId('reset-run'));
      expect(screen.getByTestId('location').textContent).toBe('/new-body');
    });
  });

  /**
   * The ending the design calls the goal, and the majority outcome at the shipped constants. It
   * had no reader anywhere in the app: a won run drew as "All clear" over a Sleep button the
   * player could press for the rest of time.
   */
  describe('when the run is won', () => {
    function wonProfile(): Profile {
      const fresh = createFreshProfile();
      return {
        ...fresh,
        front: { ...fresh.front, infected: [], held: CASE_REGIONS.map((node) => node.id) },
      };
    }

    it('says the body holds every region and offers only starting a new body', async () => {
      localStorage.setItem(STORAGE_KEY, encode(wonProfile()));
      await renderMap();

      expect(screen.getByTestId('run-won')).toHaveTextContent('The body holds every region');
      expect(screen.getByTestId('run-won')).toHaveTextContent('The sickness has nowhere left to be');
      expect(screen.queryByTestId('run-lost')).not.toBeInTheDocument();
      expect(screen.queryByTestId('day-choices')).not.toBeInTheDocument();
      expect(screen.queryByTestId('wall-list')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sleep')).not.toBeInTheDocument();
      expect(screen.queryByText('Season')).not.toBeInTheDocument();
      expect(screen.getByTestId('reset-run')).toHaveTextContent('Start a new body');
    });

    it('counts every region as held', async () => {
      localStorage.setItem(STORAGE_KEY, encode(wonProfile()));
      await renderMap();

      const total = String(CASE_REGIONS.length);
      expect(screen.getByTestId('held-count').textContent).toBe(`${total} / ${total}`);
    });

    it('asks whose body it is when a new one is started', async () => {
      localStorage.setItem(STORAGE_KEY, encode(wonProfile()));
      await renderMap();
      fireEvent.click(screen.getByTestId('reset-run'));
      expect(screen.getByTestId('location').textContent).toBe('/new-body');
    });
  });

  it('says whose body it is', async () => {
    localStorage.setItem(STORAGE_KEY, encode({ ...PROFILE, patient: 'toddler' }));
    const { container } = await renderMap();
    expect(screen.getByTestId('patient').textContent).toBe(PATIENTS.toddler.name);
    expect(container.querySelector('[data-patient="toddler"]')).toBeInTheDocument();
  });
});
