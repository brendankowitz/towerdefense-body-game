/**
 * Whether the player has muted the game. It is kept under its own key rather than in the profile:
 * it belongs to the device, not to the body being defended, and putting it in the save would
 * change the save's shape for something a new run must not reset.
 *
 * Stored where progress is — Preferences on a device, localStorage on the web — and quiet on
 * failure both ways, since the worst of it is pressing the button again.
 */
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export const MUTE_KEY = 'body-defense:muted';

export async function loadMuted(): Promise<boolean> {
  try {
    if (!Capacitor.isNativePlatform()) return localStorage.getItem(MUTE_KEY) === 'true';
    return (await Preferences.get({ key: MUTE_KEY })).value === 'true';
  } catch {
    return false;
  }
}

export async function saveMuted(muted: boolean): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform()) localStorage.setItem(MUTE_KEY, String(muted));
    else await Preferences.set({ key: MUTE_KEY, value: String(muted) });
  } catch {
    // The choice holds for this fight either way.
  }
}
