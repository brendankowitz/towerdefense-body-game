/**
 * The unit the player chose to read a temperature in, or null while they have not. Kept under its own
 * key, as the mute is and for the same reasons: it is about the player and not the body.
 *
 * Quiet on failure both ways. The worst of it is choosing again.
 */
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export type Unit = 'celsius' | 'fahrenheit';

export const UNIT_KEY = 'body-defense:temperature-unit';

function known(value: string | null): Unit | null {
  return value === 'celsius' || value === 'fahrenheit' ? value : null;
}

export async function loadUnit(): Promise<Unit | null> {
  try {
    if (!Capacitor.isNativePlatform()) return known(localStorage.getItem(UNIT_KEY));
    return known((await Preferences.get({ key: UNIT_KEY })).value);
  } catch {
    return null;
  }
}

export async function saveUnit(unit: Unit): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform()) localStorage.setItem(UNIT_KEY, unit);
    else await Preferences.set({ key: UNIT_KEY, value: unit });
  } catch {
    // The choice holds until the game is closed either way.
  }
}
