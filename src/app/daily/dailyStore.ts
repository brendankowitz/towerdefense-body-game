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
    const { key, tries, waves, streak, lastWon } = JSON.parse(stored) as Record<string, unknown>;
    if (!isDay(key) || !isCount(tries) || !isCount(streak) || !(lastWon === null || isDay(lastWon))) return NO_DAILY;
    if (!Array.isArray(waves) || !waves.every((mark) => mark === 'whole' || mark === 'hurt')) return NO_DAILY;
    return { key, tries, waves, streak, lastWon };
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

async function save(record: DailyRecord): Promise<void> {
  try {
    const value = JSON.stringify(record);
    if (!Capacitor.isNativePlatform()) localStorage.setItem(DAILY_KEY, value);
    else await Preferences.set({ key: DAILY_KEY, value });
  } catch {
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

export function updateDaily(change: (record: DailyRecord) => DailyRecord): void {
  const next = change(current ?? NO_DAILY);
  if (next === current) return;
  set(next);
  void save(next);
}

/** Only for tests: the next reader reads what is stored. */
export function forgetDaily(): void {
  current = null;
}
