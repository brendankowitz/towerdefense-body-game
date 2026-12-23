/**
 * Whether the tips of the first fight are over for good. Kept under its own key, as the mute is and
 * for the same reasons: it is about the player and not the body, and it can never harm a save.
 *
 * Quiet on failure both ways. The worst of it is a tip shown twice, with its own button to end it.
 */
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { Profile } from '@game/progression';

export const TIPS_KEY = 'body-defense:tips';
const SEEN = 'seen';

/** A body nothing has happened to yet, whose player has brought nothing from an earlier one. */
export function isUntouched(profile: Profile): boolean {
  return profile.front.day === 1 && profile.cleared.length === 0 && profile.vaccines.length === 0;
}

export async function loadTipsSeen(): Promise<boolean> {
  try {
    if (!Capacitor.isNativePlatform()) return localStorage.getItem(TIPS_KEY) === SEEN;
    return (await Preferences.get({ key: TIPS_KEY })).value === SEEN;
  } catch {
    return false;
  }
}

export async function saveTipsSeen(): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform()) localStorage.setItem(TIPS_KEY, SEEN);
    else await Preferences.set({ key: TIPS_KEY, value: SEEN });
  } catch {
    // They are over for this fight either way.
  }
}
