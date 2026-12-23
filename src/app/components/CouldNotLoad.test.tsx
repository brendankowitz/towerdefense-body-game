import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CouldNotLoad } from './CouldNotLoad';

const broken = new Error('a screen broke');
function Broken(): never { throw broken; }

afterEach(() => { vi.restoreAllMocks(); });

describe('CouldNotLoad', () => {
  it('stays out of the way while nothing is wrong', () => {
    render(<CouldNotLoad><p>the game</p></CouldNotLoad>);
    expect(screen.getByText('the game')).toBeInTheDocument();
    expect(screen.queryByTestId('could-not-load')).not.toBeInTheDocument();
  });

  it('offers a way on when a screen breaks, reports the error, and reloads only when asked', () => {
    const reported = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onRetry = vi.fn();
    render(<CouldNotLoad onRetry={onRetry}><Broken /></CouldNotLoad>);

    expect(screen.getByTestId('could-not-load')).toBeInTheDocument();
    expect(reported.mock.calls.flat()).toContain(broken);
    expect(onRetry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
