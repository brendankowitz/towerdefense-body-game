/**
 * What the player has done about the daily fight. Kept under its own key, as the mute is and for the
 * same reasons: it is about the player and not the body, and it can never harm a save.
 */
import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { NO_DAILY, type DailyRecord } from '@game/daily';

export const DAILY_KEY = 'body-defense:daily';

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isCount = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 0;

/** Whatever was stored, or a clean record when it cannot be read: the worst of it is a lost streak. */
export function parseDaily(stored: string | null): DailyRecord {
  if (stored === null) return NO_DAILY;
  try {
    const { key, tries, waves, best, streak, lastWon } = JSON.parse(stored) as Record<string, unknown>;
    if (!isDay(key) || !isCount(tries) || !isCount(streak) || !(lastWon === null || isDay(lastWon))) return NO_DAILY;
    if (!Array.isArray(waves) || !waves.every((mark) => mark === 'whole' || mark === 'hurt')) return NO_DAILY;
    // Not there on a day that was won before there were scores.
    return { key, tries, waves, best: isCount(best) ? best : 0, streak, lastWon };
  } catch {
    return NO_DAILY;
  }
}

async function load(): Promise<DailyRecord> {
  try {
    if (!Capacitor.isNativePlatform()) return parseDaily(localStorage.getItem(DAILY_KEY));
    return parseDaily((await Preferences.get({ key: DAILY_KEY })).value);
  } catch {
    return NO_DAILY;
  }
}

/** False once a write has failed, when what is held here is newer than what is stored. */
let isStored = true;

async function save(record: DailyRecord): Promise<void> {
  try {
    const value = JSON.stringify(record);
    if (!Capacitor.isNativePlatform()) localStorage.setItem(DAILY_KEY, value);
    else await Preferences.set({ key: DAILY_KEY, value });
    isStored = true;
  } catch {
    isStored = false;
    // It holds until the game is closed either way.
  }
}

/** Null until it has been read. Held here so the map, the day's page and the fight all agree. */
let current: DailyRecord | null = null;
const readers = new Set<() => void>();

function set(record: DailyRecord): void {
  current = record;
  for (const onChange of readers) onChange();
}

function subscribe(onChange: () => void): () => void {
  if (current === null) void load().then((record) => { if (current === null) set(record); });
  readers.add(onChange);
  return () => { readers.delete(onChange); };
}

/** Null while it is still being read, so that nothing is said about a day before it is known. */
export function useDailyRecord(): DailyRecord | null {
  return useSyncExternalStore(subscribe, () => current);
}

/** What is stored now. On the web the game can be open in another tab, which may have written since. */
function latest(): DailyRecord {
  if (Capacitor.isNativePlatform() || !isStored) return current ?? NO_DAILY;
  try {
    return parseDaily(localStorage.getItem(DAILY_KEY));
  } catch {
    return current ?? NO_DAILY;
  }
}

export function updateDaily(change: (record: DailyRecord) => DailyRecord): void {
  const from = latest();
  const next = change(from);
  set(next);
  if (next !== from) void save(next);
}

/** Another tab has written: show what it did. A null key means everything was cleared. */
window.addEventListener('storage', ({ key }) => {
  if (current !== null && (key === DAILY_KEY || key === null)) set(latest());
});

/** Only for tests: the next reader reads what is stored. */
export function forgetDaily(): void {
  current = null;
  isStored = true;
}
