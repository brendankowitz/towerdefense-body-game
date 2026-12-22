import { describe, expect, it } from 'vitest';
import { PATHOGENS } from '@game/content/pathogens';
import { SPLIT_RADIUS_FACTOR } from '@game/content/rules';
import {
  MIN_DASH_COUNT,
  dashArcs,
  enemyRadius,
  pointOnCircle,
  quantise,
} from './geometry';

const TAU = Math.PI * 2;

describe('dashArcs', () => {
  it('lays every dash out at the same angular pitch', () => {
    const arcs = dashArcs(40, 6, 6);
    const pitches = arcs.slice(1).map((arc, i) => {
      const previous = arcs[i];
      if (previous === undefined) throw new Error('unreachable');
      return arc.start - previous.start;
    });
    for (const pitch of pitches) expect(pitch).toBeCloseTo(TAU / arcs.length, 10);
  });

  it('gives every dash the same fraction of its pitch as dash is of dash + gap', () => {
    const dash = 7;
    const gap = 6;
    const arcs = dashArcs(62, dash, gap);
    const pitch = TAU / arcs.length;
    for (const arc of arcs) {
      expect((arc.end - arc.start) / pitch).toBeCloseTo(dash / (dash + gap), 10);
    }
  });

  it('starts at zero and wraps exactly once', () => {
    const arcs = dashArcs(24, 6, 6);
    expect(arcs[0]?.start).toBe(0);
    const last = arcs.at(-1);
    expect(last).toBeDefined();
    expect(last?.start).toBeLessThan(TAU);
    expect((last?.start ?? 0) + TAU / arcs.length).toBeCloseTo(TAU, 10);
  });

  it('adds dashes as the ring grows', () => {
    expect(dashArcs(94, 6, 6).length).toBeGreaterThan(dashArcs(24, 6, 6).length);
  });

  it('never drops below the minimum, however small the ring', () => {
    expect(dashArcs(0.1, 6, 6)).toHaveLength(MIN_DASH_COUNT);
    expect(dashArcs(0, 6, 6)).toHaveLength(MIN_DASH_COUNT);
  });

  it('leaves a gap between consecutive dashes', () => {
    const arcs = dashArcs(56, 4, 6);
    arcs.slice(0, -1).forEach((arc, i) => {
      const next = arcs[i + 1];
      expect(next).toBeDefined();
      expect(next?.start ?? 0).toBeGreaterThan(arc.end);
    });
  });
});

describe('pointOnCircle', () => {
  it('puts angle zero on the positive x axis', () => {
    const [x, y] = pointOnCircle(10, 20, 5, 0);
    expect(x).toBeCloseTo(15, 10);
    expect(y).toBeCloseTo(20, 10);
  });

  it('lands every angle exactly on the circle', () => {
    for (const angle of [0, 0.4, Math.PI / 2, Math.PI, 4.7, TAU]) {
      const [x, y] = pointOnCircle(-2, 6, 13, angle);
      expect(Math.hypot(x - -2, y - 6)).toBeCloseTo(13, 10);
    }
  });

  it('agrees with where each dash of a dashed ring starts', () => {
    const radius = 24;
    for (const arc of dashArcs(radius, 6, 6)) {
      const [x, y] = pointOnCircle(0, 0, radius, arc.start);
      expect(Math.hypot(x, y)).toBeCloseTo(radius, 10);
    }
  });
});

describe('enemyRadius', () => {
  it('draws an original at its content radius', () => {
    expect(enemyRadius(PATHOGENS.virus.radius, 0)).toBe(PATHOGENS.virus.radius);
  });

  it('shrinks a split child by the content split factor', () => {
    expect(enemyRadius(PATHOGENS.virus.radius, 1))
      .toBeCloseTo(PATHOGENS.virus.radius * SPLIT_RADIUS_FACTOR, 10);
  });

  it('always draws a child smaller than its parent', () => {
    for (const stats of Object.values(PATHOGENS)) {
      expect(enemyRadius(stats.radius, 1)).toBeLessThan(enemyRadius(stats.radius, 0));
    }
  });

  /**
   * Only a child. A revenant comes back weakened and at full size: it is the same body got back
   * up, not a body divided, and drawing it small would spell one mechanic with the other's
   * vocabulary. What its health is, the bar above it says.
   */
  it('draws a revenant at full size, because it was never divided', () => {
    for (const stats of Object.values(PATHOGENS)) {
      expect(enemyRadius(stats.radius, 2)).toBe(enemyRadius(stats.radius, 0));
    }
  });
});

describe('quantise', () => {
  it('collapses a continuous drain into whole steps', () => {
    expect(quantise(0.5, 24)).toBe(12);
    expect(quantise(0.5 + 1 / 96, 24)).toBe(12);
  });

  it('changes step once the fraction crosses half a step', () => {
    expect(quantise(0.5 + 1 / 48, 24)).toBe(13);
  });

  it('clamps outside the unit interval', () => {
    expect(quantise(-1, 24)).toBe(0);
    expect(quantise(2, 24)).toBe(24);
  });
});
