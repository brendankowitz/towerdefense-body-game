import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Season } from './Season';
import { CASES } from '@game/content/cases';
import type { SeasonRow } from '@game/progression';

const drawn = CASES.find((definition) => definition.poster !== undefined);
const undrawn = CASES.find((definition) => definition.poster === undefined);
if (drawn === undefined || undrawn === undefined) throw new Error('the season needs a case with a germ and one without');

const season: readonly SeasonRow[] = [
  { id: drawn.id, name: drawn.title, region: 'Forearm', status: 'Holding', state: 'done' },
  { id: undrawn.id, name: undrawn.title, region: 'Foot', status: 'Under attack', state: 'now' },
];

const noop = () => undefined;

describe('Season', () => {
  it('states the day the run has reached', () => {
    render(<Season day={11} season={season} onImmunityClick={noop} onMapClick={noop} />);
    expect(screen.getByText('SEASON · DAY 11')).toBeInTheDocument();
  });

  it('gives each entry one row, in order, with its name, region and status', () => {
    render(<Season day={11} season={season} onImmunityClick={noop} onMapClick={noop} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(season.length);
    season.forEach((entry, index) => {
      expect(rows[index]).toHaveTextContent(entry.name);
      expect(rows[index]).toHaveTextContent(entry.region);
      expect(rows[index]).toHaveTextContent(entry.status);
      expect(rows[index]).toHaveAttribute('data-state', entry.state);
    });
  });

  it('shows the germ a case is about, and its rule where no one germ stands for it', () => {
    render(<Season day={11} season={season} onImmunityClick={noop} onMapClick={noop} />);
    const [first, second] = screen.getAllByTestId('season-row');
    expect(first?.querySelector(`[data-character="${String(drawn.poster)}"]`)).not.toBeNull();
    expect(second?.querySelector('[data-character]')).toBeNull();
    expect(second?.querySelector('svg')).not.toBeNull();
  });

  it('says so when nothing has happened', () => {
    render(<Season day={1} season={[]} onImmunityClick={noop} onMapClick={noop} />);
    expect(screen.queryAllByTestId('season-row')).toHaveLength(0);
    expect(screen.getByText(/Nothing yet/)).toBeInTheDocument();
  });

  it('leads to immunity and back to the body', () => {
    const onImmunityClick = vi.fn();
    const onMapClick = vi.fn();
    render(<Season day={11} season={season} onImmunityClick={onImmunityClick} onMapClick={onMapClick} />);
    fireEvent.click(screen.getByText('Immunity'));
    fireEvent.click(screen.getByText('Back to the body'));
    expect(onImmunityClick).toHaveBeenCalledOnce();
    expect(onMapClick).toHaveBeenCalledOnce();
  });

  it('uses no exclamation marks and no emoji', () => {
    const { container } = render(<Season day={11} season={season} onImmunityClick={noop} onMapClick={noop} />);
    expect(container.textContent).not.toMatch(/!/);
    expect(container.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
