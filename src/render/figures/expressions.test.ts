import { describe, expect, it } from 'vitest';
import { DEFENDERS } from '@game/content/defenders';
import { PATHOGENS } from '@game/content/pathogens';
import type { DefenderKind, PathogenKind } from '@game/types';
import { cellExpression, germExpression, type CellMood, type GermMood } from './expressions';

const CELLS = Object.keys(DEFENDERS) as DefenderKind[];
const GERMS = Object.keys(PATHOGENS) as PathogenKind[];

function cell(kind: DefenderKind, mood: Partial<CellMood> = {}) {
  return cellExpression({
    kind, charge: 0, act: 1, stunned: false, holding: false, resting: false, stage: 1,
    snapping: false, strain: 0, hurt: 0, heat: 0, relief: 0, clock: 0, ...mood,
  });
}

function germ(kind: PathogenKind, mood: Partial<GermMood> = {}) {
  return germExpression({
    kind, held: false, zapped: false, low: false, stuck: false, mending: false, ...mood,
  });
}

describe('a cell\'s face', () => {
  it('opens a phagocyte\'s mouth wider to inhale than for anything else it does', () => {
    const inhaling = cell('phago', { holding: true });
    expect(inhaling.mouth).toBe('o');
    for (const mood of [{}, { charge: 1 }, { act: 0.5 }, { resting: true }]) {
      expect(cell('phago', mood).open).toBeLessThan(inhaling.open);
    }
  });

  it('puts a full phagocyte to sleep', () => {
    expect(cell('phago', { resting: true }).eyes).toBe('sleep');
  });

  it('has an antibody shut one eye to aim and open both to fire', () => {
    expect(cell('anti', { charge: 1 }).eyes).toBe('aim');
    expect(cell('anti', { charge: 1, act: 0.2 }).eyes).toBe('wide');
  });

  it('lights a killer\'s eyes up as it winds up, and fully as it fires', () => {
    const glow = [0, 0.6, 1].map((charge) => cell('nk', { charge }).glow);
    expect(glow).toEqual([...glow].sort((a, b) => a - b));
    expect(glow[0]).toBe(0);
    expect(cell('nk', { act: 0.2 })).toMatchObject({ mouth: 'grit', glow: 1 });
  });

  it('has a mast cell hold its breath before it sneezes', () => {
    expect(cell('mast', { charge: 1 }).puff).toBeGreaterThan(0);
    expect(cell('mast', { charge: 1, act: 0.1 })).toMatchObject({ mouth: 'o', puff: 0 });
  });

  it('gives a memory cell a new face each time it is promoted', () => {
    const faces = ([0, 1, 2] as const).map((stage) => {
      const { eyes, mouth } = cell('mem', { stage });
      return `${eyes}/${mouth}`;
    });
    expect(new Set(faces).size).toBe(3);
  });

  it.each(CELLS)('shows a stunned %s as stunned whatever else is going on', (kind) => {
    expect(cell(kind, { stunned: true, charge: 1, act: 0.3, holding: true, relief: 1 }).eyes).toBe('dizzy');
  });

  it.each(CELLS)('shows on a %s that it is nearly lost', (kind) => {
    expect(cell(kind, { hurt: 0.9 })).not.toEqual(cell(kind));
    expect(cell(kind, { hurt: 0.9 }).sweat).toBe(true);
  });

  it.each(CELLS)('flushes a %s as the body heats up', (kind) => {
    expect(cell(kind, { heat: 1 }).blush).toBeGreaterThan(cell(kind, { heat: 0 }).blush);
  });
});

describe('a germ\'s face', () => {
  it.each(GERMS)('changes on a %s for each thing that can happen to it', (kind) => {
    const calm = germ(kind);
    for (const trouble of [{ held: true }, { zapped: true }, { low: true }, { stuck: true }]) {
      expect(germ(kind, trouble)).not.toEqual(calm);
    }
  });

  it('puts being eaten above everything else', () => {
    expect(germ('staph', { held: true, zapped: true, low: true, stuck: true })).toEqual(germ('staph', { held: true }));
  });
});
