import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CASE_REGIONS } from '@game/content/body';
import { createFreshProfile, type Profile } from '@game/progression';
import { RunEnding } from './RunEnding';

const fresh = createFreshProfile();
const PROFILE: Profile = {
  ...fresh, patient: 'toddler', kills: 412, front: { ...fresh.front, held: ['forearm', 'throat'], day: 9 },
};

function ending(won: boolean, profile = PROFILE) {
  return render(<RunEnding won={won} profile={profile} onNewBody={vi.fn()} />).container;
}

describe('RunEnding', () => {
  it('shows the patient cheering, under confetti, when the body is won', () => {
    const page = ending(true);
    expect(page.querySelector('[data-patient="toddler"]')).toHaveAttribute('data-mood', 'cheering');
    expect(page.querySelector('.confetti')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the patient poorly, and throws nothing, when the body is lost', () => {
    const page = ending(false);
    expect(page.querySelector('[data-patient="toddler"]')).toHaveAttribute('data-mood', 'poorly');
    expect(page.querySelector('.confetti')).toBeNull();
  });

  it('says how the run went', () => {
    ending(true);
    for (const [name, value] of [['Days', '9'], ['Germs beaten', '412'], ['Regions held', `2 / ${String(CASE_REGIONS.length)}`]] as const) {
      expect(screen.getByText(name).parentElement).toHaveTextContent(value);
    }
  });

  it('names what goes along to the next body', () => {
    ending(false, { ...PROFILE, vaccines: ['staph'] });
    expect(screen.getByTestId('vaccine-staph')).toHaveTextContent('Tetanus');
  });
});
