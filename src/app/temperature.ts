import { useSyncExternalStore } from 'react';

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
}

const CELSIUS: Thermometer = {
  reading: (celsius) => `${celsius.toFixed(1)}°`,
  words: (text) => text,
};

const FAHRENHEIT: Thermometer = {
  reading: (celsius) => `${toFahrenheit(celsius).toFixed(1)}°`,
  words: inFahrenheit,
};

function subscribe(onChange: () => void): () => void {
  window.addEventListener('languagechange', onChange);
  return () => { window.removeEventListener('languagechange', onChange); };
}

const readLanguage = (): string => navigator.language;

/** How this player reads a temperature. */
export function useThermometer(): Thermometer {
  const language = useSyncExternalStore(subscribe, readLanguage);
  return readsFahrenheit(language) ? FAHRENHEIT : CELSIUS;
}
