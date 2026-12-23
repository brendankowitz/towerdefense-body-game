import { describe, expect, it } from 'vitest';
import { MUTATIONS } from '@game/content/mutations';
import { inFahrenheit, readsFahrenheit } from './temperature';

describe('the unit a temperature is shown in', () => {
  it.each([
    ['en-US', true], ['es-US', true], ['es-PR', true], ['zh-Hans-US', true],
    ['en-GB', false], ['en-AU', false], ['en-CA', false], ['fr-FR', false],
    ['en', false], ['', false], ['not a language', false],
  ])('for %s, Fahrenheit is %s', (language, expected) => {
    expect(readsFahrenheit(language)).toBe(expected);
  });

  it('converts a temperature inside a sentence and leaves other numbers alone', () => {
    expect(inFahrenheit('At 40° or hotter, 41° burns 1 tissue.')).toBe('At 104° or hotter, 105.8° burns 1 tissue.');
    expect(inFahrenheit('38.5°')).toBe('101.3°');
  });

  // A temperature written any other way would slip past the conversion.
  it('knows how the mutations write theirs', () => {
    const texts = Object.values(MUTATIONS).map(({ text }) => text);
    expect(texts.filter((text) => text.includes('°')).length).toBeGreaterThan(0);
    for (const text of texts) expect(text).not.toMatch(/degree|\d °|°[CF]/i);
  });
});
