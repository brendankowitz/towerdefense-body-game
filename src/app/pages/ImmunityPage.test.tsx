import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, useLocation } from 'react-router-dom';
import { ImmunityPage } from './ImmunityPage';
import { clearCase, createFreshProfile, strainRows } from '@game/progression';
import { CASE_BY_ID } from '@game/content/cases';
import { VACCINES } from '@game/content/vaccines';
import { encode, STORAGE_KEY } from '@progress/ProgressRepository';
import { ProfileProvider } from '@app/state/ProfileProvider';

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

async function renderImmunity() {
  const result = render(
    <ProfileProvider>
      <MemoryRouter initialEntries={['/immunity']}>
        <Route exact path="/immunity" component={ImmunityPage} />
        <Route component={LocationProbe} />
      </MemoryRouter>
    </ProfileProvider>,
  );
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return result;
}

const PROFILE = createFreshProfile();

beforeEach(() => {
  localStorage.clear();
});

describe('ImmunityPage', () => {
  it('renders one strain card per row the fresh profile produces', async () => {
    await renderImmunity();
    const rows = strainRows(PROFILE);
    for (const row of rows) {
      expect(screen.getByTestId(`strain-${row.key}`)).toHaveTextContent(row.name);
    }
  });

  it('shows a fresh profile as fully unvaccinated', async () => {
    await renderImmunity();
    expect(screen.queryByTestId('kept-for-good')).not.toBeInTheDocument();
    const learning = screen.getByTestId('this-body');
    for (const row of strainRows(PROFILE)) expect(learning.contains(screen.getByTestId(`strain-${row.key}`))).toBe(true);
  });

  it('lists every vaccine that comes with clearing cases', async () => {
    await renderImmunity();
    expect(screen.getAllByTestId('vaccine-row')).toHaveLength(VACCINES.length);
  });

  it("shows the fresh profile's run stats", async () => {
    await renderImmunity();
    expect(screen.getByTestId('stat-days').textContent).toBe(String(PROFILE.front.day));
    expect(screen.getByTestId('stat-kills').textContent).toBe(String(PROFILE.kills));
    expect(screen.getByTestId('stat-regions').textContent).toBe(String(PROFILE.cleared.length));
  });

  it('navigates to the season screen when "The season so far" is tapped', async () => {
    await renderImmunity();
    fireEvent.click(screen.getByText('The season so far'));
    expect(screen.getByTestId('location').textContent).toBe('/season');
  });

  it('asks whose body it is before anything is given up', async () => {
    const played = clearCase(PROFILE, CASE_BY_ID.forearm.id, 3);
    localStorage.setItem(STORAGE_KEY, encode(played));
    await renderImmunity();

    fireEvent.click(screen.getByTestId('reset-run'));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId('location').textContent).toBe('/new-body');
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { profile?: unknown };
    expect(stored.profile).toEqual(played);
  });
});
