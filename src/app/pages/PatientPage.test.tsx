import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { PATIENTS, PATIENT_ORDER } from '@game/content/patients';
import { IMMUNITY_MAX, LAST_STAND_FROM } from '@game/content/rules';
import { STRAIN_NAME, STRAIN_ROWS } from '@game/content/vaccines';
import { clearCase, createFreshProfile, type Profile } from '@game/progression';
import { STORAGE_KEY, encode } from '@progress/ProgressRepository';
import { ProfileProvider } from '@app/state/ProfileProvider';
import { PatientPage } from './PatientPage';

const PLAYED = clearCase(createFreshProfile(), 'forearm', 3);

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}

async function settle(): Promise<void> {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

async function renderChoice(profile: Profile = PLAYED): Promise<ReturnType<typeof render>> {
  localStorage.setItem(STORAGE_KEY, encode(profile));
  const result = render(
    <ProfileProvider>
      <MemoryRouter initialEntries={['/new-body']}>
        <PatientPage />
        <Route component={LocationProbe} />
      </MemoryRouter>
    </ProfileProvider>,
  );
  await settle();
  return result;
}

function stored(): Profile {
  return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { profile: Profile }).profile;
}

beforeEach(() => { localStorage.clear(); });

describe('PatientPage', () => {
  it('shows every patient by name, with what is good and bad about each', async () => {
    await renderChoice();
    for (const id of PATIENT_ORDER) {
      const card = screen.getByTestId(`patient-${id}`);
      expect(card).toHaveTextContent(PATIENTS[id].name);
      expect(card).toHaveTextContent(PATIENTS[id].text);
      expect(card.querySelector(`[data-patient="${id}"]`)).toBeInTheDocument();
    }
  });

  it('starts the one tapped from nothing and goes to the body', async () => {
    await renderChoice({ ...PLAYED, kept: ['longArms'] });
    fireEvent.click(screen.getByTestId('patient-toddler'));
    await settle();

    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(stored()).toMatchObject({ patient: 'toddler', kept: [], cleared: [], kills: 0 });
    expect(stored().front.day).toBe(1);
  });

  it('shows the vaccines that come along, and starts the new body with them and nothing else learned', async () => {
    await renderChoice({ ...PLAYED, immunity: { staph: 2, film: IMMUNITY_MAX, virus: 0 }, vaccines: ['film'] });
    expect(screen.getByTestId('vaccine-list')).toHaveTextContent(STRAIN_NAME.film);
    expect(screen.queryByTestId('vaccine-staph')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('patient-ordinary'));
    await settle();
    expect(stored().vaccines).toEqual(['film']);
    expect(stored().immunity).toEqual({ ...PATIENTS.ordinary.immunity, film: IMMUNITY_MAX });
  });

  it('says what the vaccines are worth now, and warns of a last stand only when one is coming', async () => {
    const { unmount } = await renderChoice({ ...PLAYED, vaccines: ['film'] });
    expect(screen.getByTestId('vaccine-note')).toHaveTextContent('no longer keeps outbreaks away');
    expect(screen.getByTestId('vaccine-note')).not.toHaveTextContent('last stand');
    unmount();
    localStorage.clear();
    await renderChoice({ ...PLAYED, vaccines: STRAIN_ROWS.slice(0, LAST_STAND_FROM).map((row) => row.key) });
    expect(screen.getByTestId('vaccine-note')).toHaveTextContent('Expect a last stand at the heart');
  });

  it('says nothing about vaccines before there are any', async () => {
    await renderChoice();
    expect(screen.queryByTestId('vaccine-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('vaccine-note')).not.toBeInTheDocument();
  });

  it('gives nothing up for going back', async () => {
    await renderChoice();
    fireEvent.click(screen.getByTestId('keep-body'));
    await settle();
    expect(screen.getByTestId('location').textContent).toBe('/');
    expect(stored()).toEqual(PLAYED);
  });

  it('warns that a body still being played would end, and only then', async () => {
    await renderChoice();
    expect(screen.getByText(/ends the body/)).toBeInTheDocument();
  });

  it('gives no such warning once the body is already lost', async () => {
    await renderChoice({ ...PLAYED, front: { ...PLAYED.front, lost: true } });
    expect(screen.queryByText(/ends the body/)).not.toBeInTheDocument();
  });
});
