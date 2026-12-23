import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UNIT_KEY } from './unitPreference';

// A fresh module each time, which is what closing the game and opening it again is.
async function openGame() {
  vi.resetModules();
  const { useThermometer } = await import('./temperature');
  function Reading({ name }: { readonly name: string }) {
    const { reading, words, switchUnit } = useThermometer();
    return <button type="button" data-testid={name} onClick={switchUnit}>{`${reading(37)} ${words('at 40°')}`}</button>;
  }
  const show = async () => {
    const view = render(<><Reading name="gauge" /><Reading name="card" /></>);
    await act(async () => { await Promise.resolve(); });
    return view;
  };
  // Shown again in the same game, as after a screen with no temperature on it.
  return { ...await show(), showAgain: show };
}

const CELSIUS = '37.0° at 40°';
const FAHRENHEIT = '98.6° at 104°';

describe('switching the unit by hand', () => {
  beforeEach(() => { localStorage.clear(); });

  it.each([['en-GB', CELSIUS, FAHRENHEIT], ['en-US', FAHRENHEIT, CELSIUS]])(
    'starts from the region of %s, turns every temperature at once, and is remembered',
    async (language, first, second) => {
      const spy = vi.spyOn(navigator, 'language', 'get').mockReturnValue(language);
      const { unmount } = await openGame();
      expect(screen.getByTestId('gauge')).toHaveTextContent(first);
      expect(localStorage.getItem(UNIT_KEY)).toBeNull();

      fireEvent.click(screen.getByTestId('gauge'));
      expect(screen.getByTestId('gauge')).toHaveTextContent(second);
      expect(screen.getByTestId('card')).toHaveTextContent(second);
      unmount();

      const again = await openGame();
      expect(screen.getByTestId('gauge')).toHaveTextContent(second);
      fireEvent.click(screen.getByTestId('gauge'));
      expect(screen.getByTestId('gauge')).toHaveTextContent(first);
      again.unmount();
      spy.mockRestore();
    },
  );

  it('keeps the choice until the game is closed, even when it could not be saved', async () => {
    localStorage.setItem(UNIT_KEY, 'fahrenheit');
    const { unmount, showAgain } = await openGame();
    expect(screen.getByTestId('gauge')).toHaveTextContent(FAHRENHEIT);

    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    fireEvent.click(screen.getByTestId('gauge'));
    unmount();
    await showAgain();
    expect(full).toHaveBeenCalled();
    expect(screen.getByTestId('gauge')).toHaveTextContent(CELSIUS);
    full.mockRestore();
  });

  it('goes by the region when what is stored is not a unit', async () => {
    const spy = vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    localStorage.setItem(UNIT_KEY, 'kelvin');
    await openGame();
    expect(screen.getByTestId('gauge')).toHaveTextContent(CELSIUS);
    spy.mockRestore();
  });
});
