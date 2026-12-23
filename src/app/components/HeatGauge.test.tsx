import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BODY_TEMPERATURE, FEVER_BREAK_FROM, FEVER_BURN_AT, FEVER_MAX } from '@game/content/rules';
import { HeatGauge } from './HeatGauge';

function gauge(temperature: number, relief = false) {
  const { container, unmount } = render(<HeatGauge temperature={temperature} relief={relief} />);
  const part = (name: string): HTMLElement => {
    const found = container.querySelector<HTMLElement>(`.${name}`);
    if (found === null) throw new Error(`no ${name}`);
    return found;
  };
  const seen = {
    level: screen.getByTestId('heat').dataset.level,
    red: parseFloat(part('heat-fill').style.width),
    canBreak: parseFloat(part('heat-break').style.left),
    burns: parseFloat(part('heat-burn').style.left),
    says: screen.getByRole('status').textContent,
  };
  unmount();
  return seen;
}

describe('HeatGauge', () => {
  it('fills from the bulb to the end of the tube', () => {
    expect(gauge(BODY_TEMPERATURE).red).toBe(0);
    expect(gauge(FEVER_MAX).red).toBeCloseTo(100);
  });

  it('reaches each mark exactly when that thing becomes true', () => {
    const breakable = gauge(FEVER_BREAK_FROM);
    expect(breakable.red).toBe(breakable.canBreak);
    expect(breakable.level).toBe('fever');
    const burning = gauge(FEVER_BURN_AT);
    expect(burning.red).toBe(burning.burns);
    expect(burning.level).toBe('burning');
    expect(burning.says).toBe('BURNING TISSUE');
  });

  it('says the cells are still fast once a fever is broken, and nothing at rest', () => {
    expect(gauge(BODY_TEMPERATURE, true).says).toBe('CELLS STILL FAST');
    expect(gauge(BODY_TEMPERATURE).says).toBe('');
  });
});
