import { useSyncExternalStore } from 'react';
import { loadUnit, saveUnit, type Unit } from './unitPreference';

/** Where a body temperature is read in Fahrenheit. Everywhere else reads Celsius. */
const FAHRENHEIT_REGIONS: ReadonlySet<string> = new Set([
  'US', 'PR', 'GU', 'VI', 'AS', 'MP', 'UM', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH', 'LR',
]);

/**
 * Whether this device's region reads Fahrenheit, from its own language setting: "en-US" does, "en-AU"
 * does not. Nothing is looked up and nobody is located. A language with no region reads Celsius, which
 * is what the game is written in.
 */
export function readsFahrenheit(language: string): boolean {
  try {
    return FAHRENHEIT_REGIONS.has(new Intl.Locale(language).region ?? '');
  } catch {
    return false;
  }
}

/** The simulation and all its content are in Celsius. Only what is shown is ever converted. */
export function toFahrenheit(celsius: number): number {
  return celsius * 1.8 + 32;
}

/**
 * Rewrites every temperature in a sentence, "40°" to "104°", with a decimal only where it has one.
 * Only for where the thermometer stands: a difference, such as "1° hotter", converts another way.
 */
export function inFahrenheit(words: string): string {
  return words.replace(/(\d+(?:\.\d+)?)°/g, (_, degrees: string) => (
    `${String(Math.round(toFahrenheit(Number(degrees)) * 10) / 10)}°`
  ));
}

interface Thermometer {
  /** A reading, always to one decimal so it does not change width as it moves. */
  readonly reading: (celsius: number) => string;
  /** A sentence from the game's content, with its temperatures in the player's own unit. */
  readonly words: (text: string) => string;
  readonly unit: Unit;
  /** Reads in the other unit from now on, everywhere, and remembers it. */
  readonly switchUnit: () => void;
}

const CELSIUS: Thermometer = {
  reading: (celsius) => `${celsius.toFixed(1)}°`,
  words: (text) => text,
  unit: 'celsius',
  switchUnit: () => { choose('fahrenheit'); },
};

const FAHRENHEIT: Thermometer = {
  reading: (celsius) => `${toFahrenheit(celsius).toFixed(1)}°`,
  words: inFahrenheit,
  unit: 'fahrenheit',
  switchUnit: () => { choose('celsius'); },
};

/** What the player chose, once it is known. Held here so every temperature on the screen turns at once. */
let chosen: Unit | null = null;
const readers = new Set<() => void>();

function setChosen(unit: Unit | null): void {
  chosen = unit;
  for (const onChange of readers) onChange();
}

function choose(unit: Unit): void {
  setChosen(unit);
  void saveUnit(unit);
}

function subscribe(onChange: () => void): () => void {
  if (readers.size === 0 && chosen === null) {
    // A choice made in this game is newer than the stored one, even while that is still being read.
    void loadUnit().then((unit) => { if (unit !== null && chosen === null) setChosen(unit); });
  }
  readers.add(onChange);
  window.addEventListener('languagechange', onChange);
  return () => {
    readers.delete(onChange);
    window.removeEventListener('languagechange', onChange);
  };
}

/** The player's own choice, or their region's unit until they make one. */
const readUnit = (): Unit => chosen ?? (readsFahrenheit(navigator.language) ? 'fahrenheit' : 'celsius');

/** How this player reads a temperature. */
export function useThermometer(): Thermometer {
  return useSyncExternalStore(subscribe, readUnit) === 'fahrenheit' ? FAHRENHEIT : CELSIUS;
}
