import { describe, expect, it } from 'vitest';
import {
  GROWTH_SECONDS, SPLAT_SECONDS, clamp01, growthRingAlpha, growthRingRadius, isGrowthAlive,
  phagocyteFullness, splatFlight,
} from './effects';

describe('clamp01', () => {
  it('passes a fraction through untouched', () => {
    expect(clamp01(0.37)).toBe(0.37);
  });

  it('holds the ends', () => {
    expect(clamp01(-4)).toBe(0);
    expect(clamp01(4)).toBe(1);
  });
});

describe('splatFlight', () => {
  it('leaves the germ that burst and comes to rest as the splash ends', () => {
    expect(splatFlight(0)).toBe(0);
    expect(splatFlight(SPLAT_SECONDS)).toBe(1);
    expect(splatFlight(SPLAT_SECONDS * 3)).toBe(1);
  });

  it('only ever flies outward', () => {
    let previous = -1;
    for (let age = 0; age <= SPLAT_SECONDS; age += SPLAT_SECONDS / 16) {
      expect(splatFlight(age)).toBeGreaterThan(previous);
      previous = splatFlight(age);
    }
  });

  it('is most of the way out by half its life, so it reads as a release', () => {
    expect(splatFlight(SPLAT_SECONDS / 2)).toBeGreaterThan(0.5);
  });
});

/**
 * A kill is instant and its feedback must not be delayed or obscured. Nothing on this board is
 * ever waiting for an effect to finish.
 */
describe('the effects are short', () => {
  it('keeps every one of them under half a second', () => {
    expect(SPLAT_SECONDS).toBeLessThan(0.5);
    expect(GROWTH_SECONDS).toBeLessThan(0.5);
  });
});

describe('the growth flourish', () => {
  const FINAL = 25;

  it('is alive the frame the cell grows and over when its life runs out', () => {
    expect(isGrowthAlive(0)).toBe(true);
    expect(isGrowthAlive(GROWTH_SECONDS - 0.001)).toBe(true);
    expect(isGrowthAlive(GROWTH_SECONDS)).toBe(false);
    expect(isGrowthAlive(-0.01)).toBe(false);
  });

  it('starts outside the ring it is closing onto', () => {
    expect(growthRingRadius(0, FINAL)).toBeGreaterThan(FINAL);
  });

  /** The point of the effect: it lands exactly on the ring the cell keeps, not near it. */
  it('closes onto the ring the grown cell wears, and never inside it', () => {
    expect(growthRingRadius(GROWTH_SECONDS, FINAL)).toBeCloseTo(FINAL, 6);
    for (let age = 0; age <= GROWTH_SECONDS * 2; age += GROWTH_SECONDS / 16) {
      expect(growthRingRadius(age, FINAL)).toBeGreaterThanOrEqual(FINAL);
    }
  });

  it('closes inward the whole way, so it never reads as a burst going out', () => {
    let previous = growthRingRadius(0, FINAL);
    for (let age = GROWTH_SECONDS / 16; age <= GROWTH_SECONDS; age += GROWTH_SECONDS / 16) {
      const radius = growthRingRadius(age, FINAL);
      expect(radius).toBeLessThanOrEqual(previous);
      previous = radius;
    }
  });

  it('fades from visible to nothing over its life', () => {
    expect(growthRingAlpha(0)).toBeGreaterThan(0.5);
    expect(growthRingAlpha(GROWTH_SECONDS / 2)).toBeLessThan(growthRingAlpha(0));
    expect(growthRingAlpha(GROWTH_SECONDS)).toBe(0);
    expect(growthRingAlpha(GROWTH_SECONDS * 2)).toBe(0);
  });
});

describe('phagocyteFullness', () => {
  it('is empty at nothing digested and full at the whole appetite', () => {
    expect(phagocyteFullness(0, 100)).toBe(0);
    expect(phagocyteFullness(100, 100)).toBe(1);
  });

  it('is half full at half the appetite', () => {
    expect(phagocyteFullness(50, 100)).toBe(0.5);
  });

  /** A cell finishes the body it is on, so the bank can overrun the appetite before it rests. */
  it('stops at full rather than overflowing', () => {
    expect(phagocyteFullness(240, 100)).toBe(1);
  });

  it('reads an appetite tuned away as an empty cell, not a permanently full one', () => {
    expect(phagocyteFullness(30, 0)).toBe(0);
    expect(phagocyteFullness(30, -50)).toBe(0);
  });

  it('cannot go below empty', () => {
    expect(phagocyteFullness(-30, 100)).toBe(0);
  });
});
