import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EnergyPill } from './EnergyPill';

const PRICE = 150;

describe('EnergyPill', () => {
  it('says what was paid in place of tissue, and stays quiet about any other spending', () => {
    const { rerender } = render(<EnergyPill energy={500} reservesSpent={1} tissuePrice={PRICE} />);
    rerender(<EnergyPill energy={400} reservesSpent={1} tissuePrice={PRICE} />);
    expect(screen.queryByTestId('energy-paid')).not.toBeInTheDocument();

    rerender(<EnergyPill energy={250} reservesSpent={2} tissuePrice={PRICE} />);
    expect(screen.getByTestId('energy-paid')).toHaveTextContent(`−${String(PRICE)}`);
  });

  it('adds up what one leak cost when it cost more than one tissue', () => {
    const { rerender } = render(<EnergyPill energy={500} reservesSpent={0} tissuePrice={PRICE} />);
    rerender(<EnergyPill energy={200} reservesSpent={2} tissuePrice={PRICE} />);
    expect(screen.getByTestId('energy-paid')).toHaveTextContent(`−${String(PRICE * 2)}`);
  });
});
